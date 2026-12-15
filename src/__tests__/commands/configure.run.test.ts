/**
 * Runs the real `configureCommand` (what `aicgen init` / `aicgen configure` execute) against a
 * temporary project with the embedded guideline data. Only interactive prompts, the spinner,
 * colours and the AI service are replaced, so file generation, migration and output are real.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const mockSelect = jest.fn();
const mockConfirm = jest.fn();
const mockCheckbox = jest.fn();

jest.mock('@inquirer/prompts', () => ({
  select: (...args: unknown[]) => mockSelect(...args),
  confirm: (...args: unknown[]) => mockConfirm(...args),
  checkbox: (...args: unknown[]) => mockCheckbox(...args),
  input: jest.fn(),
  password: jest.fn(),
}));
jest.mock('ora', () => ({
  __esModule: true,
  default: () => {
    const spinner: Record<string, unknown> = {};
    for (const method of ['start', 'succeed', 'fail', 'warn', 'stop', 'info']) spinner[method] = () => spinner;
    return spinner;
  },
}));
jest.mock('chalk', () => ({
  __esModule: true,
  default: new Proxy({}, { get: () => (text: string) => text }),
}));
jest.mock('../../utils/banner', () => ({ showBanner: jest.fn() }));
jest.mock('../../utils/formatting', () => ({ createSummaryBox: jest.fn() }));
jest.mock('../../services/ai-analysis/ai-analysis.service', () => ({ AIAnalysisService: class {} }));
jest.mock('../../services/credential-service', () => ({ CredentialService: class {} }));

import { configureCommand } from '../../commands/configure.js';

describe('configureCommand (real command, mocked prompts)', () => {
  const originalCwd = process.cwd();
  const originalHome = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  let home: string;
  let projectRoot: string;
  let project: string;
  let logs: string[];

  interface CheckboxPrompt {
    message: string;
    choices: Array<{ value: string; checked?: boolean }>;
    validate: (selected: Array<{ value: string }>) => true | string;
  }

  /**
   * Answers the multi-select prompts by their message. A prompt without an answer returns the
   * choices that start ticked (the detected language). Answers go through the prompt's own
   * validation, as a real selection would.
   */
  function answerCheckboxes(answers: Record<string, string[]> = {}) {
    const defaults: Record<string, string[]> = {
      'Select project types:': ['api'],
      'Select architecture patterns:': ['layered'],
      'Select datasource types:': ['sql'],
      ...answers,
    };
    mockCheckbox.mockImplementation(async ({ message, choices, validate }: CheckboxPrompt) => {
      const values = message in defaults
        ? defaults[message]
        : choices.filter(choice => choice.checked).map(choice => choice.value);
      const verdict = validate(values.map(value => ({ value })));
      if (verdict !== true) throw new Error(`Invalid answer for "${message}": ${verdict}`);
      return values;
    });
  }

  /** Answers wizard prompts by their message; unknown prompts fail the test loudly. */
  function answer(overrides: Record<string, string> = {}, checkboxes: Record<string, string[]> = {}) {
    answerCheckboxes(checkboxes);
    const defaults: Record<string, string> = {
      'Select instruction level:': 'standard',
      'Which coding assistant will use these guidelines?': 'claude-code',
      ...overrides,
    };
    mockSelect.mockImplementation(async ({ message }: { message: string }) => {
      if (!(message in defaults)) throw new Error(`Unexpected prompt: ${message}`);
      return defaults[message];
    });
    // "Use AI to analyze...?" -> no.
    mockConfirm.mockImplementation(async ({ message }: { message: string }) => !message.startsWith('Use AI'));
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    projectRoot = await mkdtemp(join(tmpdir(), 'aicgen-configure-'));
    home = join(projectRoot, 'home');
    project = join(projectRoot, 'my-rust-service');
    await mkdir(join(project, 'src'), { recursive: true });
    await mkdir(home, { recursive: true });
    await writeFile(join(project, 'Cargo.toml'), '[package]\nname = "svc"\nversion = "0.1.0"\nedition = "2024"\n[dependencies]\naxum = "0.8"\n');
    await writeFile(join(project, 'src', 'main.rs'), 'fn main() {}\n');

    // Keep the developer's own ~/.aicgen custom data out of the run.
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    process.chdir(project);

    logs = [];
    jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { logs.push(args.join(' ')); });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    process.chdir(originalCwd);
    if (originalHome.HOME === undefined) delete process.env.HOME; else process.env.HOME = originalHome.HOME;
    if (originalHome.USERPROFILE === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = originalHome.USERPROFILE;
    await rm(projectRoot, { recursive: true, force: true });
  });

  it('generates Claude Code output titled with the project directory name, not "my-project"', async () => {
    answer();
    await configureCommand({});

    const claudeMd = await readFile(join(project, 'CLAUDE.md'), 'utf-8');
    expect(claudeMd).toContain('# my-rust-service - Development Guidelines');
    expect(claudeMd).not.toContain('my-project');
    expect(claudeMd).toContain('cargo test');
  });

  it('skips the assistant prompt when --assistant is given', async () => {
    answer();
    await configureCommand({ assistant: 'codex' });

    const prompts = mockSelect.mock.calls.map(call => (call[0] as { message: string }).message);
    expect(prompts).not.toContain('Which coding assistant will use these guidelines?');
    expect(existsSync(join(project, 'AGENTS.md'))).toBe(true);
    expect(existsSync(join(project, 'CLAUDE.md'))).toBe(false);
  });

  it('rejects an unsupported --assistant before asking anything', async () => {
    answer();
    await expect(configureCommand({ assistant: 'gemini-cli' })).rejects.toThrow('Unsupported assistant "gemini-cli"');
    expect(mockSelect).not.toHaveBeenCalled();
    expect(mockCheckbox).not.toHaveBeenCalled();
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it('prints the context budget summary and next steps', async () => {
    answer({ 'Select instruction level:': 'full' });
    await configureCommand({});

    const output = logs.join('\n');
    expect(output).toMatch(/Context budget/);
    expect(output).toMatch(/Always-on instructions: ~\d+ tokens/);
    expect(output).toMatch(/guideline file\(s\) load only when relevant/);
    expect(output).toMatch(/Next steps/);
  });

  it('reports aicgen 1.x files it replaced', async () => {
    await mkdir(join(project, '.claude', 'guidelines'), { recursive: true });
    await writeFile(join(project, '.claude', 'guidelines', 'old.md'), '# old 1.x guideline\n');
    answer();
    await configureCommand({ force: true });

    expect(logs.join('\n')).toMatch(/Replaced \d+ aicgen 1\.x file\(s\)/);
    expect(existsSync(join(project, '.claude', 'guidelines'))).toBe(false);
  });

  describe('several languages and architectures', () => {
    it('pre-ticks the detected language in the language prompt', async () => {
      answer();
      await configureCommand({});

      const languagePrompt = mockCheckbox.mock.calls
        .map(call => call[0] as CheckboxPrompt)
        .find(prompt => prompt.message === 'Select programming languages:');
      expect(languagePrompt?.choices.filter(choice => choice.checked).map(choice => choice.value)).toEqual(['rust']);
    });

    it('generates files for every language and architecture picked in the wizard', async () => {
      answer({}, {
        'Select programming languages:': ['rust', 'python'],
        'Select architecture patterns:': ['hexagonal', 'event-driven'],
        'Select datasource types:': ['sql', 'nosql'],
      });
      await configureCommand({});

      const agents = await readFile(join(project, 'AGENTS.md'), 'utf-8');
      expect(agents).toContain('**Languages:** rust, python');
      expect(agents).toContain('**Architectures:** hexagonal, event-driven');
      expect(agents).toContain('**Datasources:** sql, nosql');
      expect(existsSync(join(project, '.claude', 'rules', 'python-basics.md'))).toBe(true);
    });

    it('rejects a selection that combines "other" with another architecture', async () => {
      answer({}, { 'Select architecture patterns:': ['layered', 'other'] });

      await expect(configureCommand({})).rejects.toThrow('cannot be combined');
    });

    it('rejects an empty selection', async () => {
      answer({}, { 'Select programming languages:': [] });

      await expect(configureCommand({})).rejects.toThrow('Select at least one language');
    });

    it('uses --language and --architecture without asking for them', async () => {
      answer();
      await configureCommand({ language: ['typescript,python'], architecture: ['hexagonal', 'event-driven'] });

      const prompts = mockCheckbox.mock.calls.map(call => (call[0] as CheckboxPrompt).message);
      expect(prompts).not.toContain('Select programming languages:');
      expect(prompts).not.toContain('Select architecture patterns:');
      const agents = await readFile(join(project, 'AGENTS.md'), 'utf-8');
      expect(agents).toContain('**Languages:** typescript, python');
      expect(agents).toContain('**Architectures:** hexagonal, event-driven');
    });

    it('rejects an unknown --language before asking anything', async () => {
      answer();

      await expect(configureCommand({ language: ['typescript,cobol'] })).rejects.toThrow('Invalid language: cobol');
      expect(mockCheckbox).not.toHaveBeenCalled();
    });

    it('rejects an unknown --architecture before asking anything', async () => {
      answer();

      await expect(configureCommand({ architecture: ['spaghetti'] })).rejects.toThrow('Invalid architecture: spaghetti');
      expect(mockSelect).not.toHaveBeenCalled();
    });
  });
});
