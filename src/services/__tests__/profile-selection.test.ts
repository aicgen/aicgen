import {
  dropExclusive,
  formatList,
  InvalidSelectionError,
  normalizeList,
  normalizeSelection,
  parseList,
  parseProfileBlock,
  validateList,
} from '../profile-selection';

const BASE = { assistant: 'claude-code', level: 'standard', projectName: 'demo' } as const;

describe('normalizeList', () => {
  it('removes duplicates and keeps order', () => {
    expect(normalizeList('languages', ['python', 'typescript', 'python'])).toEqual(['python', 'typescript']);
  });

  it('replaces other values with the exclusive architecture value', () => {
    expect(normalizeList('architectures', ['hexagonal', 'other'])).toEqual(['other']);
  });

  it('replaces other values with the exclusive datasource value', () => {
    expect(normalizeList('datasources', ['sql', 'none'])).toEqual(['none']);
  });

  it('keeps several non-exclusive datasources', () => {
    expect(normalizeList('datasources', ['sql', 'nosql'])).toEqual(['sql', 'nosql']);
  });
});

describe('validateList', () => {
  it('reports an empty selection', () => {
    expect(validateList('languages', [])).toBe('Select at least one language.');
  });

  it('rejects the exclusive value combined with others', () => {
    expect(validateList('datasources', ['none', 'sql'])).toContain('cannot be combined');
  });

  it('accepts several regular values', () => {
    expect(validateList('architectures', ['hexagonal', 'event-driven'])).toBeUndefined();
  });

  it('accepts the exclusive value alone', () => {
    expect(validateList('architectures', ['other'])).toBeUndefined();
  });
});

describe('parseList', () => {
  it('splits comma-separated text and trims whitespace', () => {
    expect(parseList('languages', 'typescript, Python')).toEqual(['typescript', 'python']);
  });

  it('accepts repeated values', () => {
    expect(parseList('architectures', ['hexagonal', 'event-driven,layered'])).toEqual([
      'hexagonal',
      'event-driven',
      'layered',
    ]);
  });

  it('lists the valid values when one is unknown', () => {
    expect(() => parseList('languages', 'typescript,cobol')).toThrow(/Invalid language: cobol\. Valid values: .*typescript/);
  });

  it('rejects empty input', () => {
    expect(() => parseList('languages', ' , ')).toThrow(InvalidSelectionError);
  });
});

describe('normalizeSelection', () => {
  it('wraps single values in one-element lists', () => {
    const selection = normalizeSelection({
      ...BASE,
      language: 'rust',
      architecture: 'layered',
      projectType: 'cli',
      datasource: 'none',
    });

    expect(selection.languages).toEqual(['rust']);
    expect(selection.architectures).toEqual(['layered']);
    expect(selection.projectTypes).toEqual(['cli']);
    expect(selection.datasources).toEqual(['none']);
  });

  it('prefers lists over single values', () => {
    const selection = normalizeSelection({
      ...BASE,
      languages: ['typescript', 'python'],
      language: 'rust',
      architectures: ['hexagonal'],
      projectTypes: ['api', 'cli'],
      datasources: ['sql', 'nosql'],
    });

    expect(selection.languages).toEqual(['typescript', 'python']);
    expect(selection.projectTypes).toEqual(['api', 'cli']);
  });

  it('throws when a dimension is missing', () => {
    expect(() =>
      normalizeSelection({ ...BASE, language: 'go', architecture: 'layered', projectType: 'api' })
    ).toThrow('At least one datasource is required');
  });
});

describe('formatList', () => {
  it('returns an empty string for no values', () => {
    expect(formatList([])).toBe('');
  });

  it('returns a single value as is', () => {
    expect(formatList(['rust'])).toBe('rust');
  });

  it('joins two values with "and"', () => {
    expect(formatList(['typescript', 'python'])).toBe('typescript and python');
  });

  it('joins three values with commas and "and"', () => {
    expect(formatList(['typescript', 'python', 'go'])).toBe('typescript, python and go');
  });
});

describe('parseProfileBlock', () => {
  it('reads the plural lines written for several values', () => {
    const parsed = parseProfileBlock(
      '**Languages:** typescript, python\n**Types:** api, cli\n**Instruction Level:** full\n**Architectures:** hexagonal, event-driven\n**Datasources:** sql, nosql\n'
    );

    expect(parsed).toEqual({
      languages: ['typescript', 'python'],
      projectTypes: ['api', 'cli'],
      level: 'full',
      architectures: ['hexagonal', 'event-driven'],
      datasources: ['sql', 'nosql'],
    });
  });

  it('reads the singular lines written for one value and by aicgen 2.0.0', () => {
    const parsed = parseProfileBlock('**Language:** rust\n**Type:** cli\n**Instruction Level:** standard\n**Architecture:** layered\n');

    expect(parsed).toEqual({ languages: ['rust'], projectTypes: ['cli'], level: 'standard', architectures: ['layered'] });
  });

  it('reads plain and bulleted lines from hand-edited files', () => {
    const parsed = parseProfileBlock('- Language: go\nArchitecture: microservices\n');

    expect(parsed).toEqual({ languages: ['go'], architectures: ['microservices'] });
  });

  it('ignores values it does not know and keeps the rest', () => {
    const parsed = parseProfileBlock('**Languages:** typescript, cobol, python\n');

    expect(parsed.languages).toEqual(['typescript', 'python']);
  });

  it('leaves a field out when none of its values are known', () => {
    expect(parseProfileBlock('**Language:** cobol\n').languages).toBeUndefined();
  });

  it('applies the exclusive-value rule', () => {
    expect(parseProfileBlock('**Datasources:** sql, none\n').datasources).toEqual(['none']);
  });

  it('does not take the instruction level for a project type', () => {
    expect(parseProfileBlock('**Instruction Level:** full\n').projectTypes).toBeUndefined();
  });

  it('maps the old "expert" level to full', () => {
    expect(parseProfileBlock('**Instruction Level:** expert\n').level).toBe('full');
  });

  it('ignores an unknown level', () => {
    expect(parseProfileBlock('**Instruction Level:** wild\n').level).toBeUndefined();
  });

  it('returns nothing for text without a profile block', () => {
    expect(parseProfileBlock('# Notes\n\nNothing here.\n')).toEqual({});
  });
});

describe('dropExclusive', () => {
  it('removes the exclusive value when real values are present', () => {
    expect(dropExclusive('architectures', ['other', 'layered'])).toEqual(['layered']);
  });

  it('keeps the exclusive value when it is the only one', () => {
    expect(dropExclusive('datasources', ['none'])).toEqual(['none']);
  });

  it('removes duplicates', () => {
    expect(dropExclusive('languages', ['python', 'python'])).toEqual(['python']);
  });
});
