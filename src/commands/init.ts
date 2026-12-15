import { select, confirm } from '@inquirer/prompts';
import ora from 'ora';
import chalk from 'chalk';
import { ConfigGenerator } from '../services/config-generator';
import { ProfileSelection, InstructionLevel, ArchitectureType, DatasourceType, normalizeInstructionLevel } from '../models/profile';
import { normalizeSelection, parseList } from '../services/profile-selection';
import { promptArchitectures, promptDatasources, promptLanguages, promptProjectTypes } from './profile-prompts';
import { AIAssistant, Language } from '../models/project';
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
  /** `--language` values; each entry may itself be comma-separated. */
  language?: string[];
  /** `--architecture` values; each entry may itself be comma-separated. */
  architecture?: string[];
  force?: boolean;
  dryRun?: boolean;
  analyze?: boolean;
}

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
                { label: 'Languages', value: suggestions.languages.join(', ') },
                { label: 'Architectures', value: suggestions.architectures.map(architecture => `${architecture.pattern} (${Math.round(architecture.confidence * 100)}%)`).join(', ') },
                { label: 'Project Types', value: suggestions.projectTypes.join(', ') },
                { label: 'Datasources', value: suggestions.datasources.join(', ') },
                { label: 'Instruction Level', value: suggestions.level },
                { label: 'Testing Maturity', value: suggestions.testingMaturity },
                { label: 'Reasoning', value: suggestions.reasoning }
            ]));

            const useSuggestions = await confirm({ message: 'Apply AI suggestions?', default: true });
            if (useSuggestions) {
                wizard.updateState({
                    languages: suggestions.languages,
                    projectTypes: suggestions.projectTypes,
                    architectures: suggestions.architectures.map(architecture => architecture.pattern),
                    datasources: suggestions.datasources,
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
          await handleLanguageStep(wizard, options, detected.language);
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
    const selection: ProfileSelection = normalizeSelection({
      assistant: state.assistant!,
      languages: state.languages,
      level: state.level!,
      architectures: state.architectures,
      projectTypes: state.projectTypes,
      projectName: detected.name,
      datasources: state.datasources
    });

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

async function handleLanguageStep(wizard: WizardStateManager, options: InitOptions, detectedLanguage?: Language): Promise<void> {
  if (wizard.getState().languages?.length) return;

  if (options.language?.length) {
    wizard.updateState({ languages: parseList('languages', options.language) });
    return;
  }

  const detected = detectedLanguage && detectedLanguage !== 'unknown' ? [detectedLanguage] : [];
  const languages = await promptLanguages(detected) as Language[];
  wizard.updateState({ languages });
}

async function handleProjectTypeStep(wizard: WizardStateManager): Promise<string> {
  const state = wizard.getState();
  if (state.projectTypes?.length) return state.projectTypes.join(',');

  const projectTypes = await promptProjectTypes(wizard.canGoBack());
  if (projectTypes === BACK_VALUE) return BACK_VALUE;

  wizard.updateState({ projectTypes });
  return projectTypes.join(',');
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
  if (state.architectures?.length) return state.architectures.join(',');

  if (options.architecture?.length) {
    const architectures = parseList('architectures', options.architecture);
    wizard.updateState({ architectures });
    return architectures.join(',');
  }

  const architectures = await promptArchitectures(wizard.canGoBack());
  if (architectures === BACK_VALUE) return BACK_VALUE;

  wizard.updateState({ architectures });
  return architectures.join(',');
}

async function handleDatasourceStep(wizard: WizardStateManager): Promise<string> {
  const state = wizard.getState();
  if (state.datasources?.length) return state.datasources.join(',');

  const datasources = await promptDatasources(wizard.canGoBack());
  if (datasources === BACK_VALUE) return BACK_VALUE;

  wizard.updateState({ datasources });
  return datasources.join(',');
}

async function handleLevelStep(wizard: WizardStateManager, options: InitOptions): Promise<string> {
  const state = wizard.getState();

  if (options.level) {
    const level = normalizeInstructionLevel(options.level);
    wizard.updateState({ level });
    return level;
  }

  const levelsWithMetrics = await getLevelsWithMetrics(
    state.languages!,
    state.architectures!,
    state.datasources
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
    state.languages!,
    state.level!,
    state.architectures!,
    wizard.canGoBack(),
    state.datasources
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
    state.languages!,
    state.level!,
    state.architectures!,
    state.datasources
  );

  const metrics = loader.getMetrics(guidelineIds, state.level!);

  console.log('\n' + createSummaryBox('📋 Configuration Summary', [
    { label: 'Assistant', value: state.assistant! },
    { label: 'Languages', value: state.languages!.join(', ') },
    { label: 'Project Types', value: state.projectTypes!.join(', ') },
    { label: 'Architectures', value: state.architectures!.join(', ') },
    { label: 'Data Storage', value: state.datasources!.join(', ') },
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
