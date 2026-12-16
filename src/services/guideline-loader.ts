import { GuidelineMapping } from '../embedded-data';
import { Language } from '../models/project';
import { InstructionLevel, ArchitectureType, DatasourceType } from '../models/profile';
import { homedir } from 'os';
import { join } from 'path';
import {
  DataSource,
  HybridDataSource,
  FileSystemDataSource,
  MinVersionDataSource,
  BUNDLED_DATA_VERSION,
  CustomMappingsDataSource,
  EmbeddedDataSource,
  GuidelineData
} from './data-source';
import { CONFIG } from '../config';
import { isProfileAtLeast } from './agentic-capabilities.js';

export type { GuidelineMapping };

/** True when the guideline has no filter, or its filter shares a value with the selection. */
function matchesAny<T>(filter: readonly T[] | undefined, selected: readonly T[]): boolean {
  return !filter || selected.some(value => filter.includes(value));
}

/**
 * Datasource rules: a guideline limited to some datasources needs one of the selected ones,
 * and "none" removes the whole Database category. No selection means no filtering.
 */
function matchesDatasources(mapping: GuidelineMapping, datasources?: readonly DatasourceType[]): boolean {
  if (!datasources?.length) {
    return true;
  }

  if (!matchesAny(mapping.datasources, datasources)) {
    return false;
  }

  return !(datasources.includes('none') && mapping.category === 'Database');
}

export class GuidelineLoader {
  private mappings: Record<string, GuidelineMapping>;
  private guidelines: Record<string, string>;
  private version: string;

  static async create(dataSource?: DataSource): Promise<GuidelineLoader> {
    const source = dataSource || GuidelineLoader.createDefaultDataSource();
    const data = await source.load();
    return new GuidelineLoader(data);
  }

  private static createDefaultDataSource(): DataSource {
    const homeDir = homedir();
    const userDataPath = join(homeDir, CONFIG.CACHE_DIR_NAME, CONFIG.DATA_DIR);
    const officialCachePath = join(homeDir, CONFIG.CACHE_DIR_NAME, CONFIG.CACHE_DIR);

    return new HybridDataSource([
      new CustomMappingsDataSource(userDataPath),      // Highest priority
      new MinVersionDataSource(new FileSystemDataSource(officialCachePath), BUNDLED_DATA_VERSION), // Official updates, only if newer than the bundled data
      new EmbeddedDataSource()                         // Fallback
    ]);
  }

  private constructor(data: GuidelineData) {
    this.mappings = this.normalizeMappings(data.mappings);
    this.guidelines = data.guidelines;
    this.version = data.version || 'unknown';
  }

  private normalizeMappings(mappings: Record<string, GuidelineMapping>): Record<string, GuidelineMapping> {
    return Object.fromEntries(
      Object.entries(mappings).map(([id, mapping]) => {
        if (!mapping.levels?.includes('expert')) {
          return [id, mapping];
        }

        const levels = new Set(mapping.levels.map(level => level === 'expert' ? 'full' : level));
        return [id, { ...mapping, levels: [...levels] }];
      })
    );
  }

  getVersion(): string {
    return this.version;
  }

  getAllGuidelines(): Array<{ id: string; mapping: GuidelineMapping }> {
    return Object.entries(this.mappings).map(([id, mapping]) => ({
      id,
      mapping
    }));
  }

  getGuidelinesForProfile(
    languages: readonly Language[],
    level: InstructionLevel,
    architectures: readonly ArchitectureType[],
    datasources?: readonly DatasourceType[]
  ): string[] {
    const matchingGuidelines: string[] = [];

    // "full" with an unspecified ("other") architecture keeps every architecture.
    const includeAllArchitectures = level === 'full' && architectures.includes('other');

    for (const [guidelineId, mapping] of Object.entries(this.mappings)) {
      // A guideline applies when its list shares at least one value with the selection.
      if (!matchesAny(mapping.languages, languages)) {
        continue;
      }

      if (mapping.levels && !mapping.levels.includes(level)) {
        continue;
      }

      // Architecture filter: only guidelines for the chosen architectures (plus generic ones).
      if (!includeAllArchitectures && !matchesAny(mapping.architectures, architectures)) {
        continue;
      }

      if (!matchesDatasources(mapping, datasources)) {
        continue;
      }

      matchingGuidelines.push(guidelineId);
    }

    return matchingGuidelines;
  }

  loadGuideline(guidelineId: string): string {
    const mapping = this.mappings[guidelineId];
    if (!mapping) {
      throw new Error(`Guideline not found: ${guidelineId}`);
    }

    const content = this.guidelines[mapping.path];
    if (!content) {
      throw new Error(`Guideline content not found: ${mapping.path}`);
    }

    return content;
  }

  getMapping(guidelineId: string): GuidelineMapping | undefined {
    return this.mappings[guidelineId];
  }

  assembleProfile(
    languages: readonly Language[],
    level: InstructionLevel,
    architectures: readonly ArchitectureType[],
    datasources?: readonly DatasourceType[]
  ): string {
    const guidelineIds = this.getGuidelinesForProfile(languages, level, architectures, datasources);

    if (guidelineIds.length === 0) {
      throw new Error(`No guidelines found for profile: ${languages.join('+')}-${level}-${architectures.join('+')}`);
    }

    const guidelineContents = guidelineIds.map(id => this.loadGuideline(id));
    return guidelineContents.join('\n\n---\n\n');
  }

  /** Every filter is optional; an omitted or empty list means "do not filter on it". */
  getGuidelinesByCategory(
    languages?: readonly Language[],
    level?: InstructionLevel,
    architectures?: readonly ArchitectureType[],
    datasources?: readonly DatasourceType[]
  ): Record<string, string[]> {
    const byCategory: Record<string, string[]> = {};

    for (const [guidelineId, mapping] of Object.entries(this.mappings)) {
      if (languages?.length && !matchesAny(mapping.languages, languages)) {
        continue;
      }

      if (level && mapping.levels && !mapping.levels.includes(level)) {
        continue;
      }

      // Architecture filter - SKIP for "full" level (include all architectures)
      if (level !== 'full' && architectures?.length && !matchesAny(mapping.architectures, architectures)) {
        continue;
      }

      if (!matchesDatasources(mapping, datasources)) {
        continue;
      }

      const category = mapping.category || 'General';
      if (!byCategory[category]) {
        byCategory[category] = [];
      }
      byCategory[category].push(guidelineId);
    }

    return byCategory;
  }

  getCategoryTree(
    languages?: readonly Language[],
    level?: InstructionLevel,
    architectures?: readonly ArchitectureType[],
    datasources?: readonly DatasourceType[]
  ): CategoryNode[] {
    const byCategory = this.getGuidelinesByCategory(languages, level, architectures, datasources);

    return Object.entries(byCategory)
      .map(([name, guidelineIds]) => ({
        name,
        count: guidelineIds.length,
        guidelines: guidelineIds.map(id => ({
          id,
          name: this.mappings[id].path.split('/').pop()?.replace('.md', '') || id,
          path: this.mappings[id].path,
          description: this.mappings[id].description
        }))
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  getMetrics(guidelineIds: string[], level: InstructionLevel = 'standard'): ProfileMetrics {
    const categories: Record<string, number> = {};

    for (const id of guidelineIds) {
      const mapping = this.mappings[id];
      if (mapping) {
        const category = mapping.category || 'General';
        categories[category] = (categories[category] || 0) + 1;
      }
    }

    return {
      guidelineCount: guidelineIds.length,
      hooksCount: this.estimateHooks(guidelineIds, level),
      subAgentsCount: this.estimateSubAgents(guidelineIds, level),
      estimatedSize: this.estimateSize(guidelineIds),
      categories: Object.entries(categories).map(([name, count]) => ({ name, count }))
    };
  }

  private estimateHooks(guidelineIds: string[], level: InstructionLevel): number {
    if (!isProfileAtLeast(level, 'full')) {
      return 0;
    }

    const hasSecurity = guidelineIds.some(id => id.includes('security'));
    let count = 0;
    if (hasSecurity) count += 3;
    return count;
  }

  private estimateSubAgents(guidelineIds: string[], level: InstructionLevel): number {
    if (!isProfileAtLeast(level, 'full')) {
      return 0;
    }

    const hasArchitecture = guidelineIds.some(id => id.includes('architecture'));
    const hasSecurity = guidelineIds.some(id => id.includes('security'));

    let count = 1;
    if (hasArchitecture) count += 1;
    if (hasSecurity) count += 1;
    return count;
  }

  private estimateSize(guidelineIds: string[]): string {
    const avgSizePerGuideline = 2.5;
    const totalKB = guidelineIds.length * avgSizePerGuideline;

    if (totalKB < 1) return '<1 KB';
    if (totalKB < 10) return `~${Math.round(totalKB)} KB`;
    return `~${Math.round(totalKB / 10) * 10} KB`;
  }

  getStats(): {
    totalGuidelines: number;
    byLanguage: Record<string, number>;
    byLevel: Record<string, number>;
    byArchitecture: Record<string, number>;
    byDatasource: Record<string, number>;
    byCategory: Record<string, number>;
    byTag: Record<string, number>;
  } {
    const stats = {
      totalGuidelines: Object.keys(this.mappings).length,
      byLanguage: {} as Record<string, number>,
      byLevel: {} as Record<string, number>,
      byArchitecture: {} as Record<string, number>,
      byDatasource: {} as Record<string, number>,
      byCategory: {} as Record<string, number>,
      byTag: {} as Record<string, number>
    };

    for (const mapping of Object.values(this.mappings)) {
      if (mapping.languages) {
        for (const lang of mapping.languages) {
          stats.byLanguage[lang] = (stats.byLanguage[lang] || 0) + 1;
        }
      } else {
        stats.byLanguage['all'] = (stats.byLanguage['all'] || 0) + 1;
      }

      if (mapping.levels) {
        for (const lvl of mapping.levels) {
          stats.byLevel[lvl] = (stats.byLevel[lvl] || 0) + 1;
        }
      } else {
        stats.byLevel['all'] = (stats.byLevel['all'] || 0) + 1;
      }

      if (mapping.architectures) {
        for (const arch of mapping.architectures) {
          stats.byArchitecture[arch] = (stats.byArchitecture[arch] || 0) + 1;
        }
      } else {
        stats.byArchitecture['all'] = (stats.byArchitecture['all'] || 0) + 1;
      }

      if (mapping.datasources) {
        for (const datasource of mapping.datasources) {
          stats.byDatasource[datasource] = (stats.byDatasource[datasource] || 0) + 1;
        }
      } else {
        stats.byDatasource['all'] = (stats.byDatasource['all'] || 0) + 1;
      }

      const category = mapping.category || 'General';
      stats.byCategory[category] = (stats.byCategory[category] || 0) + 1;

      if (mapping.tags) {
        for (const tag of mapping.tags) {
          stats.byTag[tag] = (stats.byTag[tag] || 0) + 1;
        }
      }
    }

    return stats;
  }
}

export interface CategoryNode {
  name: string;
  count: number;
  guidelines: {
    id: string;
    name: string;
    path: string;
    description?: string;
  }[];
}

export interface ProfileMetrics {
  guidelineCount: number;
  hooksCount: number;
  subAgentsCount: number;
  estimatedSize: string;
  categories: {
    name: string;
    count: number;
  }[];
}
