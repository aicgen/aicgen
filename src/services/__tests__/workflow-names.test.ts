import { isAicgenOwnedEntry, qualifyLifecycleReferences, workflowSkillName } from '../workflow-names.js';

describe('workflow names', () => {
  it('prefixes lifecycle commands with acg-', () => {
    expect(workflowSkillName('ship')).toBe('acg-ship');
  });

  it('owns aicgen-* entries and acg-<lifecycle> skills, never a user\'s acg-* folders', () => {
    expect(isAicgenOwnedEntry('aicgen-security')).toBe(true);
    expect(isAicgenOwnedEntry('acg-ship')).toBe(true);
    expect(isAicgenOwnedEntry('acg-deploy')).toBe(false);
    expect(isAicgenOwnedEntry('my-skill')).toBe(false);
  });

  describe('qualifyLifecycleReferences', () => {
    it('namespaces a lifecycle command in backticks', () => {
      expect(qualifyLifecycleReferences('prompt the user to run `/research`')).toBe(
        'prompt the user to run `/acg-research`'
      );
    });

    it('namespaces a lifecycle command at the start of a line and before punctuation', () => {
      expect(qualifyLifecycleReferences('/plan first. Then /build.')).toBe('/acg-plan first. Then /acg-build.');
    });

    it('leaves docs paths such as docs/specs/ and docs/plans/ alone', () => {
      const text = 'Save to `docs/specs/{name}.md` and `docs/plans/{name}.md`';

      expect(qualifyLifecycleReferences(text)).toBe(text);
    });

    it('leaves URLs and file names that merely contain a lifecycle word alone', () => {
      const text = 'See https://example.com/plan and src/check/ship.ts and a/ship';

      expect(qualifyLifecycleReferences(text)).toBe(text);
    });

    it('leaves already namespaced commands alone', () => {
      expect(qualifyLifecycleReferences('run `/acg-spec`')).toBe('run `/acg-spec`');
    });

    it('leaves commands that are not lifecycle steps alone', () => {
      expect(qualifyLifecycleReferences('use /review or /compact')).toBe('use /review or /compact');
    });
  });
});
