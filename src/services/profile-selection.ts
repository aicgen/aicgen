import { LANGUAGES, PROJECT_TYPES, ARCHITECTURES, DATASOURCES } from '../constants';
import { ArchitectureType, DatasourceType, InstructionLevel, normalizeInstructionLevel, ProfileSelection } from '../models/profile';
import { AIAssistant, Language, ProjectType } from '../models/project';

/**
 * Helpers for the multi-value profile: languages, architectures, project types and
 * datasources can each hold several values. Single values from older callers, configs
 * and AI responses are accepted and treated as one-element lists.
 */

export type SelectionDimension = 'languages' | 'architectures' | 'projectTypes' | 'datasources';

/** The value type of one selection dimension. */
export type SelectionValue<D extends SelectionDimension> = DimensionValues[D];

interface DimensionValues {
  languages: Language;
  architectures: ArchitectureType;
  projectTypes: ProjectType;
  datasources: DatasourceType;
}

interface DimensionDefinition {
  /** Singular name used in messages. */
  label: string;
  valid: ReadonlySet<string>;
  /** Value that means "unspecified"; it cannot be combined with other values. */
  exclusive: string;
}

const DIMENSIONS: Record<SelectionDimension, DimensionDefinition> = {
  languages: {
    label: 'language',
    valid: new Set<string>([...LANGUAGES.map(language => language.value), 'unknown']),
    exclusive: 'unknown',
  },
  architectures: {
    label: 'architecture',
    valid: new Set<string>(ARCHITECTURES.map(architecture => architecture.value)),
    exclusive: 'other',
  },
  projectTypes: {
    label: 'project type',
    valid: new Set<string>(PROJECT_TYPES.map(projectType => projectType.value)),
    exclusive: 'other',
  },
  datasources: {
    label: 'datasource',
    valid: new Set<string>(DATASOURCES.map(datasource => datasource.value)),
    exclusive: 'none',
  },
};

export class InvalidSelectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidSelectionError';
  }
}

/** Input accepted by {@link normalizeSelection}: each dimension is given as a list or a single value. */
export interface SelectionInput {
  assistant: AIAssistant;
  level: InstructionLevel;
  projectName: string;
  languages?: readonly Language[];
  language?: Language;
  architectures?: readonly ArchitectureType[];
  architecture?: ArchitectureType;
  projectTypes?: readonly ProjectType[];
  projectType?: ProjectType;
  datasources?: readonly DatasourceType[];
  datasource?: DatasourceType;
}

function validValues(dimension: SelectionDimension): string {
  return [...DIMENSIONS[dimension].valid].join(', ');
}

/**
 * Removes duplicates and applies the exclusive-value rule: when the "unspecified" value
 * (`other`, `unknown`, `none`) is present it replaces everything else.
 */
export function normalizeList<D extends SelectionDimension>(
  dimension: D,
  values: readonly DimensionValues[D][]
): DimensionValues[D][] {
  const unique = [...new Set(values)];
  const { exclusive } = DIMENSIONS[dimension];
  return unique.includes(exclusive as DimensionValues[D]) ? [exclusive as DimensionValues[D]] : unique;
}

/**
 * For answers that come from a model rather than a person: when real values are present the
 * "unspecified" value (`other`, `unknown`, `none`) is dropped instead of replacing them.
 */
export function dropExclusive<D extends SelectionDimension>(
  dimension: D,
  values: readonly DimensionValues[D][]
): DimensionValues[D][] {
  const { exclusive } = DIMENSIONS[dimension];
  const unique = [...new Set(values)];
  const specific = unique.filter(value => value !== exclusive);
  return specific.length > 0 ? specific : unique;
}

/**
 * Validation message for a prompt (`undefined` when the list is acceptable): at least one
 * value, and the "unspecified" value cannot be mixed with others.
 */
export function validateList(dimension: SelectionDimension, values: readonly string[]): string | undefined {
  const { label, exclusive } = DIMENSIONS[dimension];
  if (values.length === 0) return `Select at least one ${label}.`;
  if (values.length > 1 && values.includes(exclusive)) {
    return `"${exclusive}" cannot be combined with other ${label} values.`;
  }
  return undefined;
}

/**
 * Parses comma-separated text (CLI flags, AGENTS.md lines) or repeated flag values into a
 * validated list. Throws {@link InvalidSelectionError} listing the valid values.
 */
export function parseList<D extends SelectionDimension>(
  dimension: D,
  raw: string | readonly string[]
): DimensionValues[D][] {
  const { label, valid } = DIMENSIONS[dimension];
  const entries = (typeof raw === 'string' ? [raw] : raw)
    .flatMap(entry => entry.split(','))
    .map(entry => entry.trim().toLowerCase())
    .filter(entry => entry !== '');

  if (entries.length === 0) {
    throw new InvalidSelectionError(`At least one ${label} is required. Valid values: ${validValues(dimension)}`);
  }

  const unknownEntries = entries.filter(entry => !valid.has(entry));
  if (unknownEntries.length > 0) {
    throw new InvalidSelectionError(
      `Invalid ${label}: ${unknownEntries.join(', ')}. Valid values: ${validValues(dimension)}`
    );
  }

  return normalizeList(dimension, entries as DimensionValues[D][]);
}

function resolveList<D extends SelectionDimension>(
  dimension: D,
  plural: readonly DimensionValues[D][] | undefined,
  singular: DimensionValues[D] | undefined
): DimensionValues[D][] {
  const values = plural && plural.length > 0 ? plural : singular !== undefined ? [singular] : [];
  if (values.length === 0) {
    throw new InvalidSelectionError(
      `At least one ${DIMENSIONS[dimension].label} is required. Valid values: ${validValues(dimension)}`
    );
  }
  return normalizeList(dimension, values);
}

/** Builds a {@link ProfileSelection} from list or single-value input. */
export function normalizeSelection(input: SelectionInput): ProfileSelection {
  return {
    assistant: input.assistant,
    level: input.level,
    projectName: input.projectName,
    languages: resolveList('languages', input.languages, input.language),
    architectures: resolveList('architectures', input.architectures, input.architecture),
    projectTypes: resolveList('projectTypes', input.projectTypes, input.projectType),
    datasources: resolveList('datasources', input.datasources, input.datasource),
  };
}

/** Human-readable list: `a`, `a and b`, `a, b and c`. */
export function formatList(values: readonly string[]): string {
  if (values.length <= 1) return values.join('');
  return `${values.slice(0, -1).join(', ')} and ${values[values.length - 1]}`;
}

/**
 * One `**Label:** a, b` line of the profile block in AGENTS.md. The label is singular for one
 * value (`Language`) and plural for several (`Languages`), so single-value profiles read the
 * same as they always have.
 */
export function formatProfileLine(label: string, values: readonly string[]): string {
  return `**${values.length > 1 ? `${label}s` : label}:** ${values.join(', ')}`;
}

/** The profile fields found in an instruction file; fields that are missing or unreadable are left out. */
export interface ParsedProfile {
  languages?: Language[];
  architectures?: ArchitectureType[];
  projectTypes?: ProjectType[];
  datasources?: DatasourceType[];
  level?: InstructionLevel;
}

/** Values after `Label:` on a line of the profile block (bold, plain or bulleted), split on commas. */
function profileLineValues(content: string, label: string): string[] | undefined {
  const line = new RegExp(`^[ \\t]*(?:[-*][ \\t]+)?(?:\\*\\*)?${label}s?:(?:\\*\\*)?[ \\t]*(.+)$`, 'im');
  const match = content.match(line);
  if (!match?.[1]) return undefined;
  return match[1].split(',').map(value => value.trim().toLowerCase()).filter(value => value !== '');
}

function validListFor<D extends SelectionDimension>(
  dimension: D,
  content: string,
  label: string
): DimensionValues[D][] | undefined {
  const known = (profileLineValues(content, label) ?? []).filter(value => DIMENSIONS[dimension].valid.has(value));
  return known.length > 0 ? normalizeList(dimension, known as DimensionValues[D][]) : undefined;
}

/**
 * Reads the profile back from the `AGENTS.md` block written by aicgen: `**Languages:** a, b`
 * (or the singular `**Language:** a` written for one value, and the same forms from 2.0.0 files).
 * Unknown values are ignored so a hand-edited file never breaks the command.
 */
export function parseProfileBlock(content: string): ParsedProfile {
  const parsed: ParsedProfile = {};

  const languages = validListFor('languages', content, 'Language');
  if (languages) parsed.languages = languages;

  const architectures = validListFor('architectures', content, 'Architecture');
  if (architectures) parsed.architectures = architectures;

  const projectTypes = validListFor('projectTypes', content, 'Type');
  if (projectTypes) parsed.projectTypes = projectTypes;

  const datasources = validListFor('datasources', content, 'Datasource');
  if (datasources) parsed.datasources = datasources;

  const [levelText] = profileLineValues(content, '(?:Instruction )?Level') ?? [];
  if (levelText) {
    try {
      parsed.level = normalizeInstructionLevel(levelText);
    } catch {
      // An unknown level keeps the default.
    }
  }

  return parsed;
}
