import { checkbox } from '@inquirer/prompts';
import { LANGUAGES, PROJECT_TYPES, ARCHITECTURES, DATASOURCES } from '../constants';
import { BACK_OPTION, BACK_VALUE } from '../utils/wizard-state';
import { SelectionDimension, SelectionValue, validateList } from '../services/profile-selection';

/**
 * Multi-select prompts for the profile dimensions. Used by both the configure and the init
 * wizards so they ask the same questions and apply the same rules (at least one choice,
 * and "other" / "none" cannot be combined with other choices).
 */

interface PromptChoice {
  value: string;
  name: string;
  description?: string;
}

interface PromptSettings {
  dimension: SelectionDimension;
  message: string;
  choices: readonly PromptChoice[];
  /** Values that start ticked, for example the detected language. */
  defaults?: readonly string[];
  /** Adds a "← Back" choice; picking it alone returns BACK_VALUE. */
  canGoBack?: boolean;
}

export type PromptResult<D extends SelectionDimension> = SelectionValue<D>[] | typeof BACK_VALUE;

async function promptList<D extends SelectionDimension>(settings: PromptSettings & { dimension: D }): Promise<PromptResult<D>> {
  const { dimension, message, choices, defaults = [], canGoBack = false } = settings;

  const answers = await checkbox<string>({
    message,
    choices: [
      ...(canGoBack ? [{ value: BACK_VALUE, name: BACK_OPTION, description: 'Go back to previous step' }] : []),
      ...choices.map(choice => ({ ...choice, checked: defaults.includes(choice.value) })),
    ],
    validate: selected => {
      const values = selected.map(choice => choice.value);
      if (values.includes(BACK_VALUE)) {
        return values.length === 1 ? true : `"${BACK_OPTION}" cannot be combined with other choices.`;
      }
      return validateList(dimension, values) ?? true;
    },
  });

  if (answers.includes(BACK_VALUE)) {
    return BACK_VALUE;
  }
  return answers as SelectionValue<D>[];
}

export function promptLanguages(detected: readonly string[] = [], canGoBack = false) {
  return promptList({
    dimension: 'languages',
    message: 'Select programming languages:',
    choices: LANGUAGES.map(language => ({ value: language.value, name: language.name })),
    defaults: detected,
    canGoBack,
  });
}

export function promptProjectTypes(canGoBack = false) {
  return promptList({
    dimension: 'projectTypes',
    message: 'Select project types:',
    choices: PROJECT_TYPES,
    canGoBack,
  });
}

export function promptArchitectures(canGoBack = false) {
  return promptList({
    dimension: 'architectures',
    message: 'Select architecture patterns:',
    choices: ARCHITECTURES,
    canGoBack,
  });
}

export function promptDatasources(canGoBack = false) {
  return promptList({
    dimension: 'datasources',
    message: 'Select datasource types:',
    choices: DATASOURCES,
    canGoBack,
  });
}
