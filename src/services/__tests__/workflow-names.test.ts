import { isAicgenOwnedEntry, workflowSkillName } from '../workflow-names.js';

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
});
