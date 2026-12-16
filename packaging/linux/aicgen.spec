Name:       aicgen
Version:    2.1.1
Release:    1%{?dist}
Summary:    AI Config Generator
License:    MIT
URL:        https://github.com/aicgen/aicgen
Source0:    aicgen-linux

%description
AI coding profile generator for Claude Code, GitHub Copilot, Antigravity, and Codex.
Generates profile-aware instructions, workflows, skills, hooks, and local plugin files.

%install
mkdir -p %{buildroot}/usr/bin
cp %{SOURCE0} %{buildroot}/usr/bin/aicgen
chmod 755 %{buildroot}/usr/bin/aicgen

%files
/usr/bin/aicgen

%changelog
* Wed Dec 16 2026 Lahiru Sandaruwan <lpsandaruwan@gmail.com> - 2.1.1
- Use the /acg-* command names inside the generated workflow skills (heading, description and body)
- aicgen stats lists the /acg-* workflows and the datasource breakdown

* Tue Dec 15 2026 Lahiru Sandaruwan <lpsandaruwan@gmail.com> - 2.1.0
- Select several languages, architectures, project types and datasources
- Add --language and --architecture options; per-language commands, examples and rule scoping

* Mon Nov 30 2026 Lahiru Sandaruwan <lpsandaruwan@gmail.com> - 2.0.1
- Rename the SDLC workflow commands to /acg-spec, /acg-research, /acg-plan, /acg-build, /acg-check and /acg-ship on every assistant so they no longer clash with built-in commands
- Claude Code workflows are now skills (.claude/skills/acg-*) instead of .claude/commands; old generated files are removed on the next run

* Tue Nov 17 2026 Lahiru Sandaruwan <lpsandaruwan@gmail.com> - 2.0.0
- Context-budgeted output: path-scoped rules and on-demand skills instead of inlined guidelines
- Full Rust guideline set and Cargo project analysis
- Current Claude Code, Copilot, Antigravity and Codex layouts; migration from 1.x output

* Tue May 26 2026 Lahiru Sandaruwan <lpsandaruwan@gmail.com> - 1.2.0
- Add agentic profile outputs for Claude Code, Copilot, Antigravity, and Codex
- Embed data from the local data submodule

* Thu May 14 2026 Lahiru Sandaruwan <lpsandaruwan@gmail.com> - 1.1.1
- Add SDLC workflow slash commands (/spec, /research, /plan, /build, /check, /ship) injected into all assistant configs

* Thu Dec 11 2025 Lahiru Sandaruwan <lpsandaruwan@gmail.com> - 1.0.0-1
- Initial release
