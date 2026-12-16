const mockCheckbox = jest.fn();
jest.mock('@inquirer/prompts', () => ({ checkbox: (...args: unknown[]) => mockCheckbox(...args) }));

import { promptArchitectures, promptDatasources, promptLanguages, promptProjectTypes } from '../../commands/profile-prompts';
import { BACK_VALUE } from '../../utils/wizard-state';

interface CheckboxConfig {
  message: string;
  choices: Array<{ value: string; name: string; checked?: boolean }>;
  validate: (selected: Array<{ value: string }>) => true | string;
}

const config = (): CheckboxConfig => mockCheckbox.mock.calls[0]?.[0] as CheckboxConfig;
const verdict = (...values: string[]) => config().validate(values.map(value => ({ value })));

describe('profile prompts', () => {
  beforeEach(() => {
    mockCheckbox.mockReset();
    mockCheckbox.mockResolvedValue(['typescript']);
  });

  describe('promptLanguages', () => {
    it('ticks the detected languages', async () => {
      await promptLanguages(['python']);

      expect(config().choices.filter(choice => choice.checked).map(choice => choice.value)).toEqual(['python']);
    });

    it('ticks nothing when no language was detected', async () => {
      await promptLanguages();

      expect(config().choices.some(choice => choice.checked)).toBe(false);
    });

    it('offers every language and no back choice by default', async () => {
      await promptLanguages();

      expect(config().choices).toHaveLength(12);
      expect(config().choices.some(choice => choice.value === BACK_VALUE)).toBe(false);
    });

    it('returns the languages the user picked', async () => {
      mockCheckbox.mockResolvedValue(['typescript', 'python']);

      expect(await promptLanguages()).toEqual(['typescript', 'python']);
    });

    it('accepts several languages', async () => {
      await promptLanguages();

      expect(verdict('typescript', 'python')).toBe(true);
    });

    it('rejects an empty selection', async () => {
      await promptLanguages();

      expect(verdict()).toBe('Select at least one language.');
    });
  });

  describe('promptArchitectures', () => {
    it('accepts several architectures', async () => {
      await promptArchitectures();

      expect(verdict('hexagonal', 'event-driven')).toBe(true);
    });

    it('rejects "other" combined with another architecture', async () => {
      await promptArchitectures();

      expect(verdict('other', 'layered')).toContain('cannot be combined');
    });

    it('accepts "other" alone', async () => {
      await promptArchitectures();

      expect(verdict('other')).toBe(true);
    });
  });

  describe('promptDatasources', () => {
    it('accepts SQL and NoSQL together', async () => {
      await promptDatasources();

      expect(verdict('sql', 'nosql')).toBe(true);
    });

    it('rejects "none" combined with a database', async () => {
      await promptDatasources();

      expect(verdict('none', 'sql')).toContain('cannot be combined');
    });
  });

  describe('promptProjectTypes', () => {
    it('accepts several project types', async () => {
      await promptProjectTypes();

      expect(verdict('api', 'cli')).toBe(true);
    });
  });

  describe('going back', () => {
    it('adds a back choice first when going back is possible', async () => {
      await promptArchitectures(true);

      expect(config().choices[0]?.value).toBe(BACK_VALUE);
    });

    it('returns the back marker when only back is picked', async () => {
      mockCheckbox.mockResolvedValue([BACK_VALUE]);

      expect(await promptArchitectures(true)).toBe(BACK_VALUE);
    });

    it('accepts back on its own', async () => {
      await promptArchitectures(true);

      expect(verdict(BACK_VALUE)).toBe(true);
    });

    it('rejects back combined with other choices', async () => {
      await promptArchitectures(true);

      expect(verdict(BACK_VALUE, 'layered')).toContain('cannot be combined');
    });
  });
});
