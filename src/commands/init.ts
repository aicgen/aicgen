import { select, confirm } from '@inquirer/prompts';
import ora from 'ora';
import chalk from 'chalk';
import { ConfigGenerator } from '../services/config-generator';
import { ProfileSelection, InstructionLevel, ArchitectureType, DatasourceType, normalizeInstructionLevel } from '../models/profile';
import { AIAssistant, Language, ProjectType } from '../models/project';
import { GuidelineLoader } from '../services/guideline-loader';
import { showBanner, showInstructions } from '../utils/banner';
import { WizardStateManager, BACK_VALUE, addBackOption } from '../utils/wizard-state';
import { createSummaryBox, createMetricsBox } from '../utils/formatting';
import { selectGuidelines } from './guideline-selector';
import { CONFIG, GITHUB_RELEASES_URL } from '../config';
import { ensureDataInitialized } from '../services/first-run-init';
import { input } from '@inquirer/prompts';
import { getAssistantConfigPaths, getAssistantDefinition, listAssistantDefinitions } from '../services/assistant-registry.js';
import { AIProviderId, getAIProviderDisplayName } from '../models/ai-provider.js';


interface InitOptions {
  assistant?: string;
  level?: string;
  architecture?: string;
  force?: boolean;
  dryRun?: boolean;
  analyze?: boolean;
}

import { LANGUAGES, PROJECT_TYPES, ARCHITECTURES, DATASOURCES } from '../constants';

export async function initCommand(options: InitOptions) {
  showBanner();
  showInstructions();

  // First-run initialization
  await ensureDataInitialized();

  // Check for guideline updates (non-blocking)
  checkForUpdatesInBackground();

  const generator = await ConfigGenerator.create();
  const projectPath = process.cwd();
  const wizard = new WizardStateManager();

  const spinner = ora('Detecting project...').start();

  try {
    // Detect project
    const detected = await generator.detectProject(projectPath);
    spinner.succeed('Project detected');

    wizard.updateState({
      detectedLanguage: detected.language !== 'unknown' ? detected.language : undefined,
      detectedProjectName: detected.name,
      hasExistingConfig: detected.hasExistingConfig
    });

    // Show detection results in box
    console.log('\n' + createSummaryBox('📁 Project Detection', [
      { label: 'Name', value: detected.name },
      { label: 'Language', value: detected.language !== 'unknown' ? detected.language : 'Not detected' }
    ]));

    // AI Analysis Flow
    if (options.analyze || await confirm({ message: 'Run AI Project Analysis to suggest optimal config?', default: true })) {
        const { ProjectAnalyzer } = await import('../services/project-analyzer.js');
        const { AIAnalysisService } = await import('../services/ai-analysis/ai-analysis.service.js');
        const { CredentialService } = await import('../services/credential-service.js');
        const { TimeoutError, InvalidCredentialsError, ValidationErrors } = await import('../services/shared/errors/index.js');

        const analyzer = new ProjectAnalyzer(projectPath);
        const aiService = new AIAnalysisService({
            timeoutMs: 30000,
            maxRetries: 3,
            initialRetryDelayMs: 1000
        });
        const credService = new CredentialService();

        spinner.start('Performing deep analysis...');
        const context = await analyzer.analyze();
        spinner.text = 'Consulting AI Architect...';

        // Check for API Keys
        spinner.stop();

        // Check environment variables first
        let apiKey: string | null = null;
        let provider: AIProviderId = 'anthropic';

        if (process.env.ANTHROPIC_API_KEY) {
            provider = 'anthropic';
            apiKey = process.env.ANTHROPIC_API_KEY;
        } else if (process.env.GEMINI_API_KEY) {
            provider = 'google';
            apiKey = process.env.GEMINI_API_KEY;
        } else if (process.env.OPENAI_API_KEY) {
            provider = 'openai';
            apiKey = process.env.OPENAI_API_KEY;
        }

        if (!apiKey) {
            console.log(chalk.yellow('\n⚠️  No AI API Keys found in environment.'));

            // Select provider
            const providerChoice = await select({
                message: 'Select AI Provider:',
                choices: (['anthropic', 'google', 'openai'] as AIProviderId[]).map(value => ({
                    value,
                    name: getAIProviderDisplayName(value)
                }))
            });
            provider = providerChoice as AIProviderId;

            // Check for stored key
            const storedKey = await credService.getStoredKey(provider);

            if (storedKey) {
                const useStored = await confirm({
                    message: `Use stored ${provider} API key (${storedKey.substring(0, 4)}...${storedKey.substring(storedKey.length - 4)})?`,
                    default: true
                });

                if (useStored) {
                    apiKey = storedKey;
                }
            }

            // If still no key, ask for manual entry
            if (!apiKey) {
                const key = await input({ message: 'Enter API Key:' });
                apiKey = key;

                // Save the key
                try {
                    await credService.saveKey(provider, apiKey);
                    console.log(chalk.gray('✓ API key saved for future use'));
                } catch {
                    console.log(chalk.yellow('⚠ Failed to save API key'));
                }
            }
        }

        spinner.start('Consulting AI Architect...');

        try {
            const suggestions = await aiService.analyzeProject(context, provider, apiKey!);
            spinner.succeed('Analysis complete');

            console.log('\n' + createSummaryBox('🤖 AI Suggestions', [
                { label: 'Language', value: suggestions.language },
                { label: 'Architecture', value: `${suggestions.architecture.pattern} (${Math.round(suggestions.architecture.confidence * 100)}%)` },
                { label: 'Project Type', value: suggestions.projectType },
                { label: 'Datasource', value: suggestions.datasource },
                { label: 'Instruction Level', value: suggestions.level },
                { label: 'Testing Maturity', value: suggestions.testingMaturity },
                { label: 'Reasoning', value: suggestions.reasoning }
            ]));

            const useSuggestions = await confirm({ message: 'Apply AI suggestions?', default: true });
            if (useSuggestions) {
                wizard.updateState({
                    language: suggestions.language,
                    projectType: suggestions.projectType,
                    architecture: suggestions.architecture.pattern,
                    datasource: suggestions.datasource,
                    level: suggestions.level
                    // Don't set assistant here - let wizard ask for target coding assistant
                });
            }
        } catch (e) {
            spinner.fail('AI Analysis failed');
            if (e instanceof InvalidCredentialsError) {
                console.error(chalk.red('Invalid API key. Please check your credentials.'));
            } else if (e instanceof TimeoutError) {
                console.error(chalk.red('Analysis timed out. Please try again.'));
            } else if (e instanceof ValidationErrors) {
                console.error(chalk.red('AI returned invalid response:'));
                e.errors.forEach(err => console.error(chalk.gray(`  - ${err}`)));
            } else {
                console.error(chalk.red((e as Error).message));
            }

            // Offer to continue with manual wizard or exit
            const continueManually = await confirm({
                message: 'Would you like to continue with manual configuration?',
                default: true
            });

            if (!continueManually) {
                console.log(chalk.gray('Setup cancelled.'));
                process.exit(0);
            }
            console.log(chalk.yellow('\n📝 Manual Configuration\n'));
        }
    }



    // Wizard loop with back navigation (existing config check moved to after assistant selection)
    while (!wizard.isComplete()) {
      const state = wizard.getState();

      switch (state.currentStep) {
        case 'language':
          await handleLanguageStep(wizard, detected.language);
          break;

        case 'projectType':
          if (await handleProjectTypeStep(wizard) === BACK_VALUE) {
            wizard.goBack();
            continue;
          }
          break;

        case 'assistant':
          if (await handleAssistantStep(wizard, options) === BACK_VALUE) {
            wizard.goBack();
            continue;
          }
          break;

        case 'setupType':
          if (await handleSetupTypeStep(wizard) === BACK_VALUE) {
            wizard.goBack();
            continue;
          }
          break;

        case 'architecture':
          if (await handleArchitectureStep(wizard, options) === BACK_VALUE) {
            wizard.goBack();
            continue;
          }
          break;

        case 'datasource':
          if (await handleDatasourceStep(wizard) === BACK_VALUE) {
            wizard.goBack();
            continue;
          }
          break;

        case 'level':
          if (await handleLevelStep(wizard, options) === BACK_VALUE) {
            wizard.goBack();
            continue;
          }
          break;

        case 'guidelines':
          if (state.setupType === 'custom') {
            if (await handleGuidelinesStep(wizard) === BACK_VALUE) {
              wizard.goBack();
              continue;
            }
          } else {
            wizard.goToNextStep();
          }
          break;

        case 'summary': {
          const shouldGenerate = await handleSummaryStep(wizard);
          if (shouldGenerate === BACK_VALUE) {
            wizard.goBack();
            continue;
          } else if (!shouldGenerate) {
            console.log(chalk.gray('\nCancelled.'));
            return;
          }
          break;
        }
      }

      if (state.currentStep !== 'summary') {
        wizard.goToNextStep();
      } else {
        break;
      }
    }

    // Generate configuration
    const state = wizard.getState();
    const selection: ProfileSelection = {
      assistant: state.assistant!,
      languages: [state.language!],
      level: state.level!,
      architectures: [state.architecture!],
      projectTypes: [state.projectType!],
      projectName: detected.name,
      datasources: [state.datasource!]
    };

    // Check if config for THIS assistant already exists
    if (!options.force) {
      const { exists } = await import('../utils/file.js');

      const definition = getAssistantDefinition(selection.assistant);
      const configPaths = getAssistantConfigPaths(selection.assistant, projectPath);
      const assistantName = definition.displayName;

      const hasExistingConfig = (await Promise.all(configPaths.map(path => exists(path)))).some(Boolean);

      if (hasExistingConfig) {
        console.log(chalk.yellow(`\n⚠️  Existing ${assistantName} configuration detected`));

        const action = await select({
          message: 'How would you like to proceed?',
          choices: [
            { value: 'overwrite', name: `Overwrite ${assistantName} config`, description: 'Replace existing config for this assistant only' },
            { value: 'clear', name: 'Clear ALL AI configs first', description: 'Remove all AI configs, then generate new' },
            { value: 'cancel', name: 'Cancel', description: 'Exit without making changes' }
          ]
        });

        if (action === 'cancel') {
          console.log(chalk.gray('\nCancelled.'));
          return;
        }

        if (action === 'clear') {
          const { clearCommand } = await import('./clear.js');
          await clearCommand({ force: true });
          console.log(''); // Add spacing
        }
        // If 'overwrite', just continue - generation will overwrite files
      }
    }

    spinner.start('Generating configuration...');

    const result = await generator.generate({
      projectPath,
      selection,
      customGuidelineIds: state.selectedGuidelineIds,
      dryRun: options.dryRun
    });

    if (!result.success) {
      spinner.fail('Generation failed');
      console.error(chalk.red('\n❌ Errors:'));
      result.errors.forEach(err => console.error(chalk.red(`   - ${err}`)));
      process.exit(1);
    }

    spinner.succeed(options.dryRun ? 'Dry run complete' : 'Configuration generated');

    // Show results
    if (options.dryRun) {
      console.log(chalk.yellow('\n📋 Files that would be generated:'));
    } else {
      console.log(chalk.green('\n✅ Generated files:'));
    }

    if (result.conflicts.length > 0) {
      const verb = options.dryRun ? 'would be refreshed' : 'were refreshed';
      console.log(chalk.yellow(`\n⚠️  ${result.conflicts.length} existing file(s) ${verb}.`));
    }

    result.filesGenerated.forEach(file => {
      const relativePath = file.replace(projectPath, '').replace(/^[/\\]/, '');
      console.log(chalk.gray(`   ${relativePath}`));
    });

    if (result.migrated && result.migrated.length > 0) {
      const verb = options.dryRun ? 'would be replaced' : 'replaced';
      console.log(chalk.yellow(`\n♻️  ${result.migrated.length} aicgen 1.x file(s) ${verb} by the 2.0 layout:`));
      result.migrated.forEach(file => console.log(chalk.gray(`   ${file.replace(projectPath, '').replace(/^[/\\]/, '')}`)));
    }

    if (result.budget) {
      console.log(chalk.cyan('\n🧠 Context budget:'));
      console.log(chalk.gray(`   Always-on instructions: ~${result.budget.alwaysOnTokens} tokens`));
      console.log(chalk.gray(`   ${result.budget.onDemandFiles} guideline file(s) load only when relevant (path-scoped rules and skills)`));
      result.budget.warnings.forEach(warning => console.log(chalk.yellow(`   ⚠ ${warning}`)));
    }

    if (!options.dryRun) {
      console.log(chalk.cyan('\n🚀 Next steps:'));
      printNextSteps(state.assistant!);
    }

  } catch (error) {
    spinner.fail('Error');
    console.error(chalk.red(`\n❌ ${(error as Error).message}`));
    process.exit(1);
  }
}

async function handleLanguageStep(wizard: WizardStateManager, detectedLanguage?: Language): Promise<void> {
  let language: Language;

  if (wizard.getState().language) return;

  if (detectedLanguage && detectedLanguage !== 'unknown') {
    const useDetected = await confirm({
      message: `Use detected language: ${chalk.cyan(detectedLanguage)}?`,
      default: true
    });

    if (useDetected) {
      language = detectedLanguage;
    } else {
      language = await select({
        message: 'Select language:',
        choices: LANGUAGES.map(l => ({ value: l.value, name: l.name }))
      }) as Language;
    }
  } else {
    language = await select({
      message: 'Select language:',
      choices: LANGUAGES.map(l => ({ value: l.value, name: l.name }))
    }) as Language;
  }

  wizard.updateState({ language });
}

async function handleProjectTypeStep(wizard: WizardStateManager): Promise<string> {
  const state = wizard.getState();
  if (state.projectType) return state.projectType;

  const choices = addBackOption(
    PROJECT_TYPES.map(pt => ({
      value: pt.value,
      name: pt.name,
      description: pt.description
    })),
    wizard.canGoBack()
  );

  const projectType = await select({
    message: 'What type of project is this?',
    choices
  }) as ProjectType | typeof BACK_VALUE;

  if (projectType !== BACK_VALUE) {
    wizard.updateState({ projectType: projectType as ProjectType });
  }

  return projectType;
}

async function handleAssistantStep(wizard: WizardStateManager, options: InitOptions): Promise<string> {
  const state = wizard.getState();
  if (state.assistant) return state.assistant;

  if (options.assistant) {
    try {
      getAssistantDefinition(options.assistant as AIAssistant);
    } catch {
      throw new Error(`Unsupported assistant "${options.assistant}". Gemini CLI generation was removed; use "antigravity" for Google agentic coding profiles.`);
    }
    wizard.updateState({ assistant: options.assistant as AIAssistant });
    return options.assistant;
  }

  const choices = addBackOption(
    listAssistantDefinitions().map(assistant => ({
      value: assistant.id,
      name: assistant.displayName,
      description: assistant.description
    })),
    wizard.canGoBack()
  );

  const assistant = await select({
    message: 'Which AI assistant?',
    choices
  }) as AIAssistant | typeof BACK_VALUE;

  if (assistant !== BACK_VALUE) {
    wizard.updateState({ assistant: assistant as AIAssistant });
  }

  return assistant;
}

async function handleSetupTypeStep(wizard: WizardStateManager): Promise<string> {
  const choices = addBackOption(
    [
      { value: 'quick', name: 'Quick Setup', description: 'Recommended settings for common use cases' },
      { value: 'custom', name: 'Custom', description: 'Select individual guidelines' }
    ],
    wizard.canGoBack()
  );

  const setupType = await select({
    message: 'Setup type?',
    choices
  }) as 'quick' | 'custom' | typeof BACK_VALUE;

  if (setupType !== BACK_VALUE) {
    wizard.updateState({ setupType: setupType as 'quick' | 'custom' });
  }

  return setupType;
}

async function handleArchitectureStep(wizard: WizardStateManager, options: InitOptions): Promise<string> {
  const state = wizard.getState();
  if (state.architecture) return state.architecture;

  if (options.architecture) {
    wizard.updateState({ architecture: options.architecture as ArchitectureType });
    return options.architecture;
  }

  const choices = addBackOption(
    ARCHITECTURES.map(a => ({
      value: a.value,
      name: a.name,
      description: a.description
    })),
    wizard.canGoBack()
  );

  const architecture = await select({
    message: 'Architecture pattern?',
    choices,
    default: 'modular-monolith'
  }) as ArchitectureType | typeof BACK_VALUE;

  if (architecture !== BACK_VALUE) {
    wizard.updateState({ architecture: architecture as ArchitectureType });
  }

  return architecture;
}

async function handleDatasourceStep(wizard: WizardStateManager): Promise<string> {
  const state = wizard.getState();
  if (state.datasource) return state.datasource;

  const choices = addBackOption(
    DATASOURCES.map(d => ({
      value: d.value,
      name: d.name,
      description: d.description
    })),
    wizard.canGoBack()
  );

  const datasource = await select({
    message: 'Data storage?',
    choices,
    default: 'sql'
  }) as DatasourceType | typeof BACK_VALUE;

  if (datasource !== BACK_VALUE) {
    wizard.updateState({ datasource: datasource as DatasourceType });
  }

  return datasource;
}

async function handleLevelStep(wizard: WizardStateManager, options: InitOptions): Promise<string> {
  const state = wizard.getState();

  if (options.level) {
    const level = normalizeInstructionLevel(options.level);
    wizard.updateState({ level });
    return level;
  }

  const levelsWithMetrics = await getLevelsWithMetrics(
    [state.language!],
    [state.architecture!],
    state.datasource ? [state.datasource] : undefined
  );

  const choices = addBackOption(
    levelsWithMetrics.map(l => ({
      value: l.value,
      name: l.name,
      description: l.description
    })),
    wizard.canGoBack()
  );

  const level = await select({
    message: 'Instruction detail level?',
    choices,
    default: 'standard'
  }) as InstructionLevel | typeof BACK_VALUE;

  if (level !== BACK_VALUE) {
    wizard.updateState({ level: level as InstructionLevel });
  }

  return level;
}

async function handleGuidelinesStep(wizard: WizardStateManager): Promise<string> {
  const state = wizard.getState();

  const selectedIds = await selectGuidelines(
    [state.language!],
    state.level!,
    [state.architecture!],
    wizard.canGoBack(),
    state.datasource ? [state.datasource] : undefined
  );

  if (selectedIds === BACK_VALUE) {
    return BACK_VALUE;
  }

  wizard.updateState({ selectedGuidelineIds: selectedIds as string[] });
  return 'OK';
}

async function handleSummaryStep(wizard: WizardStateManager): Promise<boolean | string> {
  const state = wizard.getState();
  const loader = await GuidelineLoader.create();

  const guidelineIds = state.selectedGuidelineIds || loader.getGuidelinesForProfile(
    [state.language!],
    state.level!,
    [state.architecture!],
    state.datasource ? [state.datasource] : undefined
  );

  const metrics = loader.getMetrics(guidelineIds, state.level!);

  console.log('\n' + createSummaryBox('📋 Configuration Summary', [
    { label: 'Assistant', value: state.assistant! },
    { label: 'Language', value: state.language! },
    { label: 'Project Type', value: state.projectType! },
    { label: 'Architecture', value: state.architecture! },
    { label: 'Data Storage', value: state.datasource! },
    { label: 'Level', value: state.level! },
    { label: 'Setup Type', value: state.setupType || 'standard' }
  ]));

  console.log('\n' + createMetricsBox([
    { label: 'guidelines', value: metrics.guidelineCount },
    { label: 'hooks', value: metrics.hooksCount },
    { label: 'sub-agents', value: metrics.subAgentsCount },
    { label: 'estimated size', value: metrics.estimatedSize }
  ]));

  // Show selected guidelines if in custom mode
  if (state.setupType === 'custom' && state.selectedGuidelineIds && state.selectedGuidelineIds.length > 0) {
    console.log(chalk.cyan('\n📚 Selected Guidelines:'));
    const guidelineNames = state.selectedGuidelineIds.map(id => {
      const mapping = loader.getMapping(id);
      return mapping ? `   • ${mapping.category || 'General'}: ${id}` : `   • ${id}`;
    });
    console.log(guidelineNames.slice(0, 10).join('\n'));
    if (guidelineNames.length > 10) {
      console.log(chalk.gray(`   ... and ${guidelineNames.length - 10} more`));
    }
  }

  console.log('');

  const shouldGenerate = await select({
    message: 'Proceed with generation?',
    choices: [
      { value: 'yes', name: 'Yes, generate configuration', description: 'Create config files' },
      ...(wizard.canGoBack() ? [{ value: BACK_VALUE, name: '← Back', description: 'Modify settings' }] : []),
      { value: 'no', name: 'Cancel', description: 'Exit without generating' }
    ]
  });

  if (shouldGenerate === 'yes') {
    return true;
  } else if (shouldGenerate === BACK_VALUE) {
    return BACK_VALUE;
  } else {
    return false;
  }
}

async function getLevelsWithMetrics(languages: readonly Language[], architectures: readonly ArchitectureType[], datasources?: readonly DatasourceType[]): Promise<{ value: InstructionLevel; name: string; description: string }[]> {
  const loader = await GuidelineLoader.create();
  const levels: InstructionLevel[] = ['basic', 'standard', 'full'];

  return levels.map(level => {
    const guidelineIds = loader.getGuidelinesForProfile(languages, level, architectures, datasources);
    const metrics = loader.getMetrics(guidelineIds, level);

    const descriptions: Record<InstructionLevel, string> = {
      basic: 'Essential guidelines for quick projects',
      standard: 'Production-ready practices',
      full: 'Complete coverage with advanced agentic surfaces'
    };

    return {
      value: level,
      name: `${level.charAt(0).toUpperCase() + level.slice(1)}`,
      description: `${descriptions[level]} (${metrics.guidelineCount} guidelines, ${metrics.hooksCount} hooks, ${metrics.subAgentsCount} agents, ${metrics.estimatedSize})`
    };
  });
}

function printNextSteps(assistant: AIAssistant) {
  const definition = getAssistantDefinition(assistant);
  definition.nextSteps.forEach((step, index) => {
    console.log(chalk.gray(`   ${index + 1}. ${step}`));
  });
  console.log(chalk.gray('   \n   Also check AGENTS.md for universal instructions'));
}

async function checkForUpdatesInBackground() {
  try {
    const loader = await GuidelineLoader.create();
    const currentVersion = loader.getVersion();

    if (currentVersion === 'embedded' || currentVersion === 'unknown') {
      return;
    }

    const response = await fetch(GITHUB_RELEASES_URL, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'User-Agent': CONFIG.USER_AGENT
      }
    });

    if (!response.ok) return;

    const data = await response.json() as { tag_name: string };
    const latestVersion = data.tag_name.replace(/^v/, '');

    const currentParts = currentVersion.split('.').map(Number);
    const latestParts = latestVersion.split('.').map(Number);

    let needsUpdate = false;
    for (let i = 0; i < Math.max(currentParts.length, latestParts.length); i++) {
      const curr = currentParts[i] || 0;
      const lat = latestParts[i] || 0;

      if (lat > curr) {
        needsUpdate = true;
        break;
      }
      if (lat < curr) break;
    }

    if (needsUpdate) {
      console.log(chalk.yellow(`\n   📦 New guidelines available: v${latestVersion}`));
      console.log(chalk.gray(`   Run ${chalk.white('aicgen update')} to download\n`));
    }
  } catch {
    // Silently fail if can't check for updates
  }
}
