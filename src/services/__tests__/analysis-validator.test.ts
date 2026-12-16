import { AnalysisValidator } from '../ai-analysis/validation/analysis-validator';
import { ValidationErrors } from '../shared/errors/index';

const multiValue = () => ({
  languages: ['typescript', 'python'],
  projectTypes: ['api', 'cli'],
  architectures: [
    { pattern: 'hexagonal', confidence: 0.9 },
    { pattern: 'event-driven', confidence: 0.7 },
  ],
  datasources: ['sql', 'nosql'],
  level: 'standard',
  testingMaturity: 'medium',
  reasoning: 'Two services with a message bus.',
});

const legacy = () => ({
  language: 'rust',
  projectType: 'cli',
  architecture: { pattern: 'layered', confidence: 0.8 },
  datasource: 'none',
  level: 'basic',
  testingMaturity: 'low',
  reasoning: 'Small tool.',
});

const errorsOf = (input: unknown): Array<{ field: string; message: string }> => {
  try {
    new AnalysisValidator().validate(input);
  } catch (error) {
    return (error as ValidationErrors).errors as Array<{ field: string; message: string }>;
  }
  return [];
};

describe('AnalysisValidator with several values', () => {
  const validator = new AnalysisValidator();

  it('accepts lists of languages, project types, architectures and datasources', () => {
    const result = multiValue();

    expect(() => validator.validate(result)).not.toThrow();
    expect(result.languages).toEqual(['typescript', 'python']);
    expect(result.architectures.map(architecture => architecture.pattern)).toEqual(['hexagonal', 'event-driven']);
  });

  it('upgrades the single-value fields of older answers to lists', () => {
    const result: Record<string, unknown> = legacy();

    validator.validate(result);

    expect(result).toMatchObject({
      languages: ['rust'],
      projectTypes: ['cli'],
      architectures: [{ pattern: 'layered', confidence: 0.8 }],
      datasources: ['none'],
    });
    expect(result).not.toHaveProperty('language');
    expect(result).not.toHaveProperty('architecture');
  });

  it('removes duplicate languages', () => {
    const result = { ...multiValue(), languages: ['python', 'python', 'typescript'] };

    validator.validate(result);

    expect(result.languages).toEqual(['python', 'typescript']);
  });

  it('keeps the specific architectures when "other" is listed next to them', () => {
    const result = { ...multiValue(), architectures: [{ pattern: 'other', confidence: 0.4 }, { pattern: 'layered', confidence: 0.8 }] };

    validator.validate(result);

    expect(result.architectures).toEqual([{ pattern: 'layered', confidence: 0.8 }]);
  });

  it('keeps "other" when it is the only architecture', () => {
    const result = { ...multiValue(), architectures: [{ pattern: 'other', confidence: 0.4 }] };

    validator.validate(result);

    expect(result.architectures).toEqual([{ pattern: 'other', confidence: 0.4 }]);
  });

  it('keeps the real datasource when "none" is listed next to it', () => {
    const result = { ...multiValue(), datasources: ['none', 'sql'] };

    validator.validate(result);

    expect(result.datasources).toEqual(['sql']);
  });

  it('names an unknown language and lists the valid ones', () => {
    const errors = errorsOf({ ...multiValue(), languages: ['typescript', 'cobol'] });

    expect(errors).toHaveLength(1);
    expect(errors[0]?.field).toBe('languages');
    expect(errors[0]?.message).toContain('Invalid language: cobol');
    expect(errors[0]?.message).toContain('typescript');
  });

  it('rejects an empty list of languages', () => {
    expect(errorsOf({ ...multiValue(), languages: [] })[0]?.message).toContain('At least one language is required');
  });

  it('rejects a language that is not given as a list', () => {
    const errors = errorsOf({ ...multiValue(), languages: 'typescript, python' });

    expect(errors[0]?.field).toBe('languages');
  });

  it('rejects an architecture without a confidence', () => {
    const errors = errorsOf({ ...multiValue(), architectures: [{ pattern: 'layered' }] });

    expect(errors[0]).toEqual({ field: 'architectures[0].confidence', message: 'Confidence must be a number' });
  });

  it('rejects a confidence above 1', () => {
    const errors = errorsOf({ ...multiValue(), architectures: [{ pattern: 'layered', confidence: 1.5 }] });

    expect(errors[0]?.message).toBe('Confidence must be between 0 and 1');
  });

  it('rejects an unknown architecture pattern', () => {
    const errors = errorsOf({ ...multiValue(), architectures: [{ pattern: 'spaghetti', confidence: 0.5 }] });

    expect(errors[0]?.message).toContain('Invalid architecture: spaghetti');
  });

  it('reports every problem at once', () => {
    const errors = errorsOf({ ...multiValue(), languages: [], datasources: ['graph'] });

    expect(errors.map(error => error.field)).toEqual(expect.arrayContaining(['languages', 'datasources']));
  });

  it('parses JSON wrapped in markdown fences', () => {
    const json = `\`\`\`json\n${JSON.stringify(multiValue())}\n\`\`\``;

    expect(validator.parseAndValidate(json).languages).toEqual(['typescript', 'python']);
  });

  it('parses a legacy single-value answer given as JSON', () => {
    expect(validator.parseAndValidate(JSON.stringify(legacy())).languages).toEqual(['rust']);
  });
});
