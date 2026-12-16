import { AIAssistant, Language, ProjectType } from './project';

export const INSTRUCTION_LEVELS = ['basic', 'standard', 'full'] as const;
export type InstructionLevel = typeof INSTRUCTION_LEVELS[number];

export function normalizeInstructionLevel(level: string): InstructionLevel {
  if (level === 'expert') {
    return 'full';
  }

  if ((INSTRUCTION_LEVELS as readonly string[]).includes(level)) {
    return level as InstructionLevel;
  }

  throw new Error(`Unsupported instruction level "${level}". Use one of: ${INSTRUCTION_LEVELS.join(', ')}`);
}
export type ArchitectureType =
  | 'layered'
  | 'modular-monolith'
  | 'microservices'
  | 'event-driven'
  | 'hexagonal'
  | 'clean-architecture'
  | 'ddd'
  | 'serverless'
  | 'monorepo'
  | 'bounded-contexts'
  | 'component-based'
  | 'other';
export type DatasourceType = 'sql' | 'nosql' | 'none';

/**
 * A project profile. Languages, architectures, project types and datasources can each
 * hold several values (all non-empty); languages are equal peers with no primary one.
 * Use `normalizeSelection` to build one from single values.
 */
export interface ProfileSelection {
  assistant: AIAssistant;
  languages: Language[];
  level: InstructionLevel;
  architectures: ArchitectureType[];
  projectTypes: ProjectType[];
  projectName: string;
  datasources: DatasourceType[];
}
