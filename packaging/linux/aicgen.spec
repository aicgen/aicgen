Name:       aicgen
Version:    2.1.0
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
* Tue Dec 15 2026 Lahiru Sandaruwan <lpsandaruwan@gmail.com> - 2.1.0
- Select several languages, architectures, project types and datasources
- Add --language and --architecture options; per-language commands, examples and rule scoping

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
