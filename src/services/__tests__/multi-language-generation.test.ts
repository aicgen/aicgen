import { AssistantFileWriter } from '../assistant-file-writer.js';
import { GuidelineLoader } from '../guideline-loader.js';
import { EmbeddedDataSource } from '../data-source.js';
import { WorkflowInjector } from '../workflow-injector.js';
import { withPosixPaths } from '../../test-utils/paths.js';
import type { ProfileSelection } from '../../models/profile.js';

jest.mock('chalk', () => ({ __esModule: true, default: new Proxy({}, { get: () => (text: string) => text }) }));

const selection = (overrides: Partial<ProfileSelection> = {}): ProfileSelection => ({
  assistant: 'claude-code',
  languages: ['typescript', 'python'],
  level: 'full',
  architectures: ['hexagonal', 'event-driven'],
  projectTypes: ['api', 'cli'],
  projectName: 'demo',
  datasources: ['sql', 'nosql'],
  ...overrides,
});

describe('multi-value profile generation', () => {
  let writer: AssistantFileWriter;
  let loader: GuidelineLoader;

  beforeAll(async () => {
    loader = await GuidelineLoader.create(new EmbeddedDataSource());
  });

  beforeEach(async () => {
    writer = withPosixPaths(await AssistantFileWriter.create(WorkflowInjector.fromContent('# SDLC\n')));
  });

  const generate = (profile: ProfileSelection, assistant: ProfileSelection['assistant'] = profile.assistant) => {
    const ids = loader.getGuidelinesForProfile(profile.languages, profile.level, profile.architectures, profile.datasources);
    return writer.generateFiles(assistant, ids, profile, '/tmp/demo');
  };

  const content = (files: { path: string; content: string }[], suffix: string): string => {
    const file = files.find(candidate => candidate.path.endsWith(suffix));
    if (!file) throw new Error(`No generated file ends with ${suffix}`);
    return file.content;
  };

  describe('AGENTS.md profile block', () => {
    it('lists every language, type, architecture and datasource', async () => {
      const agents = content(await generate(selection()), 'AGENTS.md');

      expect(agents).toContain('**Languages:** typescript, python');
      expect(agents).toContain('**Types:** api, cli');
      expect(agents).toContain('**Architectures:** hexagonal, event-driven');
      expect(agents).toContain('**Datasources:** sql, nosql');
    });

    it('keeps the singular labels for a single-value profile', async () => {
      const agents = content(
        await generate(selection({ languages: ['rust'], architectures: ['layered'], projectTypes: ['cli'], datasources: ['sql'] })),
        'AGENTS.md'
      );

      expect(agents).toContain('**Language:** rust');
      expect(agents).toContain('**Type:** cli');
      expect(agents).toContain('**Architecture:** layered');
      expect(agents).toContain('**Datasource:** sql');
    });

    it('omits the architecture line when the architecture is unspecified', async () => {
      const agents = content(await generate(selection({ architectures: ['other'] })), 'AGENTS.md');

      expect(agents).not.toContain('**Architecture');
      expect(agents).not.toContain('## Architecture');
    });

    it('describes several architectures in the Architecture section', async () => {
      const agents = content(await generate(selection()), 'AGENTS.md');

      expect(agents).toContain('combines the **hexagonal** and **event-driven** architectures');
    });

    it('has a commands heading for each language', async () => {
      const agents = content(await generate(selection()), 'AGENTS.md');

      expect(agents).toContain('### typescript');
      expect(agents).toContain('### python');
      expect(agents).toContain('pytest');
    });
  });

  describe('role line', () => {
    it('names every language and architecture', async () => {
      const claudeMd = content(await generate(selection()), 'CLAUDE.md');

      expect(claudeMd).toContain('specialized in typescript and python, following hexagonal and event-driven architectures.');
    });

    it('keeps the classic wording for one language and one architecture', async () => {
      const claudeMd = content(
        await generate(selection({ languages: ['rust'], architectures: ['layered'] })),
        'CLAUDE.md'
      );

      expect(claudeMd).toContain('specialized in rust and layered architecture.');
    });

    it('uses the same focus in the Copilot instructions', async () => {
      const copilot = content(await generate(selection({ assistant: 'copilot' })), '.github/copilot-instructions.md');

      expect(copilot).toContain('specialized in typescript and python, following hexagonal and event-driven architectures.');
    });
  });

  describe('scoped rules', () => {
    it('scopes a Python guideline to Python files only', async () => {
      const rule = content(await generate(selection()), '.claude/rules/python-basics.md');

      expect(rule).toContain('**/*.py');
      expect(rule).not.toContain('**/*.ts');
    });

    it('scopes a language-agnostic guideline to every selected language', async () => {
      const rule = content(await generate(selection()), '.claude/rules/code-style-naming.md');

      expect(rule).toContain('**/*.ts');
      expect(rule).toContain('**/*.py');
    });
  });

  describe('Claude Code extras', () => {
    it('adds the Rust permissions when Rust is one of several languages', async () => {
      const settings = JSON.parse(content(await generate(selection({ languages: ['typescript', 'rust'] })), '.claude/settings.json'));

      expect(settings.permissions.allow).toContain('Bash(cargo test *)');
    });

    it('does not add the Rust permissions without Rust', async () => {
      const settings = JSON.parse(content(await generate(selection()), '.claude/settings.json'));

      expect(settings.permissions.allow).not.toContain('Bash(cargo test *)');
    });

    it('includes the standards of every selected language in the guideline checker', async () => {
      const checker = content(await generate(selection({ languages: ['typescript', 'rust'] })), '.claude/agents/guideline-checker.md');

      expect(checker).toContain('### TypeScript/JavaScript Standards');
      expect(checker).toContain('### Rust Standards');
    });

    it('generates the architecture reviewer for a multi-architecture profile', async () => {
      const files = await generate(selection());

      expect(files.some(file => file.path.endsWith('.claude/agents/architecture-reviewer.md'))).toBe(true);
    });
  });

  describe('every assistant', () => {
    it.each(['claude-code', 'copilot', 'antigravity', 'codex'] as const)('generates %s files for a multi-value profile', async assistant => {
      const files = await generate(selection({ assistant }));

      expect(files.length).toBeGreaterThan(5);
      expect(content(files, 'AGENTS.md')).toContain('**Languages:** typescript, python');
    });
  });

  describe('budget', () => {
    const OVERSIZED_CLAUDE_MD = [{ path: '/tmp/demo/CLAUDE.md', content: 'word '.repeat(5000), type: 'guideline' as const }];

    it('keeps an eleven-language basic profile within the always-on budget', async () => {
      const profile = selection({
        languages: ['rust', 'python', 'go', 'java', 'csharp', 'ruby', 'kotlin', 'php', 'swift', 'dart', 'typescript'],
        level: 'basic',
        architectures: ['layered'],
        datasources: ['sql'],
      });
      const findings = writer.analyzeBudget(profile.assistant, profile, await generate(profile));

      expect(findings.filter(finding => finding.kind === 'always-on' && finding.severity !== 'ok')).toEqual([]);
    });

    it('explains an always-on warning with the number of selected languages', () => {
      const findings = writer.analyzeBudget('claude-code', selection(), OVERSIZED_CLAUDE_MD);

      expect(findings[0]?.message).toContain('The 2 selected languages each add a commands section');
    });

    it('does not mention languages in a warning for a single-language profile', () => {
      const findings = writer.analyzeBudget('claude-code', selection({ languages: ['rust'] }), OVERSIZED_CLAUDE_MD);

      expect(findings[0]?.message).toContain('exceeds');
      expect(findings[0]?.message).not.toContain('selected languages');
    });

    it('keeps a two-language full profile within the always-on budget', async () => {
      const profile = selection();
      const findings = writer.analyzeBudget(profile.assistant, profile, await generate(profile));
      const warnings = findings.filter(finding => finding.kind === 'always-on' && finding.severity !== 'ok');

      expect(warnings).toEqual([]);
    });
  });
});
