import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { buildAddableTree, loadExistingConfig } from '../../commands/quick-add.js';
import { AssistantFileWriter } from '../../services/assistant-file-writer.js';
import { WorkflowInjector } from '../../services/workflow-injector.js';
import { GuidelineLoader } from '../../services/guideline-loader.js';
import { EmbeddedDataSource } from '../../services/data-source.js';
import type { ProfileSelection } from '../../models/profile.js';

jest.mock('@inquirer/prompts', () => ({ select: jest.fn(), checkbox: jest.fn(), confirm: jest.fn(), Separator: class {} }));
jest.mock('chalk', () => ({ __esModule: true, default: new Proxy({}, { get: () => (text: string) => text }) }));
jest.mock('ora', () => ({ __esModule: true, default: () => ({ start: () => ({}), succeed: () => ({}), fail: () => ({}) }) }));
jest.mock('../../utils/banner', () => ({ showBanner: jest.fn() }));

const config = (level: ProfileSelection['level']): ProfileSelection => ({
  assistant: 'claude-code', languages: ['rust'], level, architectures: ['layered'], projectTypes: ['cli'], projectName: 'demo', datasources: ['sql'],
});

describe('quick-add candidates', () => {
  let loader: GuidelineLoader;
  beforeAll(async () => { loader = await GuidelineLoader.create(new EmbeddedDataSource()); });

  const ids = (level: ProfileSelection['level']) =>
    new Set(buildAddableTree(loader, config(level)).flatMap(category => category.guidelines.map(g => g.id)));

  it('offers guidelines the basic profile does not include, not what is already installed', () => {
    const installed = loader.getGuidelinesForProfile(['rust'], 'basic', ['layered'], ['sql']);
    const offered = ids('basic');

    expect(offered.size).toBeGreaterThan(20);
    for (const id of installed) expect(offered.has(id)).toBe(false);
    expect(offered.has('security-supply-chain')).toBe(true);
  });

  it('offers fewer guidelines as the profile grows and never lists installed ones', () => {
    expect(ids('standard').size).toBeLessThan(ids('basic').size);
    const installed = loader.getGuidelinesForProfile(['rust'], 'full', ['layered'], ['sql']);
    for (const id of installed) expect(ids('full').has(id)).toBe(false);
  });

  it('only offers guidelines for the project language and carries their descriptions', () => {
    const tree = buildAddableTree(loader, config('basic'));
    const all = tree.flatMap(category => category.guidelines);
    expect(all.some(g => g.id.startsWith('python-'))).toBe(false);
    expect(all.every(g => typeof g.description === 'string' && g.description.includes('Use when'))).toBe(true);
    expect(tree.every(category => category.count === category.guidelines.length && category.count > 0)).toBe(true);
  });
});

describe('quick-add profile round trip', () => {
  const roots: string[] = [];
  afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });

  const writeAgentsFile = async (profile: ProfileSelection): Promise<string> => {
    const root = await mkdtemp(join(tmpdir(), 'aicgen-quick-add-'));
    roots.push(root);
    const loader = await GuidelineLoader.create(new EmbeddedDataSource());
    const writer = await AssistantFileWriter.create(WorkflowInjector.fromContent('# SDLC\n'));
    const ids = loader.getGuidelinesForProfile(profile.languages, profile.level, profile.architectures, profile.datasources);
    const files = await writer.generateFiles(profile.assistant, ids, profile, root);
    const agents = files.find(file => file.path.endsWith('AGENTS.md'));
    await writeFile(join(root, 'AGENTS.md'), agents?.content ?? '');
    return root;
  };

  it('reads back several languages, architectures, types and datasources', async () => {
    const profile: ProfileSelection = {
      assistant: 'claude-code', languages: ['typescript', 'python'], level: 'full', architectures: ['hexagonal', 'event-driven'],
      projectTypes: ['api', 'cli'], projectName: 'demo', datasources: ['sql', 'nosql'],
    };

    const loaded = await loadExistingConfig(await writeAgentsFile(profile), 'claude-code');

    expect(loaded).toMatchObject({
      languages: ['typescript', 'python'], level: 'full', architectures: ['hexagonal', 'event-driven'],
      projectTypes: ['api', 'cli'], datasources: ['sql', 'nosql'],
    });
  });

  it('reads back a single-value profile', async () => {
    const loaded = await loadExistingConfig(await writeAgentsFile(config('standard')), 'claude-code');

    expect(loaded).toMatchObject({ languages: ['rust'], level: 'standard', architectures: ['layered'], projectTypes: ['cli'], datasources: ['sql'] });
  });

  it('reads an AGENTS.md written by aicgen 2.0.0', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aicgen-quick-add-'));
    roots.push(root);
    await writeFile(join(root, 'AGENTS.md'), '# AGENTS.md\n\n**Language:** python\n**Type:** api\n**Instruction Level:** full\n**Architecture:** hexagonal\n');

    const loaded = await loadExistingConfig(root, 'claude-code');

    expect(loaded).toMatchObject({ languages: ['python'], level: 'full', architectures: ['hexagonal'], projectTypes: ['api'] });
  });

  it('keeps the defaults for a field the file does not carry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aicgen-quick-add-'));
    roots.push(root);
    await writeFile(join(root, 'AGENTS.md'), '**Language:** go\n');

    const loaded = await loadExistingConfig(root, 'claude-code');

    expect(loaded.datasources).toEqual(['sql']);
  });
});
