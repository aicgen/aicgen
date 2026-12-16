import { AnalysisResult } from '../analysis-result';
import { dropExclusive } from '../../profile-selection';
import { ValidationError, ValidationErrors } from '../../shared/errors/index';
import { normalizeInstructionLevel } from '../../../models/profile';

/**
 * Earlier prompts and some models answer with a single value (`language`, `architecture`, ...).
 * Turns those into the list fields so one validation path handles both.
 */
function upgradeSingleValues(data: Record<string, unknown>): void {
  const upgrades: Array<[string, string]> = [
    ['language', 'languages'],
    ['projectType', 'projectTypes'],
    ['datasource', 'datasources'],
    ['architecture', 'architectures'],
  ];

  for (const [single, plural] of upgrades) {
    if (data[plural] === undefined && data[single] !== undefined) {
      data[plural] = [data[single]];
    }
    delete data[single];
  }
}

/**
 * Validator for AI analysis results
 * Ensures the AI response matches the expected schema
 */
export class AnalysisValidator {
  private readonly validLanguages: Set<string>;
  private readonly validProjectTypes: Set<string>;
  private readonly validArchitectures: Set<string>;
  private readonly validDatasources: Set<string>;
  private readonly validLevels: Set<string>;
  private readonly validTestingMaturities: Set<string>;

  constructor() {
    // Initialize valid values
    this.validLanguages = new Set<string>([
      'typescript', 'javascript', 'python', 'go', 'rust', 'java', 'csharp', 'ruby', 'dart', 'swift', 'kotlin', 'php', 'unknown'
    ]);

    this.validProjectTypes = new Set<string>([
      'web', 'api', 'cli', 'library', 'desktop', 'mobile', 'other'
    ]);

    this.validArchitectures = new Set<string>([
      'layered',
      'modular-monolith',
      'microservices',
      'event-driven',
      'hexagonal',
      'clean-architecture',
      'ddd',
      'serverless',
      'monorepo',  // Repository organization strategy
      'bounded-contexts', // Domain-driven partitioning
      'component-based', // Common for frontend/mobile
      'other'
    ]);

    this.validDatasources = new Set<string>([
      'sql', 'nosql', 'none'
    ]);

    this.validLevels = new Set<string>(['basic', 'standard', 'full']);

    this.validTestingMaturities = new Set<string>(['low', 'medium', 'high']);
  }

  /**
   * Validate analysis result structure and values
   * @throws ValidationErrors if validation fails
   */
  validate(result: unknown): asserts result is AnalysisResult {
    const errors: Array<{ field: string; message: string }> = [];

    // Check if result is an object
    if (typeof result !== 'object' || result === null) {
      throw new ValidationError('Analysis result must be an object');
    }

    const data = result as Record<string, unknown>;

    upgradeSingleValues(data);

    // Validate languages, project types and datasources: non-empty lists of known values
    data.languages = this.validateList('languages', 'language', data.languages, this.validLanguages, errors);
    data.projectTypes = this.validateList('projectTypes', 'project type', data.projectTypes, this.validProjectTypes, errors);
    data.datasources = this.validateList('datasources', 'datasource', data.datasources, this.validDatasources, errors);

    // Validate architectures: a non-empty list of { pattern, confidence }
    data.architectures = this.validateArchitectures(data.architectures, errors);

    // Validate level
    if (!data.level || typeof data.level !== 'string') {
      errors.push({ field: 'level', message: 'Instruction level is required and must be a string' });
    } else {
      let normalized = false;
      try {
        data.level = normalizeInstructionLevel(data.level);
        normalized = true;
      } catch {
        errors.push({
          field: 'level',
          message: `Invalid level: ${data.level}. Must be one of: ${Array.from(this.validLevels).join(', ')}`
        });
      }
      if (normalized && typeof data.level === 'string' && !this.validLevels.has(data.level)) {
        errors.push({
          field: 'level',
          message: `Invalid level: ${data.level}. Must be one of: ${Array.from(this.validLevels).join(', ')}`
        });
      }
    }

    // Validate testingMaturity
    if (!data.testingMaturity || typeof data.testingMaturity !== 'string') {
      errors.push({ field: 'testingMaturity', message: 'Testing maturity is required and must be a string' });
    } else if (!this.validTestingMaturities.has(data.testingMaturity)) {
      errors.push({
        field: 'testingMaturity',
        message: `Invalid testing maturity: ${data.testingMaturity}. Must be one of: low, medium, high`
      });
    }

    // Validate reasoning (optional but if present must be string)
    if (data.reasoning !== undefined && typeof data.reasoning !== 'string') {
      errors.push({ field: 'reasoning', message: 'Reasoning must be a string if provided' });
    }

    // Validate optional fields
    if (data.backendStyle !== undefined && typeof data.backendStyle !== 'string') {
      errors.push({ field: 'backendStyle', message: 'Backend style must be a string if provided' });
    }

    if (data.frontendStyle !== undefined && typeof data.frontendStyle !== 'string') {
      errors.push({ field: 'frontendStyle', message: 'Frontend style must be a string if provided' });
    }

    // Throw if any errors found
    if (errors.length > 0) {
      throw new ValidationErrors(errors);
    }
  }

  /** Checks a list of known string values and removes duplicates and the "unspecified" value when others are present. */
  private validateList(
    field: 'languages' | 'projectTypes' | 'datasources',
    label: string,
    value: unknown,
    valid: ReadonlySet<string>,
    errors: Array<{ field: string; message: string }>
  ): unknown {
    if (!Array.isArray(value) || value.length === 0) {
      errors.push({ field, message: `At least one ${label} is required and must be given as a list` });
      return value;
    }

    const invalid = value.filter(entry => typeof entry !== 'string' || !valid.has(entry));
    if (invalid.length > 0) {
      errors.push({
        field,
        message: `Invalid ${label}: ${invalid.map(String).join(', ')}. Must be one of: ${Array.from(valid).join(', ')}`
      });
      return value;
    }

    return dropExclusive(field, value as never[]);
  }

  private validateArchitectures(value: unknown, errors: Array<{ field: string; message: string }>): unknown {
    if (!Array.isArray(value) || value.length === 0) {
      errors.push({ field: 'architectures', message: 'At least one architecture is required and must be given as a list' });
      return value;
    }

    const found: Array<{ pattern: string; confidence: number }> = [];
    const errorCount = errors.length;

    value.forEach((entry, index) => {
      const field = `architectures[${index}]`;
      if (typeof entry !== 'object' || entry === null) {
        errors.push({ field, message: 'Each architecture must be an object with a pattern and a confidence' });
        return;
      }

      const { pattern, confidence } = entry as Record<string, unknown>;
      if (typeof pattern !== 'string' || !pattern) {
        errors.push({ field: `${field}.pattern`, message: 'Architecture pattern is required and must be a string' });
      } else if (!this.validArchitectures.has(pattern)) {
        errors.push({
          field: `${field}.pattern`,
          message: `Invalid architecture: ${pattern}. Must be one of: ${Array.from(this.validArchitectures).join(', ')}`
        });
      }

      if (typeof confidence !== 'number') {
        errors.push({ field: `${field}.confidence`, message: 'Confidence must be a number' });
      } else if (confidence < 0 || confidence > 1) {
        errors.push({ field: `${field}.confidence`, message: 'Confidence must be between 0 and 1' });
      }

      if (typeof pattern === 'string' && typeof confidence === 'number' && !found.some(item => item.pattern === pattern)) {
        found.push({ pattern, confidence });
      }
    });

    if (errors.length > errorCount) return value;

    const patterns = dropExclusive('architectures', found.map(item => item.pattern) as never[]);
    return found.filter(item => patterns.includes(item.pattern as never));
  }

  /**
   * Safely parse and validate JSON response from AI
   */
  parseAndValidate(jsonString: string): AnalysisResult {
    // Clean markdown code blocks if present
    const cleaned = jsonString
      .replace(/```json\s*/g, '')
      .replace(/```\s*/g, '')
      .trim();

    let parsed: unknown;

    try {
      parsed = JSON.parse(cleaned);
    } catch (error) {
      throw new ValidationError(
        `Invalid JSON from AI: ${(error as Error).message}`,
        'json',
        { rawResponse: jsonString.substring(0, 200) }
      );
    }

    // Handle Gemini wrapping response in an array
    // Gemini with responseMimeType='application/json' sometimes returns [{ ... }] instead of { ... }
    if (Array.isArray(parsed) && parsed.length === 1) {
      parsed = parsed[0];
    }

    // Validate structure
    this.validate(parsed);

    return parsed as AnalysisResult;
  }
}
