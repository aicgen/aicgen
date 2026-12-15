/**
 * Commander option parser for values that may be repeated (`--language a --language b`) and
 * that may each be comma-separated (`--language a,b`). Values are collected as given;
 * `parseList` in `profile-selection` splits and validates them.
 */
export function collectOption(value: string, previous: string[]): string[] {
  return [...previous, value];
}
