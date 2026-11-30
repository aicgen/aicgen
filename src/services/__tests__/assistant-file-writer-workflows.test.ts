import { withPosixPaths } from '../../test-utils/paths.js';
import { AssistantFileWriter } from '../assistant-file-writer.js';
import { WorkflowInjector } from '../workflow-injector.js';

// Mock modules that transitively import config.ts (which uses import.meta.url,
// incompatible with Jest's CJS transform mode).
jest.mock('../guideline-loader', () => ({
  GuidelineLoader: {
    create: jest.fn().mockResolvedValue({
      getMapping: jest.fn().mockReturnValue(undefined),
      loadGuideline: jest.fn().mockReturnValue(''),
    }),
  },
}));

jest.mock('../subagent-generator', () => ({
  SubAgentGenerator: jest.fn().mockImplementation(() => ({
    generateSubAgents: jest.fn().mockResolvedValue([]),
    generateSkills: jest.fn().mockResolvedValue([]),
  })),
}));

const SAMPLE_SDLC_CONTENT = `# SDLC Workflows

## /spec [name]
Capture the full specification for a feature or task.

**Steps:**
1. Ask for a feature name

---

## /research
Analyze the active spec.

**Steps:**
1. Read the spec

---

## /plan
Produce a phased implementation plan.

**Steps:**
1. Read the spec

---

## /build [phase]
Execute the next phase.

**Steps:**
1. Read the plan

---

## /check
Verify implementation.

**Steps:**
1. Run tests

---

## /ship
Pre-flight wrap-up.

**Steps:**
1. Run tests
`;

const MOCK_SELECTION = {
  assistant: 'claude-code' as const,
  language: 'typescript' as const,
  level: 'standard' as const,
  architecture: 'layered' as const,
  projectType: 'backend' as const,
  projectName: 'test-project',
  datasource: 'none' as const,
};

describe('AssistantFileWriter — workflow injection', () => {
  let writer: AssistantFileWriter;
  let workflowInjector: WorkflowInjector;

  beforeEach(async () => {
    workflowInjector = WorkflowInjector.fromContent(SAMPLE_SDLC_CONTENT);
    writer = withPosixPaths(await AssistantFileWriter.create(workflowInjector));
  });

  describe('claude-code', () => {
    it('should include 6 workflow files in generated output', async () => {
      const files = await writer.generateFiles('claude-code', [], MOCK_SELECTION, '/tmp/test');
      const workflowFiles = files.filter(f => f.type === 'workflow');
      expect(workflowFiles).toHaveLength(6);
    });

    it('should generate namespaced workflow skills instead of bare slash commands', async () => {
      const files = await writer.generateFiles('claude-code', [], MOCK_SELECTION, '/tmp/test');
      const workflowFiles = files.filter(f => f.type === 'workflow');
      expect(workflowFiles.some(f => f.path.endsWith('.claude/skills/aicgen-spec/SKILL.md'))).toBe(true);
      expect(workflowFiles.some(f => f.path.endsWith('.claude/skills/aicgen-ship/SKILL.md'))).toBe(true);
      expect(files.some(f => f.path.includes('.claude/commands/'))).toBe(false);
    });

    it('should include Workflows section in CLAUDE.md', async () => {
      const files = await writer.generateFiles('claude-code', [], MOCK_SELECTION, '/tmp/test');
      const claudeMd = files.find(f => f.path.endsWith('CLAUDE.md'));
      expect(claudeMd?.content).toContain('## Workflows');
      expect(claudeMd?.content).toContain('/aicgen-spec');
      expect(claudeMd?.content).not.toContain('`/ship`');
    });
  });

  describe('copilot', () => {
    it('should include one workflow skill per SDLC command', async () => {
      const files = await writer.generateFiles('copilot', [], { ...MOCK_SELECTION, assistant: 'copilot' }, '/tmp/test');
      const workflowFiles = files.filter(f => f.type === 'workflow');
      expect(workflowFiles).toHaveLength(6);
      expect(workflowFiles.every(f => f.path.includes('.github/skills/aicgen-'))).toBe(true);
    });

    it('should not emit deprecated prompt files or an always-on workflows instruction file', async () => {
      const files = await writer.generateFiles('copilot', [], { ...MOCK_SELECTION, assistant: 'copilot' }, '/tmp/test');

      expect(files.some(f => f.path.includes('.github/prompts/'))).toBe(false);
      expect(files.some(f => f.path.endsWith('workflows.instructions.md'))).toBe(false);
    });

    it('should name skill-based commands with the aicgen- prefix in copilot-instructions.md and AGENTS.md', async () => {
      const files = await writer.generateFiles('copilot', [], { ...MOCK_SELECTION, assistant: 'copilot' }, '/tmp/test');
      const agentsMd = files.find(f => f.path.endsWith('AGENTS.md'))!;

      expect(agentsMd.content).toContain('/aicgen-spec');
    });

    it('should add the guard hook only at the full level', async () => {
      const standard = await writer.generateFiles('copilot', [], { ...MOCK_SELECTION, assistant: 'copilot', level: 'standard' }, '/tmp/test');
      const full = await writer.generateFiles('copilot', [], { ...MOCK_SELECTION, assistant: 'copilot', level: 'full' }, '/tmp/test');

      expect(standard.some(f => f.path.endsWith('.github/hooks/aicgen-guard.json'))).toBe(false);
      expect(full.some(f => f.path.endsWith('.github/hooks/aicgen-guard.json'))).toBe(true);
    });
  });

  describe('codex', () => {
    it('should include project-local plugin files with 6 namespaced skills', async () => {
      const files = await writer.generateFiles('codex', [], { ...MOCK_SELECTION, assistant: 'codex' }, '/tmp/test');
      const pluginFiles = files.filter(f => f.type === 'plugin');
      const skillFiles = pluginFiles.filter(f => f.path.includes('/skills/'));

      expect(pluginFiles.some(f => f.path.endsWith('plugins/aicgen-sdlc/.codex-plugin/plugin.json'))).toBe(true);
      expect(skillFiles).toHaveLength(6);
      expect(skillFiles.some(f => f.path.endsWith('plugins/aicgen-sdlc/skills/aicgen-plan/SKILL.md'))).toBe(true);
    });

    it('should include installed-by-default marketplace entry', async () => {
      const files = await writer.generateFiles('codex', [], { ...MOCK_SELECTION, assistant: 'codex' }, '/tmp/test');
      const marketplaceFile = files.find(f => f.path.endsWith('.agents/plugins/marketplace.json'));
      const marketplace = JSON.parse(marketplaceFile!.content);

      expect(marketplace.plugins[0].name).toBe('aicgen-sdlc');
      expect(marketplace.plugins[0].policy.installation).toBe('INSTALLED_BY_DEFAULT');
    });

    it('should list namespaced workflow commands in AGENTS.md and not emit the undocumented .codex/instructions.md', async () => {
      const files = await writer.generateFiles('codex', [], { ...MOCK_SELECTION, assistant: 'codex' }, '/tmp/test');
      const agentsMd = files.find(f => f.path.endsWith('AGENTS.md'));

      expect(files.some(f => f.path.endsWith('.codex/instructions.md'))).toBe(false);
      expect(agentsMd?.content).toContain('/aicgen-spec');
      expect(agentsMd?.content).toContain('/aicgen-plan');
      expect(agentsMd?.content).toContain('aicgen-sdlc');
    });

    it('should emit the portable plugin.json beside the Codex compatibility manifest', async () => {
      const files = await writer.generateFiles('codex', [], { ...MOCK_SELECTION, assistant: 'codex' }, '/tmp/test');
      const portable = files.find(f => f.path.endsWith('plugins/aicgen-sdlc/plugin.json'));

      expect(JSON.parse(portable!.content).name).toBe('aicgen-sdlc');
      expect(files.some(f => f.path.endsWith('plugins/aicgen-sdlc/.codex-plugin/plugin.json'))).toBe(true);
    });
  });

  describe('antigravity', () => {
    it('should include 6 workflow skills at .agents/skills/aicgen-*', async () => {
      const files = await writer.generateFiles('antigravity', [], { ...MOCK_SELECTION, assistant: 'antigravity' }, '/tmp/test');
      const workflowFiles = files.filter(f => f.type === 'workflow' && f.path.includes('/aicgen-') && !/generate|add-|refactor|audit/.test(f.path));
      expect(workflowFiles).toHaveLength(6);
      expect(workflowFiles[0].path).toContain('.agents/skills/aicgen-spec/SKILL.md');
    });
  });

  describe('profile gating', () => {
    it('should keep basic profiles instruction-only for workflow surfaces', async () => {
      const files = await writer.generateFiles(
        'claude-code',
        [],
        { ...MOCK_SELECTION, level: 'basic' },
        '/tmp/test'
      );

      expect(files.filter(f => f.type === 'workflow')).toHaveLength(0);
      expect(files.filter(f => f.type === 'agent')).toHaveLength(0);
      expect(files.filter(f => f.type === 'skill')).toHaveLength(0);
    });

    it('should generate Codex hooks only for full profiles', async () => {
      const standardFiles = await writer.generateFiles(
        'codex',
        [],
        { ...MOCK_SELECTION, assistant: 'codex', level: 'standard' },
        '/tmp/test'
      );
      const fullFiles = await writer.generateFiles(
        'codex',
        [],
        { ...MOCK_SELECTION, assistant: 'codex', level: 'full' },
        '/tmp/test'
      );

      expect(standardFiles.some(f => f.path.endsWith('.codex/hooks.json'))).toBe(false);
      expect(fullFiles.some(f => f.path.endsWith('.codex/hooks.json'))).toBe(true);
      expect(fullFiles.some(f => f.path.endsWith('.codex/hooks/aicgen_session_start.py'))).toBe(true);
    });
  });

  describe('AGENTS.md', () => {
    it('should include Workflows section in AGENTS.md', async () => {
      const files = await writer.generateFiles('claude-code', [], MOCK_SELECTION, '/tmp/test');
      const agentsMd = files.find(f => f.path.endsWith('AGENTS.md'));
      expect(agentsMd?.content).toContain('Workflows');
      expect(agentsMd?.content).toContain('/aicgen-spec');
    });
  });
});
