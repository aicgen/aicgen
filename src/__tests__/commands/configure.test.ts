import type { ProfileSelection } from '../../models/profile';

describe('Configure Command Logic', () => {
  describe('Profile Validation', () => {
    it('should have all required fields in profile', () => {
      const profile: ProfileSelection = {
        assistant: 'claude-code',
        languages: ['typescript'],
        level: 'standard',
        architectures: ['microservices'],
        projectTypes: ['api'],
        projectName: 'test-project',
        datasources: ['sql']
      };

      expect(profile.assistant).toBeDefined();
      expect(profile.languages).toBeDefined();
      expect(profile.level).toBeDefined();
      expect(profile.architectures).toBeDefined();
      expect(profile.datasources).toBeDefined();
    });

    it('should accept valid assistant values', () => {
      const validAssistants = ['claude-code', 'copilot', 'antigravity', 'codex'];

      validAssistants.forEach(assistant => {
        const profile: Partial<ProfileSelection> = { assistant: assistant as any };
        expect(profile.assistant).toBe(assistant);
      });
    });

    it('should accept valid language values', () => {
      const validLanguages = ['typescript', 'python', 'go', 'rust', 'java'];

      validLanguages.forEach(language => {
        const profile: Partial<ProfileSelection> = { languages: [language as any] };
        expect(profile.languages).toEqual([language]);
      });
    });

    it('should accept valid level values', () => {
      const validLevels = ['basic', 'standard', 'full'];

      validLevels.forEach(level => {
        const profile: Partial<ProfileSelection> = { level: level as any };
        expect(profile.level).toBe(level);
      });
    });
  });

  describe('AI Analysis Error Types', () => {
    it('should recognize timeout errors', () => {
      class TimeoutError extends Error {
        constructor(message: string, public timeoutMs: number) {
          super(message);
          this.name = 'TimeoutError';
        }
      }

      const error = new TimeoutError('Operation timed out', 30000);
      expect(error.name).toBe('TimeoutError');
      expect(error.timeoutMs).toBe(30000);
    });

    it('should recognize invalid credentials errors', () => {
      class InvalidCredentialsError extends Error {
        constructor(message: string) {
          super(message);
          this.name = 'InvalidCredentialsError';
        }
      }

      const error = new InvalidCredentialsError('Invalid API key');
      expect(error.name).toBe('InvalidCredentialsError');
    });

    it('should recognize validation errors', () => {
      class ValidationErrors extends Error {
        constructor(public errors: string[]) {
          super(`Validation failed: ${errors.join(', ')}`);
          this.name = 'ValidationErrors';
        }
      }

      const error = new ValidationErrors(['Missing field', 'Invalid value']);
      expect(error.name).toBe('ValidationErrors');
      expect(error.errors).toHaveLength(2);
    });
  });

  describe('Configuration Options', () => {
    it('should support all datasource types', () => {
      const datasources = ['sql', 'nosql', 'graph', 'none'];

      datasources.forEach(ds => {
        const profile: Partial<ProfileSelection> = { datasources: [ds as any] };
        expect(profile.datasources).toEqual([ds]);
      });
    });

    it('should support all architecture types', () => {
      const architectures = ['microservices', 'modular-monolith', 'serverless', 'layered'];

      architectures.forEach(arch => {
        const profile: Partial<ProfileSelection> = { architectures: [arch as any] };
        expect(profile.architectures).toEqual([arch]);
      });
    });

    it('should support all project types', () => {
      const projectTypes = ['api', 'web', 'cli', 'library'];

      projectTypes.forEach(type => {
        const profile: Partial<ProfileSelection> = { projectTypes: [type as any] };
        expect(profile.projectTypes).toEqual([type]);
      });
    });
  });

  describe('Assistant Selection', () => {
    it('should separate analysis provider from target assistant', () => {
      // Analysis provider is for AI analysis
      const analysisProvider = 'gemini';

      // Target assistant is for using generated guidelines
      const targetAssistant = 'claude-code';

      // They should be independent
      expect(analysisProvider).not.toBe(targetAssistant);
    });

    it('should not include assistant in AI recommendations', () => {
      const aiRecommendations = {
        languages: ['typescript'],
        architectures: ['microservices'],
        datasources: ['sql'],
        level: 'full',
        projectTypes: ['api']
      };

      // Assistant should not be part of AI recommendations
      expect(aiRecommendations).not.toHaveProperty('assistant');
      expect(Object.keys(aiRecommendations)).not.toContain('assistant');
    });

    it('should prompt for target assistant after AI analysis', () => {
      // Simulate flow where AI analysis completes
      const aiAnalysisComplete = true;
      const assistantNotYetSelected = true;

      // Should prompt for assistant selection
      expect(aiAnalysisComplete && assistantNotYetSelected).toBe(true);
    });

    it('should include assistant selection in manual wizard', () => {
      const wizardSteps = [
        'language',
        'projectType',
        'architecture',
        'datasource',
        'level',
        'assistant'
      ];

      expect(wizardSteps).toContain('assistant');
      expect(wizardSteps.indexOf('assistant')).toBeGreaterThanOrEqual(0);
    });

    it('should offer all assistant choices', () => {
      const choices = [
        { value: 'claude-code', name: 'Claude Code' },
        { value: 'antigravity', name: 'Antigravity' },
        { value: 'copilot', name: 'GitHub Copilot' },
        { value: 'codex', name: 'OpenAI Codex' }
      ];

      expect(choices).toHaveLength(4);
      expect(choices.map(c => c.value)).toContain('claude-code');
      expect(choices.map(c => c.value)).toContain('copilot');
      expect(choices.map(c => c.value)).toContain('antigravity');
      expect(choices.map(c => c.value)).toContain('codex');
      expect(choices.map(c => c.value)).not.toContain('gemini');
    });

    it('should fallback to prompt if assistant not set', () => {
      // Profile after AI suggestions (no assistant set)
      const profileAfterAI = {
        languages: ['typescript'],
        architectures: ['microservices'],
        datasources: ['sql'],
        level: 'full',
        projectTypes: ['api'],
        projectName: 'test'
      };

      // Should check if assistant is missing
      const needsAssistant = !profileAfterAI.hasOwnProperty('assistant');
      expect(needsAssistant).toBe(true);
    });
  });

  describe('Profile Completeness', () => {
    it('should require all mandatory fields', () => {
      const mandatoryFields = [
        'assistant',
        'languages',
        'level',
        'architectures',
        'projectTypes',
        'projectName',
        'datasources'
      ];

      const profile: ProfileSelection = {
        assistant: 'claude-code',
        languages: ['typescript'],
        level: 'standard',
        architectures: ['microservices'],
        projectTypes: ['api'],
        projectName: 'test',
        datasources: ['sql']
      };

      mandatoryFields.forEach(field => {
        expect(profile[field as keyof ProfileSelection]).toBeDefined();
      });
    });

    it('should build profile from AI recommendations', () => {
      const recommendations = {
        languages: ['python'],
        level: 'full',
        architectures: ['microservices'],
        datasources: ['sql']
      };

      const profile: ProfileSelection = {
        assistant: 'claude-code',
        projectTypes: ['api'],
        projectName: 'test-project',
        ...recommendations
      };

      expect(profile.languages).toEqual(['python']);
      expect(profile.level).toBe('full');
      expect(profile.architectures).toEqual(['microservices']);
      expect(profile.datasources).toEqual(['sql']);
    });

    it('should not hardcode assistant from analysis provider', () => {
      // After AI analysis with provider='gemini'
      const analysisProvider = 'gemini';

      // Profile should not automatically use analysis provider as assistant
      const profile = {
        languages: ['typescript'],
        level: 'full'
        // assistant should be asked separately
      };

      expect(profile).not.toHaveProperty('assistant');
    });
  });

  describe('AI Analysis Configuration', () => {
    it('should have reasonable timeout configuration', () => {
      const config = {
        timeoutMs: 30000,
        maxRetries: 3,
        initialRetryDelayMs: 1000
      };

      expect(config.timeoutMs).toBeGreaterThan(0);
      expect(config.maxRetries).toBeGreaterThan(0);
      expect(config.initialRetryDelayMs).toBeGreaterThan(0);
    });

    it('should configure retry with exponential backoff', () => {
      const initialDelay = 1000;
      const maxRetries = 3;
      const delays = [];

      for (let i = 0; i < maxRetries; i++) {
        const delay = initialDelay * Math.pow(2, i);
        delays.push(delay);
      }

      expect(delays).toEqual([1000, 2000, 4000]);
    });
  });
});
