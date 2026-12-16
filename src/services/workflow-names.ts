/**
 * Lifecycle workflow commands are invoked as /acg-spec ... /acg-ship. The prefix keeps them
 * from clashing with built-in or user commands such as /plan, /check or /ship, and is the same
 * for every assistant.
 */
export const WORKFLOW_PREFIX = 'acg-';

export const LIFECYCLE_COMMAND_NAMES = ['spec', 'research', 'plan', 'build', 'check', 'ship'] as const;

export function workflowSkillName(name: string): string {
  return `${WORKFLOW_PREFIX}${name}`;
}

/** True for entries aicgen generated into a shared folder: aicgen-* files and acg-<lifecycle> skills. */
export function isAicgenOwnedEntry(entry: string): boolean {
  if (entry.startsWith('aicgen-')) return true;
  return LIFECYCLE_COMMAND_NAMES.some(name => entry === workflowSkillName(name));
}

// A "/name" that is a lifecycle command, not part of a path (docs/specs/), a URL or a longer word.
const LIFECYCLE_REFERENCE = new RegExp(
  `(?<![\\w/.-])/(${LIFECYCLE_COMMAND_NAMES.join('|')})(?![\\w/-])`,
  'g'
);

/** Rewrite bare lifecycle references such as `/spec` to the namespaced `/acg-spec`. */
export function qualifyLifecycleReferences(text: string): string {
  return text.replace(LIFECYCLE_REFERENCE, (_match, name: string) => `/${workflowSkillName(name)}`);
}
