<p align="center">
  <img src="assets/logo.svg" width="1000" alt="aicgen logo" />
</p>

<p align="center">
  <em>Configuration generator for AI coding assistants</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.1.0-cyan" alt="Version" />
  <img src="https://img.shields.io/badge/license-MIT-purple" alt="License" />
  <img src="https://img.shields.io/badge/bun-%3E%3D1.0.0-cyan" alt="Bun" />
  <img src="https://img.shields.io/github/actions/workflow/status/aicgen/aicgen/test.yml?branch=main&label=tests" alt="Tests" />
  <img src="https://img.shields.io/badge/tests-487-brightgreen" alt="Tests" />
</p>

---

**aicgen** makes your project AI-ready in seconds. Generate tailored instruction files, workflows, skills, and guarded agentic surfaces for the coding tools your team actually uses.

## ✨ Features

- **🎯 Multi-Assistant Support** - Claude Code, GitHub Copilot, Antigravity, Codex
- **📚 116 Guidelines** - Organized into 12 categories (Language, Architecture, Testing, Security, etc.)
- **🎨 Interactive CLI** - Professional wizard with smart defaults and back navigation
- **⚡ Agentic Profiles** - Three progressive levels: `basic`, `standard`, and `full`
- **🔁 SDLC Workflows** - `/acg-spec`, `/acg-research`, `/acg-plan`, `/acg-build`, `/acg-check`, and `/acg-ship` (namespaced so they never clash with built-in assistant commands)
- **🧩 Codex SDLC Plugin** - Project-local `aicgen-sdlc` plugin with namespaced `/acg-*` skills
- **🏗️ Architecture Aware** - Supports Microservices, Modular Monoliths, Hexagonal, and more, and several at once
- **🌐 Polyglot Projects** - Select several languages, architectures, project types and datasources
- **📦 Zero External Dependencies** - All guideline data is embedded in the binary

## 🚀 Quick Start

Navigate to your project and run:

```bash
aicgen init
```

The CLI will:
1.  Detect your project language and structure
2.  Guide you through language, project type, architecture, datasource, assistant and detail level selection (pick several languages or architectures when your project mixes them)
3.  Let you customize which guidelines to include
4.  Generate the appropriate config files (`.claude/`, `.github/`, `.agent/`, `.codex/`, `AGENTS.md`, and local plugin files)

### Projects with several languages or architectures

Language, project type, architecture and datasource are multi-select: tick every option that applies (space to tick, enter to confirm). The detected language is ticked for you. `other` and `none` mean "unspecified" and cannot be combined with other choices.

To skip the prompts, pass the values as flags (comma-separated, repeated, or both):

```bash
aicgen init --language typescript,python --architecture hexagonal,event-driven --assistant claude-code
```

What changes with several values:

- You get the guidelines of every selected language, architecture and datasource (each guideline appears once).
- Language-specific rules load only for their own files (a Python rule does not load when you edit `.ts`); language-agnostic rules (code style, testing, error handling) load for every selected language's files.
- Examples in guidelines are kept for every selected language and dropped for the others.
- `AGENTS.md` lists each language's commands under its own heading and records the profile as `**Languages:** typescript, python` (and `**Architectures:**`, `**Types:**`, `**Datasources:**`). With one value the singular lines (`**Language:** rust`) are written as before, and files written by aicgen 2.0.0 are still read.

---

## 📦 Installation

### From npm (Easiest)

Requires Node.js 22 or newer.

```bash
# Install globally
npm install -g @aicgen/aicgen

# Or use with npx (no installation)
npx @aicgen/aicgen init
```

### From Homebrew (macOS)

```bash
# Add the tap
brew tap aicgen/aicgen

# Install aicgen
brew install aicgen
```

### From Binary (Standalone)

Download the latest installer for your platform from the [releases page](https://github.com/aicgen/aicgen/releases):

- **Windows**: `aicgen-setup-x64.exe` installer
- **Linux (Debian/Ubuntu)**: `aicgen_amd64.deb`
- **Linux (Fedora/RHEL)**: `aicgen_x86_64.rpm`

```bash
# Windows - run the installer
aicgen-setup-x64.exe

# Linux (Debian/Ubuntu)
sudo dpkg -i aicgen_amd64.deb

# Linux (Fedora/RHEL)
sudo rpm -i aicgen_x86_64.rpm
```

### From Source

```bash
git clone https://github.com/aicgen/aicgen.git
cd aicgen
git submodule update --init --recursive data
bun install
bun run build:binary
bun run start init
```

---

## 📚 Guideline System

aicgen uses a **modular guideline architecture** with **116 guidelines** organized into **12 categories**. Release builds embed content from the `data/` submodule, or from `AICGEN_DATA_DIR` when developing against a sibling `aicgen-data` checkout.

**Release 2.1.0 stats:**

| Metric | Count |
|--------|-------|
| Guidelines | 116 |
| SDLC workflows | 6 |
| Categories | 12 |
| Languages | 12 |
| Architectures | 10 |
| Datasources | 2 |
| Profile levels | `basic`, `standard`, `full` |

```bash
# View guideline statistics
aicgen stats
```

**Categories:**
- **Language** - TypeScript, JavaScript, Python, Go, Rust, Java, C#, Ruby, Dart, Swift, Kotlin, PHP
- **Architecture** - Layered, Modular Monolith, Microservices, Event-Driven, Hexagonal
- **DevOps** - CI/CD, Docker, Observability (Log formats, Metrics)
- **Best Practices** - SOLID, DRY, Clean Code principles
- And more...

## 📁 Generated Outputs

Profile levels control how much AICGEN generates:

| Level | Output |
|-------|--------|
| `basic` | Stable repo instructions and rules only |
| `standard` | Instructions plus guided workflows, prompt files, and Codex SDLC skills |
| `full` | Full agentic setup with skills, subagents, guardrail hooks, plugins, and MCP templates |

Generated files follow a **context budget**: always-on files stay small (role, commands and an index of guideline names), and each guideline is its own file that loads only when it is relevant. `aicgen init` prints the always-on size and warns when a vendor limit is at risk. Guidelines are also **localized to your project's languages**: examples written in other languages (and sections named after them) are dropped, so a Rust or Python project does not receive TypeScript snippets (roughly 40% fewer guideline tokens for non-TypeScript projects).

**Changing your profile is safe.** aicgen records what it generates in `.aicgen/manifest.json` (commit it). Re-running with a smaller profile, a different set of languages or architectures, or after a guideline is renamed removes the files the previous run created that the new one no longer produces, so stale rules and skills do not keep loading. Files you edited are kept and listed, and your own rules, skills and agents are never touched. `aicgen clear` removes the manifest with the rest. Upgrading from 1.x replaces the old 1.x outputs the same way.

| Tier | Loaded | Contents |
|------|--------|----------|
| Always-on | every session | Role, project commands, guideline index, workflow summary |
| Scoped | when matching files are touched | Language, code style, error-handling and testing guidelines |
| On-demand | when the task matches the description | Security, architecture, API, database, DevOps, performance and other guidelines as skills |

### For Claude Code
```text
CLAUDE.md                      # Concise instructions (index + commands)
.claude/
├── settings.json              # Guardrail hooks & permissions
├── rules/                     # Path-scoped guidelines (paths: globs)
│   ├── rust-basics.md
│   └── ...
├── skills/aicgen-*/SKILL.md   # On-demand guidelines, review skills, and Standard+ SDLC workflows (/acg-spec ... /acg-ship)
└── agents/                    # Full profile sub-agents
```

### For GitHub Copilot
```text
.github/
├── copilot-instructions.md    # Concise instructions
├── instructions/*.instructions.md   # Scoped guidelines (applyTo globs)
├── skills/aicgen-*/SKILL.md   # On-demand guidelines + Standard+ SDLC workflow skills (/acg-spec ... /acg-ship)
└── agents/                    # Full profile custom agents
```

### For Antigravity
```text
AGENTS.md                      # Commands and guideline index (read natively)
.agents/
├── rules/
│   ├── aicgen-instructions.md # Always-on role (trigger: always_on)
│   └── aicgen-*.md            # trigger: glob or model_decision, split below 24,000 bytes
└── skills/aicgen-*/SKILL.md   # Standard+ SDLC workflow skills (/acg-spec ... /acg-ship)
```

### For Codex
```text
AGENTS.md                      # First-class Codex instructions (under 32 KiB)
.codex/
├── instructions.md            # Short pointer to AGENTS.md
├── hooks.json                 # Full profile session reminder hook
└── hooks/                     # Full profile hook scripts
.agents/
├── skills/aicgen-*/SKILL.md   # Guidelines as on-demand skills
└── plugins/marketplace.json   # Project-local plugin install entry
plugins/
└── aicgen-sdlc/               # SDLC lifecycle plugin
    ├── .codex-plugin/plugin.json
    └── skills/aicgen-*/SKILL.md
```

Upgrading from 1.x: running `aicgen init` again replaces the old category files (`.claude/guidelines/`, `.github/instructions/<category>.instructions.md`, `.agent/rules/*.md`) that aicgen generated, and leaves your own files untouched.

> Gemini CLI generation has been removed from active assistant targets. Use Antigravity for Google-side agentic coding profiles.

---

## 🗺️ Roadmap

### ✅ Completed

- [x] Interactive CLI wizard with back navigation
- [x] Multi-assistant support (Claude Code, Copilot, Antigravity, Codex)
- [x] 116 guidelines across 12 categories, including a full Rust set (2024 edition)
- [x] Context-budgeted output: scoped rules and on-demand skills instead of inlined guidelines
- [x] Architecture-aware configuration (Layered, Modular Monolith, Microservices, etc.)
- [x] Multi-select profiles: several languages, architectures, project types and datasources
- [x] Profile-gated agentic surfaces for workflows, skills, plugins, hooks, and MCP templates
- [x] Custom guideline management (add/remove)
- [x] GitHub-based guideline updates

### 🚧 Future Enhancements

- [ ] Custom organization policy packs
- [ ] Guideline versioning and diffing
- [ ] Project-specific guideline templates

## 🛠️ Development

### Running Tests

The project includes a comprehensive test suite with over 450 tests covering all core functionality:

```bash
# Check embedded instruction data is fresh
bun run check:embedded-data

# Validate the data submodule
data/scripts/validate-data

# Typecheck
bun run typecheck

# Run all tests
bun run test -- --runInBand

# Run tests with coverage report
bun run test:coverage -- --runInBand

# Run tests in watch mode
bun run test:watch
```

### Test Coverage

Current release validation: embedded data freshness, data schema validation, typecheck, Jest tests, and Bun build.

**Test Suite Includes:**
- ✅ GuidelineLoader tests (filtering, level selection, architecture handling)
- ✅ Tarball extraction tests (CONFIG-based prefix validation)
- ✅ AssistantFileWriter tests (Claude Code, Copilot, Antigravity, Codex)
- ✅ Agentic capability matrix and profile gating tests
- ✅ Codex project-local plugin generation tests
- ✅ File generation and path handling (cross-platform compatibility)
- ✅ Content validation and metadata inclusion

Tests are automatically excluded from builds via `tsconfig.json`.

### Project Structure

```
src/
├── __tests__/              # Test suite
│   └── services/
│       ├── guideline-loader.test.ts
│       ├── tarball-extraction.test.ts
│       └── assistant-file-writer.test.ts
├── commands/               # CLI commands (init, update, quick-add)
├── services/               # Core business logic
└── config.ts              # Configuration management
```

---

## 🤝 Contributing

Contributions are welcome! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for details.

## 📄 License

MIT © 2026
