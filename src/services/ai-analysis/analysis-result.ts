import { InstructionLevel, ArchitectureType, DatasourceType } from '../../models/profile';
import { Language, ProjectType } from '../../models/project';

/** An architecture pattern the analysis found, with how sure it is (0 to 1). */
export interface DetectedArchitecture {
  pattern: ArchitectureType;
  confidence: number;
}

/**
 * Validated result of the AI project analysis. Every dimension is a list: a project can use
 * several languages, architectures, project types and datasources.
 */
export interface AnalysisResult {
  architectures: DetectedArchitecture[];
  projectTypes: ProjectType[];
  languages: Language[];
  datasources: DatasourceType[];
  level: InstructionLevel;
  backendStyle?: string;
  frontendStyle?: string;
  testingMaturity: 'low' | 'medium' | 'high';
  reasoning: string;
}
