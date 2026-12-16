import { commandsSection, quickReferenceLines, sourceGlobsFor, testGlobsFor } from '../language-profile.js';

describe('quickReferenceLines', () => {
  it('lists the commands of a single language without a label', () => {
    expect(quickReferenceLines(['go'])).toEqual([
      '- Run tests: `go test ./...`',
      '- Build: `go build ./...`',
      '- Lint: `go vet ./...`',
      '- Format: `gofmt -l -w .`',
    ]);
  });

  it('labels each language when several have different commands', () => {
    const lines = quickReferenceLines(['go', 'python']);

    expect(lines).toContain('- **go**');
    expect(lines).toContain('- **python**');
    expect(lines).toContain('  - Run tests: `go test ./...`');
    expect(lines).toContain('  - Run tests: `pytest`');
  });

  it('merges languages that share the same commands into one group', () => {
    const lines = quickReferenceLines(['typescript', 'javascript']);

    expect(lines).toEqual(quickReferenceLines(['typescript']));
  });

  it('labels the shared group when another language has different commands', () => {
    expect(quickReferenceLines(['typescript', 'javascript', 'rust'])).toContain('- **typescript, javascript**');
  });

  it('falls back to the package.json hints for an empty selection', () => {
    expect(quickReferenceLines([])).toEqual(['- Run tests: Check package.json scripts', '- Build: Check package.json scripts']);
  });
});

describe('commandsSection', () => {
  it('has no per-language heading for one language', () => {
    expect(commandsSection(['rust'])).not.toContain('###');
  });

  it('has one heading per group of languages', () => {
    const section = commandsSection(['rust', 'python']);

    expect(section).toContain('### rust');
    expect(section).toContain('### python');
  });

  it('keeps each language\'s commands under its own heading', () => {
    const section = commandsSection(['rust', 'python']);
    const [, python] = section.split('### python');

    expect(python).toContain('pytest');
    expect(python).not.toContain('cargo test');
  });
});

describe('sourceGlobsFor and testGlobsFor', () => {
  it('returns the union of the globs without duplicates', () => {
    const globs = sourceGlobsFor(['typescript', 'javascript', 'python']);

    expect(globs.filter(glob => glob === '**/*.ts')).toHaveLength(1);
    expect(globs).toContain('**/*.py');
  });

  it('returns the test globs of every language', () => {
    expect(testGlobsFor(['go', 'python'])).toEqual(['**/*_test.go', '**/test_*.py', '**/*_test.py', '**/tests/**']);
  });
});
