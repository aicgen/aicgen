#!/usr/bin/env node
import { Command } from 'commander';
import chalk from 'chalk';
import { configureCommand } from './commands/configure';
import { statsCommand } from './commands/stats';
import { updateCommand } from './commands/update';
import { addGuidelineCommand } from './commands/add-guideline';
import { removeGuidelineCommand } from './commands/remove-guideline';
import { quickAddCommand } from './commands/quick-add';
import { clearCommand } from './commands/clear';
import { credentialsCommand } from './commands/credentials';
import { showBanner } from './utils/banner';
import { CONFIG } from './config';
import { listAssistantDefinitions } from './services/assistant-registry.js';
import { collectOption } from './utils/cli-options';

const program = new Command();

// Show banner before help or when no command given
if (process.argv.length === 2 || process.argv.includes('-h') || process.argv.includes('--help')) {
  showBanner();
}

program
  .name(CONFIG.APP_NAME)
  .description('Generate tailored coding guidelines for AI assistants')
  .version(CONFIG.APP_VERSION);

program
  .command('configure')
  .alias('init')
  .description('Configure AI assistant settings (auto-detects structure)')
  .option('-a, --assistant <name>', `AI assistant (${listAssistantDefinitions().map(assistant => assistant.id).join('|')})`)
  .option('-l, --language <list>', 'Languages, comma-separated or repeated (e.g. typescript,python)', collectOption, [])
  .option('--architecture <list>', 'Architecture patterns, comma-separated or repeated (e.g. hexagonal,event-driven)', collectOption, [])
  .option('--analyze', 'Run deep AI analysis')
  .option('-f, --force', 'Overwrite existing configuration')
  .action(configureCommand);

program
  .command('stats')
  .description('Show statistics about available guidelines')
  .action(statsCommand);

program
  .command('update')
  .description('Update guidelines from GitHub')
  .option('-f, --force', 'Force update even if already up to date')
  .action(updateCommand);

program
  .command('add-guideline')
  .description('Add a custom guideline interactively')
  .action(addGuidelineCommand);

program
  .command('remove-guideline')
  .description('Remove custom guidelines')
  .action(removeGuidelineCommand);

program
  .command('quick-add')
  .description('Quickly add guidelines to existing configuration')
  .action(quickAddCommand);

program
  .command('clear')
  .description('Remove all AI configurations from the project')
  .option('-f, --force', 'Skip confirmation prompt')
  .action(clearCommand);

program
  .command('credentials <action>')
  .description('Manage stored API credentials (list|flush)')
  .action((action) => {
    if (action !== 'list' && action !== 'flush') {
      console.error(chalk.red(`Invalid action: ${action}`));
      console.log(chalk.gray('Valid actions: list, flush'));
      process.exit(1);
    }
    credentialsCommand({ action });
  });

if (process.argv.length === 2) {
  program.outputHelp();
  process.exit(0);
}

async function main(): Promise<void> {
  await program.parseAsync(process.argv);
}

main()
  .then(() => {
    process.exit(process.exitCode ?? 0);
  })
  .catch((error) => {
    console.error(chalk.red((error as Error).message));
    process.exit(1);
  });
