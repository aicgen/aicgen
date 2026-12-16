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
