# Spec: multi-select-profile

## Goal
Let a project select more than one language, architecture, datasource and project type, because real repositories often mix them (for example a TypeScript web client with a Python API, or hexagonal services that also use event-driven messaging). Today every selection is a single value. The change applies across all three repositories:

- **aicgen** (CLI): models, wizards, flags, guideline loading, generation and persistence.
- **aicgen-data**: docs, templates and metadata. The `guideline-mappings.yml` schema already uses lists, so its structure should not need to change.
- **aicgen.github.io**: website copy, terminal demo and site data.

## User Stories
- As a developer of a polyglot repo, I select TypeScript and Python in `aicgen init` and receive guidelines for both.
- As an architect, I select Hexagonal and Event-Driven and receive the union of both architecture guideline sets.
- As a developer whose service uses Postgres and Redis, I select SQL and NoSQL together.
- As a maintainer of a repo that ships an API and a CLI, I select both project types.
- As a CI or script user, I pass `--language ts,python` or repeat the flag and skip the prompts.
- As an existing user, my saved single-value config and manifest keep working without edits.
- As a visitor to the website, I see that aicgen supports multiple languages and architectures.

## Acceptance Criteria
Equal peers is the chosen model for multiple languages: there is no primary language.

1. **Models** (`src/models/profile.ts`, `src/models/project.ts`)
   - `ProfileSelection` holds `languages: Language[]`, `architectures: ArchitectureType[]`, `datasources: DatasourceType[]` and `projectTypes: ProjectType[]`, each non-empty and de-duplicated.
   - Single values are still accepted as input and normalized to one-element lists (compat shim, e.g. `normalizeSelection()`).
   - `'other'`, `'unknown'` and `'none'` are exclusive: selecting them clears the other options, or validation rejects the combination.
2. **Wizard** (`src/commands/init.ts`, `src/commands/configure.ts`, `src/utils/wizard-state.ts`)
   - The language, architecture, datasource and project-type steps become multi-select checkbox prompts that require at least one choice.
   - Detected languages are pre-checked. Back navigation and resume (`wizard-state`) keep the selected arrays.
   - The AI-analysis path (`ai-analysis.service.ts`, `analysis-validator.ts`) may return several languages and architecture patterns, each with a confidence. The validator accepts arrays and also the legacy single value.
3. **CLI flags** (`src/index.ts`, `init.ts`)
   - `--language` and `--architecture` accept comma-separated values or repeated flags. An invalid value gives an error that lists the valid ones.
4. **Guideline loading** (`src/services/guideline-loader.ts`)
   - `getGuidelinesForProfile`, `getGuidelinesByCategory` and `getCategoryTree` take arrays. A guideline matches when its `languages` list intersects the selected languages, or when it has no `languages` filter. Architectures and datasources work the same way.
   - The `full` + `other` rule ("keep every architecture") is preserved for the array form.
   - Results are de-duplicated and ordered deterministically.
5. **Generation** (`assistant-file-writer.ts`, `language-profile.ts`, `guideline-localizer.ts`, `subagent-generator.ts`, `hook-generator.ts`, `config-generator.ts`, `guideline-delivery.ts`)
   - The role line lists all selections ("specialized in typescript and python, with hexagonal and event-driven architecture").
   - The commands section is rendered once per language. Source and test globs are per language, so scoped rules and `applyTo` only match that language's files.
   - Guideline localization keeps code examples for every selected language and drops the others. Language-neutral fences are unchanged.
   - Language-specific extras (Rust security checks, hooks) apply when that language is among the selected ones.
   - The architecture-reviewer agent and skill are generated when any architecture guideline is present. The `ARCHITECTURE` section lists all architectures.
   - The context budget (`context-budget.ts`) is checked on the larger multi-language output, and the warning still fires when a vendor limit is at risk.
6. **Persistence and compatibility** (`generation-manifest.ts`, `quick-add.ts`, `legacy-migration.ts`)
   - The saved profile is written in the array form. Reading an old single-value config or manifest works and is treated as one-element lists.
   - Changing the profile (adding or removing a language or architecture) removes files that are no longer produced, using the existing stale-file plan, and never touches user-edited files.
   - `quick-add` shows all selected values and filters the offered guidelines with the array logic.
7. **aicgen-data**
   - `guideline-mappings.yml` keeps its current list-valued `languages` and `architectures`. No schema change is expected. If the loader needs a new field, it is documented in the README and enforced by `scripts/validate-data`.
   - `README.md` and `index.md` document multi-select. The Antigravity templates (`templates/antigravity/rules/language.md.hbs`, `architecture.md.hbs`) render multiple values.
   - `version.json` is bumped and counts are regenerated if they change.
   - The CLI embedded data (`scripts/embed-data.ts`, `check:embedded-data`) is regenerated and passes.
8. **Website** (`aicgen.github.io`, copy and demo only)
   - `config/site-data.ts`, `Features.tsx`, `HowItWorks.tsx`, `Hero.tsx` and `OutputPreview.tsx` mention selecting multiple languages and architectures. The `Terminal.tsx` demo shows a multi-select prompt (for example "Choose Architecture › Hexagonal, Event-Driven"). The language and architecture counts match the data. There is no new interactive selector.
9. **Docs**
   - `aicgen/README.md` (selection and flag docs, the "Changing your profile is safe" section) and `CONTRIBUTING.md` are updated.
10. **Tests**
    - Unit tests cover normalization, the exclusive values, the loader filters (union, intersection, de-duplication), and the localizer with several languages.
    - E2E tests (`generation.e2e`, `profile-change.e2e`) cover a two-language, two-architecture generation and a change of profile between runs. A single-value legacy config still works.
    - `bun run build`, lint and the full jest suite pass.

## Constraints
- Compatibility: aicgen 2.0.0 configs, manifests and CLI usage must keep working (accept both forms).
- Context budget: always-on generated files stay small. Per-language command sections must not push them over a vendor limit. Guidelines stay as per-file scoped rules and skills.
- TypeScript strict mode. Follow `.claude/rules`, and keep the layered structure (commands → services → models).
- The data repo is consumed through the `data/` submodule or `AICGEN_DATA_DIR`. The CLI and data changes must be released in a compatible order, with the data version checked (`data-source-version.test.ts`).
- Follow the project workflow: `/acg-research` → `/acg-plan` → `/acg-build` → `/acg-check` → `/acg-ship`.

## Out of Scope
- An interactive config builder or any new selector UI on the website.
- Per-directory or per-package profiles (different languages for different monorepo folders).
- Adding new languages, architectures or guidelines.
- A primary/secondary language model (equal peers was chosen).
- Changing the assistant selection (already supports several assistants).
- Weighting or ordering guidelines by language priority.

## Open Questions (for /acg-research)
- Whether very large combinations (e.g. 5 languages) need a cap or a budget warning.
- How the `full` level should behave when architectures mix `other` with named ones (the spec says `other` is exclusive).
- Whether `datasource` filtering today uses `none` as "no database guidelines" and how that maps to the array form.

## Implementation Notes

Shipped as aicgen **2.1.0**. Where the build differs from the criteria above:

- **Flags:** `-l/--language` and `--architecture` are new options on `configure` (alias `init`); they did not exist before.
- **Persistence:** the profile is stored in the `AGENTS.md` profile block (singular labels for one value, plural for several), not in a config file or the manifest. 2.0.0 files are still read.
- **Wizard:** `aicgen init` is an alias of `configure`, so `configureCommand` is the live path; `initCommand` was converted too. The "use detected language?" confirm was replaced by a pre-ticked language in the multi-select.
- **Data repo:** `guideline-mappings.yml` and the Antigravity `.hbs` templates needed no change (the templates are not used by the CLI). Docs were updated and the data version moved to 2.1.0 with the release.
- **Website:** the live site is the static `index.html`; the React components and `config/site-data.ts` were updated alongside it. The "New in v1.2.0" labels were removed.
- **Not verified locally:** the compiled-binary QA matrix (`scripts/qa/matrix.py`), which was updated for the multi-select wizard and gained a multi-value run, because Bun is not installed in the build environment.

## Research Findings

### Internal findings

**The profile is not saved as structured config.** `quick-add` rebuilds it by regex-parsing `AGENTS.md` (`loadExistingConfig`, `src/commands/quick-add.ts:230`). The regexes `Language:\*\*\s*([\w-#]+)` and `Architecture:\*\*\s*([\w-]+)` capture one word, so `**Language:** typescript, python` would round-trip as `typescript`. `.aicgen/manifest.json` (`generation-manifest.ts`) stores only per-file hashes, not the profile. The "saved config compatibility" criterion therefore means the `AGENTS.md` format, not a config file.

**Selection touch points** (all single-valued today):
- Models: `ProfileSelection` (`models/profile.ts`), `WizardState` and `isComplete()` (`utils/wizard-state.ts`).
- Wizards: `init.ts` (`handleLanguageStep`, the architecture, datasource and project-type steps, `select()` prompts) and `configure.ts` (`runManualWizard`, `selectLanguage`).
- AI analysis: `analysis-validator.ts` accepts one `language` string and one `architecture.pattern`. The suggestion flow in `init.ts:149-165` and `configure.ts:144-157` uses them.
- Loader: `GuidelineLoader.getGuidelinesForProfile`, `getGuidelinesByCategory`, `getCategoryTree` (`guideline-loader.ts`), plus `assembleProfile`.
- Generation: `buildGuidelineUnits(ids, source, language)` in `guideline-delivery.ts`, `localizeGuideline(body, language)`, `quickReferenceLines` and `commandsSection` in `language-profile.ts`, and the role line and AGENTS.md sections in `assistant-file-writer.ts` (lines ~119, 208, 256, 539-573). Also `generateSubAgents` and `generateSkills(…, language)` in `subagent-generator.ts` and `generateClaudeCodeSettings(…, language)` in `hook-generator.ts`, both of which special-case Rust.
- Other: `quick-add.ts`, `config-generator.ts`, the `ai-providers` config and the tests (`init`, `configure`, `configure.run`, `quick-add`, `generation.e2e`, `profile-change.e2e`, `guideline-delivery`, `guideline-localizer`, `real-data-budget`, `skill-selection`, `subagent-generator`, `hook-generator`).

**Datasource semantics** (`guideline-loader.ts:74-115`). Only the Database guidelines (`database-schema`, `-indexing`, `-design-patterns`, `-nosql`, ...) carry a `datasources` list. A guideline is dropped when the selected datasource is not in it, and `none` drops the whole Database category. For multi-select this becomes "match if the lists intersect", with `none` exclusive. Answers the open question.

**`full` + `other` architecture** (`guideline-loader.ts:93-96`). `full` with `other` keeps every architecture-specific guideline. For arrays, apply that only when the selection is exactly `['other']`. Treat `other` as exclusive, as the spec says. Answers the open question.

**Globs are per project, not per guideline.** `buildGuidelineUnits` assigns `profile.sourceGlobs` (or `testGlobs`) of the single language to every `source` or `test` guideline. With several languages:
- Language-agnostic guidelines (code style, error handling, testing) get the union of all selected languages' globs.
- Language-specific guidelines (those with a `languages` list) get only the globs of the languages they match. A Python testing rule should not load when a `.ts` file is edited.

The delivery formats already accept several globs (`formatApplyTo`, the Claude `paths:` list), so no new format is needed.

**Localization.** `localizeGuideline` strips fenced examples from other language families via `PROJECT_FAMILY[language]`, and removes the "Examples below are TypeScript" line unless the family is `js`. With several languages it should keep every family in the selected set and fall back to the original body when nothing meaningful remains, as it does today. TypeScript and JavaScript share a family.

**Language-agnostic guideline bodies are localized, language-specific ones are not.** `mapping.languages?.length ? raw : localizeGuideline(...)`. This stays, so a Python-only guideline is only included when Python is selected.

**Data repo.** `guideline-mappings.yml` already uses `languages`, `architectures` and `datasources` as lists, so no schema change is needed. The `templates/antigravity/rules/*.hbs` files are not referenced anywhere in `src/` or `scripts/` (no Handlebars dependency), so they are not in the CLI's generation path. Drop them from scope, or confirm with the maintainers that something else reads them. The data changes are README and index docs, `version.json`, and re-embedding (`bun run embed`, `check:embedded-data`).

**CLI flags don't exist yet.** `src/index.ts` registers only `-a/--assistant`, `--analyze` and `-f/--force` for `init`. `InitOptions.architecture` (`init.ts:22`) exists but is not wired to a flag. The spec's `--language`/`--architecture` criterion is therefore new surface area, not a change to an existing flag.

**Prompt library.** `@inquirer/checkbox` and `@inquirer/prompts` are already dependencies, and `guideline-selector.ts` and `quick-add.ts` already use `checkbox`. No new dependency is required.

**Website.** The marketing site has no selector. Update `config/site-data.ts` (`stats.languages: 12` stays, since no languages are added), the `Terminal.tsx` demo line ("Choose Architecture › Modular Monolith") and the copy in `HowItWorks.tsx`, `Features.tsx` and `OutputPreview.tsx`.

**Context budget.** `ALWAYS_ON_TOKEN_BUDGET` is 1500 / 2500 / 4000 tokens for basic / standard / full. A per-language commands section adds roughly 80-150 tokens per language, so basic with 3 or more languages could exceed the budget. A warning is better than a hard cap.

### Web research summary
- **Claude Code scoped rules** use a `paths` frontmatter field with globs, and several patterns can be listed. Third-party guides disagree on whether a YAML list or a comma-separated string is safer, and some GitHub issues report problems with the list form. This is unverified against the current official docs, so the plan should include a check of how Claude Code reads the list form that aicgen already emits. See [claude-code#17204](https://github.com/anthropics/claude-code/issues/17204) and the [path-scoped rules guide](https://ao92265.github.io/claude-code-playbook/docs/path-scoped-rules/).
- **GitHub Copilot** documents `applyTo` as a comma-separated glob string, for example `applyTo: "**/*.ts,**/*.tsx"`, in [Copilot CLI custom instructions](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions). A YAML list also appears in the [code review changelog](https://github.blog/changelog/2025-09-03-copilot-code-review-path-scoped-custom-instruction-file-support). The current `formatApplyTo` output uses `", "` as separator. Check that the existing format is accepted when several globs are present.
- **Commander.js** supports variadic options (`<values...>`, since v6), custom parsers (for example splitting `a,b,c`) and repeatable collectors. A reported pitfall is that a variadic option can swallow following positional arguments, which is why a comma-separated parser with a collector is the safer design. See the [Commander.js repository](https://github.com/tj/commander.js/).
- **`@inquirer/checkbox`** has a `required` option that enforces at least one selection, and a `validate` function for custom rules such as mutually exclusive values (`other`, `none`). See the [package README](https://unpkg.com/@inquirer/checkbox@4.1.5/README.md).

### Infrastructure recommendation
None involved (confirmed by the user). The work ships through the existing npm, Homebrew and GitHub Pages pipelines. No cost analysis is needed.

### Suggested spec improvements
1. **Rewrite criterion 6 (persistence).** Replace "saved config" with: write `**Languages:** a, b` and `**Architectures:** x, y` (and the same for datasources and project types) in `AGENTS.md`, and keep reading the legacy `**Language:**` and `**Architecture:**` forms. Update the regexes to capture comma-separated lists. Decide in `/acg-plan` whether to also record the profile in `.aicgen/manifest.json` as an optional field (a safer source than regexes).
2. **Reword criterion 3 (flags).** Say that `--language` and `--architecture` are new `init` options (comma-separated plus repeated), or move them to out of scope. A small custom parser is enough.
3. **Add per-guideline glob scoping** (union for language-agnostic guidelines, matching languages only for language-specific ones) as an explicit criterion.
4. **Remove the Antigravity `.hbs` templates** from the data changes, or add a note that they are unused.
5. **Resolve the open questions:**
   - No hard cap on the number of selections. Add a warning when the always-on size exceeds the level budget.
   - `other` and `none` are exclusive, and `full` includes all architectures only for `['other']`.
   - A datasource guideline matches on intersection, and `none` drops the Database category.
6. **Add the AI-analysis change** as its own criterion: the prompt and `analysis-validator.ts` return `languages[]` and `architectures[]` (each with a confidence), and still accept the legacy single fields.
7. **Add a verification task for assistant glob formats** (Claude `paths:` list and Copilot `applyTo` with several patterns), given the conflicting reports above.
8. **Tests:** add a regression test that `AGENTS.md` written for several languages round-trips through `loadExistingConfig`, and one for the budget warning.
