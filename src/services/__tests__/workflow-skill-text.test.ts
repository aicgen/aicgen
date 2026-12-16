import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { CodexPluginGenerator } from '../codex-plugin-generator.js';
import { WorkflowInjector } from '../workflow-injector.js';

const SDLC_CONTENT = `# SDLC Workflows

## /spec [name]
Capture the full specification for a feature or task.

Save to \`docs/specs/{name}.md\` and prompt the user to run \`/research\`.

---

## /research
Analyze the active spec.

If no spec exists, tell the user to run \`/spec\` first, then continue with /plan.
`;

const injector = WorkflowInjector.fromContent(SDLC_CONTENT);

function claudeSkill(name: string): string {
  const file = injector
    .generateWorkflowFiles('claude-code')
    .find(generated => generated.path === `.claude/skills/${name}/SKILL.md`);
  if (!file) throw new Error(`missing skill ${name}`);
  return file.content;
}

describe('workflow skill text', () => {
  it('headlines each skill with its namespaced command', () => {
    expect(claudeSkill('acg-research')).toContain('\n# /acg-research\n');
  });

  it('describes each skill with its namespaced command', () => {
    expect(claudeSkill('acg-research')).toContain('Runs the aicgen /acg-research SDLC step.');
  });

  it('points to the namespaced next and previous commands in the body', () => {
    const body = claudeSkill('acg-spec');

    expect(body).toContain('prompt the user to run `/acg-research`');
  });

  it('namespaces a bare command at the end of a sentence', () => {
    expect(claudeSkill('acg-research')).toContain('continue with /acg-plan.');
  });

  it('keeps docs paths unchanged', () => {
    expect(claudeSkill('acg-spec')).toContain('`docs/specs/{name}.md`');
  });

  it('leaves no bare lifecycle command in any generated skill', () => {
    const bare = /(?<![\w/.-])\/(spec|research|plan|build|check|ship)(?![\w/-])/;

    const offending = injector
      .generateWorkflowFiles('claude-code')
      .filter(file => bare.test(file.content))
      .map(file => file.path);

    expect(offending).toEqual([]);
  });

  it('namespaces the Codex plugin skills the same way', async () => {
    const generator = new CodexPluginGenerator(injector.getCommands(), '2.1.1', 'full');

    const projectPath = await mkdtemp(join(tmpdir(), 'aicgen-workflow-text-'));
    const files = await generator.generateFiles(projectPath).finally(() => rm(projectPath, { recursive: true, force: true }));
    const skill = files.find(file => file.path.endsWith('/skills/acg-research/SKILL.md'));

    expect(skill?.content).toContain('# /acg-research');
    expect(skill?.content).toContain('Runs the aicgen /acg-research SDLC step.');
    expect(skill?.content).toContain('run `/acg-spec` first');
  });

  it('leaves no bare lifecycle command in the skills generated from the shipped workflows', async () => {
    const shipped = await WorkflowInjector.create();
    const bare = /(?<![\w/.-])\/(spec|research|plan|build|check|ship)(?![\w/-])/;

    const offending = shipped
      .generateWorkflowFiles('claude-code')
      .filter(file => bare.test(file.content))
      .map(file => file.path);

    expect(shipped.getCommands()).toHaveLength(6);
    expect(offending).toEqual([]);
  });
});
