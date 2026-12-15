import { WizardStateManager } from '../../utils/wizard-state';

const COMPLETE = {
  currentStep: 'summary' as const,
  languages: ['typescript' as const, 'python' as const],
  projectTypes: ['api' as const],
  assistant: 'claude-code' as const,
  setupType: 'quick' as const,
  architectures: ['hexagonal' as const, 'event-driven' as const],
  datasources: ['sql' as const],
  level: 'standard' as const,
};

describe('WizardStateManager', () => {
  it('is complete when every dimension holds at least one value', () => {
    expect(new WizardStateManager(COMPLETE).isComplete()).toBe(true);
  });

  it.each(['languages', 'projectTypes', 'architectures', 'datasources'] as const)(
    'is not complete when %s is empty',
    dimension => {
      expect(new WizardStateManager({ ...COMPLETE, [dimension]: [] }).isComplete()).toBe(false);
    }
  );

  it.each(['languages', 'projectTypes', 'architectures', 'datasources'] as const)(
    'is not complete when %s is missing',
    dimension => {
      expect(new WizardStateManager({ ...COMPLETE, [dimension]: undefined }).isComplete()).toBe(false);
    }
  );

  it('is not complete before the summary step', () => {
    expect(new WizardStateManager({ ...COMPLETE, currentStep: 'level' }).isComplete()).toBe(false);
  });

  it('keeps the selected lists when the state is updated', () => {
    const wizard = new WizardStateManager();

    wizard.updateState({ languages: ['rust', 'go'] });
    wizard.updateState({ level: 'full' });

    expect(wizard.getState().languages).toEqual(['rust', 'go']);
  });
});
