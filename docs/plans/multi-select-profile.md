# Plan: multi-select-profile

Spec: [docs/specs/multi-select-profile.md](../specs/multi-select-profile.md) (with `## Research Findings`).

## Approach

Replace the four single-valued profile fields with arrays (`languages`, `architectures`, `datasources`, `projectTypes`) and thread them through the CLI from the inside out: model and helpers first, then the loader, then delivery and generation, then persistence, and last the wizards and flags. Languages are equal peers (no primary). Old single values stay accepted everywhere through one normalization function, and `AGENTS.md` is both the human-readable and the persisted profile, so it gets a list format and a tolerant parser.

Working inside-out keeps every phase testable without prompts: each phase can be verified with unit tests or with a programmatic `ProfileSelection`, and the interactive layer is only touched when the rest is proven.

## Key decisions

| # | Decision | Reason |
|---|----------|--------|
| D1 | New fields are `languages`, `architectures`, `datasources`, `projectTypes` (arrays, non-empty). Singular fields are removed from `ProfileSelection`; a `normalizeSelection()` accepts the legacy shape. | One source of truth; the compiler finds every call site. |
| D2 | `other` (architecture, project type), `unknown` (language) and `none` (datasource) are exclusive: normalization drops the others when one is present. The wizard prevents the mix with `validate`. | Matches the research answers. |
| D3 | The profile is persisted in `AGENTS.md` as `**Languages:** typescript, python` (and `Architectures`, `Datasources`, `Types`). The parser also reads the legacy singular lines. The manifest is **not** extended. | Keeps `manifest.json` at version 1; the profile is already read from `AGENTS.md` today. |
| D4 | Glob scoping is per guideline: language-specific guidelines get only their languages' globs; language-agnostic `source` and `test` guidelines get the union (deduplicated). | Stops a Python rule loading on `.ts` files. |
| D5 | Localization keeps every family in the selected set. | `typescript` and `javascript` share the `js` family. |
| D6 | No hard cap on selections. A warning appears when the always-on size passes the level's token budget. | Research recommendation. |
| D7 | `init` gains `--language` and `--architecture` (comma-separated or repeated, parsed by one custom Commander parser). | Spec criterion 3, reworded after research. |
| D8 | The `.hbs` templates in `aicgen-data/templates/antigravity/rules/` are left untouched (unused by the CLI). | Research finding. |
| D9 | Work on a new branch from the current release branch (suggest `feat/multi-select-profile`); target version 2.1.0. Data repo and website get matching branches. | Current branch `release/2.0.0-tap-decouple` is a release branch. |

## Phases

Each phase ends with a checkpoint. The standing gate for every CLI phase is:

```bash
bun run typecheck && bun run lint && bun run test
```

### Phase 1: Model and selection helpers — ✅ complete

_Build notes: `WizardState` stays single-valued until Phase 6 (the wizard builds list selections at its output). Consumers use the deprecated `firstValue()` helper until their phase replaces it. Bun is not installed here, so the gate runs as `npx tsc --noEmit && npx eslint src && npx jest`._

**Files**
- Modify `src/models/profile.ts`: new array fields, `LegacySelection` input type.
- Modify `src/utils/wizard-state.ts`: arrays in `WizardState`, `isComplete()` requires non-empty arrays.
- Create `src/services/profile-selection.ts` (new, one responsibility): `normalizeSelection`, `normalizeList` (dedupe, exclusivity), `parseList` (comma-separated string to validated list, for flags and `AGENTS.md`), `formatList` (`a`, `a and b`, `a, b and c`).
- Modify `src/constants.ts` only if the valid-value sets need to be exported for validation.
- Create `src/services/__tests__/profile-selection.test.ts`.

**Decisions:** D1, D2.

**Verify**
- Unit tests: single value becomes a one-element list; duplicates removed; `other`, `unknown`, `none` exclusive; empty list rejected with a message listing valid values; `parseList` handles spaces and case; `formatList` output.
- Typecheck is expected to fail at the call sites that still use the singular fields. Fix them in the phases below. To keep this phase green, land it together with Phase 2's signature changes, or keep deprecated singular getters until Phase 6 (preferred: a temporary compatibility shim removed in Phase 6).

### Phase 2: Guideline loader — ✅ complete

**Files**
- Modify `src/services/guideline-loader.ts`: `getGuidelinesForProfile`, `getGuidelinesByCategory`, `getCategoryTree`, `assembleProfile` take arrays. A guideline matches when its `languages`, `architectures` and `datasources` lists intersect the selection (or are absent). `full` with `['other']` keeps every architecture. `none` drops the Database category. Results keep the mapping order and have no duplicates.
- Modify `src/services/config-generator.ts`: the call at line ~69 and the error message at line ~76.
- Tests: extend the loader tests (`skill-selection.test.ts`, `real-data-budget.test.ts` call sites) and add loader cases.

**Verify**
- Tests: union of two languages' guidelines equals the union of each alone; a generic guideline appears once; `['sql', 'nosql']` includes both database sets; `['none']` removes Database; `['other']` at `full` keeps all architectures, at `standard` it does not.
- Gate passes.

### Phase 3: Delivery, localization and language profiles — ✅ complete

**Files**
- Modify `src/services/language-profile.ts`: `getLanguageProfiles(languages)`; `quickReferenceLines(languages)` and `commandsSection(languages)` render one labelled block per language (labels only when there is more than one, so single-language output stays byte-identical); a helper that returns deduplicated source or test globs for a set of languages.
- Modify `src/services/guideline-localizer.ts`: `localizeGuideline(body, languages: string[])` builds a family set; `stripForeignFences` and `render` take the set; the "Examples below are TypeScript" line is dropped only when `js` is not in the set; unknown-only selection returns the body unchanged.
- Modify `src/services/guideline-delivery.ts`: `buildGuidelineUnits(ids, source, languages)` applies D4 for globs; fallback descriptions use the selected globs.
- Tests: `guideline-localizer.test.ts`, `guideline-delivery.test.ts`.

**Decisions:** D4, D5.

**Verify**
- Tests: a TS+Python selection keeps both fenced families and removes Rust; single-language output is unchanged (snapshot of an existing case); a `python-testing` unit has only Python test globs while a generic `testing` unit has the union; TS+JS dedupes globs.
- Gate passes.

### Phase 4: Generated files and assistant extras — ✅ complete

_Build notes: the `AGENTS.md` profile block uses singular labels for one value and plural labels for several (`**Language:**` / `**Languages:**`), so single-value projects read as before; a `**Datasource(s):**` line is new. An eleven-language `basic` profile measures about 1,066 tokens in `AGENTS.md`, under the 1,500 budget, so the budget hint only appears in unusual cases._

**Files**
- Modify `src/services/assistant-file-writer.ts`: role lines (~119, 208, 256) use `formatList`; the AGENTS.md block (~539-573) writes `**Languages:**`, `**Architectures:**`, `**Datasources:**`, `**Type:**` lines per D3 (singular labels when there is exactly one value is acceptable only if the parser reads both; prefer the plural label always); the Architecture section lists all architectures; `generateSubAgents` and `generateSkills` receive the language array.
- Modify `src/services/subagent-generator.ts`: `languageStandards(languages)` and `languageSecurityChecks(languages)` concatenate per language (deduplicated by family; Rust extras when Rust is present).
- Modify `src/services/hook-generator.ts`: `generateClaudeCodeSettings(hooks, level, languages)`; the Rust permission set applies when Rust is among the languages.
- Modify the budget check (`src/services/context-budget.ts` and its caller) so the always-on size is measured on the new output and the warning names the cause (number of languages) when the budget is exceeded (D6).
- Tests: `subagent-generator.test.ts`, `hook-generator.test.ts`, `assistant-file-writer-workflows.test.ts`, `rust-generation.test.ts`, `generation.e2e.test.ts`.

**Verify**
- E2E: generating TypeScript+Python with Hexagonal+Event-Driven for each assistant (claude-code, copilot, antigravity, codex) produces rule files with the expected globs, an architecture reviewer, and an `AGENTS.md` that lists both languages.
- Single-language fixtures produce the same files as before (guard against regressions).
- A 4-language `basic` fixture produces the budget warning.
- Gate passes.

### Phase 5: Persistence round-trip — ✅ complete

_Build notes: the parser is `parseProfileBlock` in `profile-selection.ts`; `loadExistingConfig` is exported for tests. `generation-manifest.ts` and `legacy-migration.ts` needed no change._

**Files**
- Modify `src/commands/quick-add.ts`: `loadExistingConfig` returns arrays; the parser reads `**Languages:** a, b` and the legacy `**Language:** a`; fix the single-word regex (`[\w-#]+`); defaults become arrays; the printed summary joins values; `buildAddableTree` and `getGuidelinesForProfile` calls use arrays; `appendGuidelines` receives the languages.
- Modify `src/services/generation-manifest.ts` only if stale-file planning needs the new profile (no schema change expected).
- Modify `src/services/legacy-migration.ts` if it reads profile fields.
- Tests: `quick-add.test.ts`, `profile-change.e2e.test.ts`, `legacy-migration.test.ts`.

**Verify**
- Round trip: write `AGENTS.md` for a multi-value profile, parse it, get the same arrays.
- Legacy: a 2.0.0 `AGENTS.md` (single `**Language:** rust`) parses to `['rust']`.
- Profile change: going from `['typescript']` to `['typescript','python']`, then back, removes the Python-only files and keeps user-edited files (existing stale-file behaviour).
- Gate passes.

### Phase 6: Wizards, flags, AI analysis — ✅ complete

_Build notes: `aicgen init` is an alias of `configure` (`src/index.ts`), so `configureCommand` is the live path; `initCommand` in `init.ts` is not wired to the CLI but was converted too and shares the prompts in `src/commands/profile-prompts.ts`. Flags are `-l/--language` and `--architecture` (repeatable, comma-separated) on `configure`/`init`. The Back choice in checkbox steps is a leading `← Back` choice that is only valid on its own. The AI result type moved to `src/services/ai-analysis/analysis-result.ts`; the old parallel `ai-analysis-service.ts` is untouched (unused)._

**Files**
- Modify `src/commands/init.ts`: the language, project-type, architecture and datasource steps use `checkbox` with `required: true` and a `validate` for exclusive values; detected language(s) pre-checked; Back navigation preserved (a `__BACK__` entry cannot be a checkbox choice, so use a confirm "Go back?" step or a leading separator note and a key hint; decide during build and keep the existing UX where possible); summary and metrics steps print joined values; `InitOptions` gets `language` and `architecture` as parsed lists; quick-fail with the valid values on bad input.
- Modify `src/commands/configure.ts`: `runManualWizard` and `selectLanguage` the same way; suggestion summary prints all values.
- Modify `src/index.ts`: add `--language <list>` and `--architecture <list>` with one parser (D7).
- Modify `src/services/ai-analysis/ai-analysis.service.ts`, `src/services/ai-analysis-service.ts` and `validation/analysis-validator.ts`: the prompt asks for `languages[]`, `architectures[]` (pattern and confidence), `datasources[]`, `projectTypes[]`; the validator accepts these and the legacy single fields (normalized); invalid values are reported as today.
- Modify `src/utils/wizard-state.ts` (resume state) as needed.
- Remove the temporary singular shim from Phase 1.
- Tests: `init.test.ts`, `configure.test.ts`, `configure.run.test.ts`, plus new validator tests.

**Verify**
- Prompt mocks return arrays; the generated selection matches; an empty selection is rejected; `other` combined with others is rejected.
- `aicgen init --language typescript,python --architecture hexagonal,event-driven -a claude-code --force` in a temp directory generates the expected files (run the built CLI, see Phase 9).
- Legacy analysis JSON (single fields) still validates.
- Gate passes, including no remaining uses of the singular fields (`grep -rn "\.language\b\|\.architecture\b" src` shows only parser or legacy-input code).

### Phase 7: Data repo and CLI docs — ✅ complete

_Build notes: `guideline-mappings.yml` and `scripts/validate-data` needed no change (list-valued filters were already validated). `version.json` in the data repo was left alone: this is a docs-only data change, and a version bump would make every user's cache look outdated; its existing uncommitted `lastUpdated` edit is not part of this work. The CLI embeds the data README, so `src/embedded-data.ts` was regenerated (`AICGEN_DATA_DIR=../aicgen-data node scripts/embed-data.ts`; Bun is not installed here). Data repo commit is on its own `feat/multi-select-profile` branch._

**Repo `aicgen-data`**
- Modify `README.md` and `index.md`: document multi-select, the exclusive values, and that guideline mappings are matched by intersection; keep the counts accurate.
- Modify `version.json` (version and `lastUpdated`); counts unchanged unless guidelines change.
- Modify `scripts/validate-data` only to assert list-valued `languages`, `architectures`, `datasources` if it does not already.

**Repo `aicgen`**
- Modify `README.md`: selection description, new flags, the "Changing your profile is safe" section, and the 2.0.0 compatibility note; update `CONTRIBUTING.md` if it describes the single-value model.
- Re-embed the data: `bun run embed`, then `bun run check:embedded-data`.
- Check `src/services/__tests__/data-source-version.test.ts` against the new data version.

**Verify:** `scripts/validate-data` passes in the data repo; `bun run check:embedded-data` passes; gate passes.

### Phase 8: Website — ✅ complete

_Build notes: the live GitHub Pages site is the static `index.html` (Jekyll layout), not the React components, so the copy and the terminal demo box were changed there as well as in `components/*` and `config/site-data.ts`. Checked by assembling the layout and page and viewing it in the browser pane; the demo's AI Suggestions box shows `Languages` and `Architectures` rows. Counts are unchanged (no languages added). Committed on the website repo's `feat/multi-select-profile` branch._

**Repo `aicgen.github.io`**
- Modify `config/site-data.ts`: feature copy (`architectureAware`, add a multi-language mention), version and counts (language count stays 12).
- Modify `components/Terminal.tsx`: the demo shows a multi-select (for example `? Select languages › TypeScript, Python` and `? Choose Architecture › Hexagonal, Event-Driven`).
- Modify `components/HowItWorks.tsx`, `Features.tsx`, `OutputPreview.tsx` (and `Hero.tsx` if it names a single language or architecture).

**Verify:** `yarn build` (or the repo's build script) succeeds; start the dev server and check the page in the browser pane: the Terminal demo, Features and HowItWorks render the new copy with no layout break at desktop and mobile widths.

### Phase 9: End-to-end verification — ✅ complete, with two checks not run

_Build notes: gate result is `tsc --noEmit` clean, `eslint src` 0 errors (21 warnings, 25 before), 37 suites / 477 tests passing (327 before), no remaining reads of the singular profile fields. `scripts/qa/matrix.py` and `upgrade.py` answered the old single-choice prompts, so CI's QA matrix would have failed; they now use the multi-select wizard (`matrix.wizard`) and the matrix adds one TypeScript + Python, layered + event-driven run. **Not run here:** that harness drives the compiled binary (`bun run build:binary:linux`) and Bun is not installed in this environment, so the updated QA scripts and a real-binary run are unverified until CI. **Not verified against vendor docs:** how Claude Code and Copilot read several globs in one rule (the format emitted is unchanged from 2.0.0, which already emitted several globs for TypeScript)._

- Full gate: `bun run typecheck && bun run lint && bun run test && bun run build`.
- Run the built CLI in temp directories for: single language (regression), TS+Python, Rust+TS with a microservices+event-driven selection, `--language`/`--architecture` flags, a legacy 2.0.0 `AGENTS.md` followed by `aicgen quick-add`, and a profile change between runs. Also run the existing CLI QA matrix (`python3 scripts/qa/matrix.py`, run by `.github/workflows/test.yml`) and extend it with a multi-language, multi-architecture case.
- Open the generated files for each assistant and confirm the scoped globs and role lines by reading them.
- Resolve the Claude `paths:` and Copilot `applyTo` multi-glob format question from the research (check the current vendor docs and compare with what `renderGuidelineFiles` emits); record the result in the PR description.
- Then run `/acg-check`.

## Risks and mitigations

| Risk | Impact | Mitigation |
|------|--------|-----------|
| Multi-value `AGENTS.md` breaks the single-word parser in older aicgen versions | An older CLI reading a newer file picks the first word only | Accepted trade-off; note in release notes. New CLI reads both forms. |
| Output for single-language projects changes by accident | Regression for the existing users | Keep single-language output byte-identical (labels only for more than one value); snapshot tests before refactoring (Phase 3, 4). |
| Vendor glob format with several patterns is not what the tools expect | Rules silently never load | Verification task in Phase 9; the existing format is already multi-glob for languages such as TypeScript (`**/*.ts, **/*.js, ...`), so risk is low. |
| Checkbox prompts lose the Back navigation | Worse wizard UX | Decide the Back mechanism in Phase 6 before coding; keep a test for the back path in `init.test.ts`. |
| Always-on budget overflows with many languages | Truncated instructions | Warning in Phase 4 (D6); commands per language stay at one short block. |
| Large diff across about 25 source files and 15 test files | Review difficulty, merge conflicts | Land phase by phase as separate commits (version-control guideline: atomic commits); keep each phase green. |
| Data repo and CLI released out of order | CLI shows wrong counts or fails the version check | Phase 7 changes in the data repo are docs and version only, so the old CLI keeps working; release data first, then the CLI. |
| Hidden single-value assumptions (for example `'modular-monolith'` defaults in `quick-add`) | Wrong defaults for multi-value | Phase 6 closing grep for the singular fields; review each default. |

## Parallelism note

Phases 1 to 6 are sequential in the CLI (they share the model and the generation files). Phases 7 (data docs) and 8 (website) touch other repositories and files, so they can be built in parallel once Phase 1 fixes the user-facing wording. Phase 9 comes last.

## Definition of done

All acceptance criteria in the spec are met; the gate in Phase 9 passes; single-language behaviour is unchanged; legacy 2.0.0 projects keep working; the three repositories have matching branches ready for review.

## Release

Version 2.1.0 across `aicgen` (`package.json`, README, packaging, release notes), `aicgen-data` (`version.json`, README, embedded copy) and the website (`index.html`, `config/site-data.ts`, `package.json`). The site's "New in v1.2.0" and "new" labels were removed.
