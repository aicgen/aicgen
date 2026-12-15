import { GuidelineLoader } from '../guideline-loader';
import { EmbeddedDataSource } from '../data-source';

describe('GuidelineLoader with several values', () => {
  let loader: GuidelineLoader;
  beforeAll(async () => {
    loader = await GuidelineLoader.create(new EmbeddedDataSource());
  });

  const ids = (
    languages: Parameters<GuidelineLoader['getGuidelinesForProfile']>[0],
    level: 'basic' | 'standard' | 'full',
    architectures: Parameters<GuidelineLoader['getGuidelinesForProfile']>[2],
    datasources?: Parameters<GuidelineLoader['getGuidelinesForProfile']>[3]
  ) => loader.getGuidelinesForProfile(languages, level, architectures, datasources);

  it('returns the union of the guidelines of each language', () => {
    const typescript = ids(['typescript'], 'standard', ['layered']);
    const python = ids(['python'], 'standard', ['layered']);
    const both = new Set(ids(['typescript', 'python'], 'standard', ['layered']));

    expect(both).toEqual(new Set([...typescript, ...python]));
  });

  it('includes language-specific guidelines only for the selected languages', () => {
    const selected = ids(['typescript', 'python'], 'standard', ['layered']);

    expect(selected).toContain('typescript-basics');
    expect(selected).toContain('python-basics');
    expect(selected).not.toContain('rust-basics');
  });

  it('lists a guideline shared by several languages once', () => {
    const selected = ids(['typescript', 'python'], 'standard', ['layered']);

    expect(new Set(selected).size).toBe(selected.length);
  });

  it('returns the union of the guidelines of each architecture', () => {
    const layered = ids(['typescript'], 'standard', ['layered']);
    const microservices = ids(['typescript'], 'standard', ['microservices']);
    const both = new Set(ids(['typescript'], 'standard', ['layered', 'microservices']));

    expect(both).toEqual(new Set([...layered, ...microservices]));
  });

  it('keeps every architecture at the full level only when the selection is "other"', () => {
    const everything = ids(['typescript'], 'full', ['other']);
    const layered = ids(['typescript'], 'full', ['layered']);

    expect(everything.length).toBeGreaterThan(layered.length);
  });

  it('does not keep every architecture at a lower level for "other"', () => {
    const other = ids(['typescript'], 'standard', ['other']);
    const layered = ids(['typescript'], 'standard', ['layered']);

    expect(other).not.toEqual(layered);
    expect(other).not.toContain('architecture-microservices');
  });

  it('returns the union of SQL and NoSQL database guidelines', () => {
    const sql = ids(['typescript'], 'full', ['layered'], ['sql']);
    const nosql = ids(['typescript'], 'full', ['layered'], ['nosql']);
    const both = new Set(ids(['typescript'], 'full', ['layered'], ['sql', 'nosql']));

    expect(both).toEqual(new Set([...sql, ...nosql]));
  });

  it('removes the Database category when no datasource is selected', () => {
    const none = ids(['typescript'], 'full', ['layered'], ['none']);
    const database = none.filter(id => loader.getMapping(id)?.category === 'Database');

    expect(database).toEqual([]);
  });

  it('does not filter on datasources when none are given', () => {
    const unfiltered = ids(['typescript'], 'full', ['layered']);
    const sql = ids(['typescript'], 'full', ['layered'], ['sql']);

    expect(unfiltered.length).toBeGreaterThanOrEqual(sql.length);
  });

  it('builds a category tree across languages', () => {
    const tree = loader.getCategoryTree(['typescript', 'python'], 'standard', ['layered'], ['sql']);
    const language = tree.find(category => category.name === 'Language');
    const names = language?.guidelines.map(guideline => guideline.id) ?? [];

    expect(names).toContain('typescript-basics');
    expect(names).toContain('python-basics');
  });
});
