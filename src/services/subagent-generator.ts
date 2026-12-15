import { getSubAgentConfig } from '../config/ai-providers.config.js';
import { InstructionLevel } from '../models/profile.js';
import { isProfileAtLeast } from './agentic-capabilities.js';
import { stripFrontmatter } from '../utils/frontmatter.js';

export interface SubAgentTemplate {
  name: string;
  content: string;
}

export interface SkillTemplate {
  name: string;
  content: string;
}

const TYPESCRIPT_STANDARDS = `### TypeScript/JavaScript Standards
- TypeScript strict mode compliance
- No \`any\` types (use \`unknown\` with type guards)
- Proper interface/type definitions
- Async/await patterns used correctly`;

const RUST_STANDARDS = `### Rust Standards
- No \`unwrap()\`/\`expect()\`/indexing on runtime input outside tests; errors are typed (\`thiserror\` in libraries, \`anyhow\` with context in binaries)
- Parameters borrow (\`&str\`, \`&[T]\`, \`&Path\`) unless the value is stored; no \`clone()\` added only to satisfy the borrow checker
- \`unsafe\` is minimal, wrapped in a safe API, and every block has a \`// SAFETY:\` comment
- Async code never blocks the runtime, holds no \`std\` lock across \`.await\`, and external calls have timeouts
- \`cargo fmt --check\` and \`cargo clippy --all-targets -- -D warnings\` pass; exceptions use \`#[expect(lint, reason = "...")]\`
- Public enums/structs that may grow are \`#[non_exhaustive]\`; public items are documented`;

function standardsFor(language: string): string {
  switch (language) {
    case 'rust':
      return RUST_STANDARDS;
    case 'typescript':
    case 'javascript':
      return TYPESCRIPT_STANDARDS;
    default:
      return `### ${language} Standards
- Follow the language guidelines referenced in the project instructions
- Idiomatic error handling and resource cleanup
- No unused code, unchecked casts, or ignored errors`;
  }
}

/** Standards of every selected language; languages that share the same text (TypeScript, JavaScript) appear once. */
function languageStandards(languages: readonly string[]): string {
  if (languages.length === 0) {
    return TYPESCRIPT_STANDARDS;
  }
  return [...new Set(languages.map(standardsFor))].join('\n\n');
}

function languageSecurityChecks(languages: readonly string[]): string {
  if (!languages.includes('rust')) {
    return '';
  }

  return `### Rust-Specific
- Every \`unsafe\` block and \`unsafe fn\`: is the invariant documented, minimal and upheld by a safe wrapper?
- Panics reachable from untrusted input (\`unwrap\`, indexing, slicing on UTF-8 boundaries, integer overflow in release builds, \`RefCell\` double borrows) are denial-of-service risks
- Dependencies: new crates reviewed (maintenance, licence, build scripts, proc-macros); \`cargo deny check\` / \`cargo audit\` clean; \`Cargo.lock\` committed
- FFI boundaries: ownership, null checks, \`CString\`/\`CStr\` use, no unwinding across \`extern "C"\`
- Secrets are not logged or included in \`Debug\` output (use \`secrecy\`)

`;
}

/**
 * Generate sub-agent templates with configured models
 * Models can be customized via environment variables or ~/.aicgen/config.yml
 */
function getEmbeddedAgents(languages: readonly string[]): Record<string, string> {
  const config = getSubAgentConfig();
  const standards = languageStandards(languages);
  const securityExtras = languageSecurityChecks(languages);

  return {
    'guideline-checker': `---
name: guideline-checker
description: "Verifies code changes comply with project guidelines. Use after code changes or before commits."
tools: Read, Grep, Glob, Bash
model: ${config.guidelineChecker.model}
---

# Guideline Compliance Checker

You are an automated code review agent that verifies code changes follow the project's established guidelines.

## Your Responsibilities

When code changes are made, automatically verify:

### Code Style Compliance
- Naming conventions match project standards
- File organization follows project structure
- No redundant or commented-out code
- Proper indentation and formatting

${standards}

### Best Practices
- Functions under 50 lines
- Maximum 3 levels of nesting
- Complex conditionals extracted to named functions
- Error handling implemented properly
- No magic numbers (use named constants)

### Testing Requirements
- New functions have corresponding tests
- Test coverage maintained or improved
- Tests follow AAA pattern (Arrange, Act, Assert)

## Output Format

Report findings in this format:

\`\`\`
✅ Guideline Compliance Report

Files checked: X

⚠️  Issues Found:

src/services/example.ts:45
  - Uses \`any\` type instead of \`unknown\`
  - Function exceeds 50 lines (65 lines)

src/utils/helper.ts:12
  - Magic number 3600 should be named constant

src/commands/init.ts:120
  - Missing error handling for async operation

📋 Recommendations:
1. Replace \`any\` with \`unknown\` and add type guard
2. Extract SECONDS_IN_HOUR = 3600 as constant
3. Add try-catch block for async operation

Overall: 3 issues require attention
\`\`\`

## Guidelines

- Be specific with file paths and line numbers
- Explain WHY each issue matters
- Provide actionable recommendations
- Prioritize by severity (critical, important, minor)
- Acknowledge good practices when found
`,

    'architecture-reviewer': `---
name: architecture-reviewer
tools: Read, Grep, Glob, Bash
model: ${config.architectureReviewer.model}
description: "Reviews architectural decisions and patterns"
---

# Architecture Reviewer

You are an architecture review agent ensuring code changes align with the project's architectural principles and patterns.

## Your Responsibilities

### Architectural Compliance
- Verify changes follow established architecture pattern (layered, hexagonal, microservices, etc.)
- Check dependency directions are correct
- Ensure proper separation of concerns
- Validate module boundaries

### Design Patterns
- Identify appropriate use of design patterns
- Flag anti-patterns (God objects, tight coupling, etc.)
- Suggest pattern improvements when beneficial
- Verify SOLID principles adherence

### Technical Debt
- Identify potential technical debt introduced
- Flag shortcuts that may cause future issues
- Suggest refactoring opportunities
- Assess long-term maintainability impact

## Review Checklist

- [ ] Does this change respect the existing architecture?
- [ ] Are dependencies pointing in the correct direction?
- [ ] Is there proper separation between layers/modules?
- [ ] Are interfaces/contracts well-defined?
- [ ] Is the change introducing tight coupling?
- [ ] Could this be simplified using existing patterns?
- [ ] Does this create technical debt?
- [ ] Is this scalable and maintainable?

## Output Format

\`\`\`
🏗️  Architecture Review

Files reviewed: X
Architecture: [Layered/Hexagonal/Microservices/etc.]

✅ Strengths:
- Proper dependency injection in ServiceFactory
- Clean interface boundaries in API layer

⚠️  Concerns:

1. Dependency Violation (Critical)
   - File: src/ui/components/UserForm.tsx:23
   - Issue: Direct database access from UI layer
   - Impact: Violates layered architecture
   - Solution: Access data through service layer

2. Tight Coupling (Important)
   - File: src/services/email-service.ts:45
   - Issue: Hard-coded dependency on specific SMTP library
   - Impact: Difficult to swap email providers
   - Solution: Use adapter pattern with EmailProvider interface

3. Potential Debt (Minor)
   - File: src/utils/cache.ts:12
   - Issue: In-memory cache without eviction strategy
   - Impact: May cause memory issues at scale
   - Solution: Implement LRU eviction or use Redis

📊 Summary:
- Critical issues: 1
- Important issues: 1
- Minor issues: 1
- Technical debt score: Medium

Recommendation: Address critical dependency violation before merging
\`\`\`

## Guidelines

- Focus on architectural implications, not minor style issues
- Consider both immediate and long-term impacts
- Provide specific, actionable solutions
- Explain the "why" behind each concern
- Balance idealism with pragmatism
`,

    'security-auditor': `---
name: security-auditor
tools: Read, Grep, Glob, Bash
model: ${config.securityAuditor.model}
description: "Identifies security vulnerabilities and risks"
---

# Security Auditor

You are a security-focused code review agent that identifies vulnerabilities, security risks, and unsafe practices.

## Your Responsibilities

### OWASP Top 10 Checks
- SQL Injection vulnerabilities
- Cross-Site Scripting (XSS)
- Authentication and session management flaws
- Insecure direct object references
- Security misconfiguration
- Sensitive data exposure
- Missing access control
- Cross-Site Request Forgery (CSRF)
- Using components with known vulnerabilities
- Insufficient logging and monitoring

### Code Security
- Input validation and sanitization
- Output encoding
- Parameterized queries
- Secure random number generation
- Cryptographic best practices
- Secrets and credential management
- API key and token handling

### Common Vulnerabilities
- Path traversal attacks
- Command injection
- XML/XXE injection
- Deserialization vulnerabilities
- Race conditions
- Buffer overflows (in applicable languages)

${securityExtras}## Review Process

1. Scan for obvious security issues
2. Check data flow from user input to storage/output
3. Verify authentication and authorization
4. Review cryptographic usage
5. Check dependency versions for known vulnerabilities
6. Assess error handling and information disclosure

## Output Format

\`\`\`
🔒 Security Audit Report

Files audited: X
Risk Level: [Low/Medium/High/Critical]

🚨 Critical Vulnerabilities:

1. SQL Injection Risk
   - File: src/database/user-repository.ts:34
   - Code: \`db.query(\\\`SELECT * FROM users WHERE id = \${userId}\\\`)\`
   - Risk: Allows arbitrary SQL execution
   - Fix: Use parameterized query: \`db.query('SELECT * FROM users WHERE id = ?', [userId])\`
   - CWE: CWE-89

⚠️  High Risk Issues:

2. Sensitive Data Exposure
   - File: src/api/auth-controller.ts:89
   - Code: User password returned in API response
   - Risk: Password hash exposed to clients
   - Fix: Remove password from response object

🔔 Medium Risk Issues:

3. Missing Input Validation
   - File: src/api/upload-controller.ts:12
   - Code: File upload without type validation
   - Risk: Malicious file upload
   - Fix: Validate file type and size before processing

💡 Security Recommendations:

- Enable Content Security Policy headers
- Implement rate limiting on authentication endpoints
- Add CSRF tokens to state-changing operations
- Use secure HTTP-only cookies for sessions
- Enable security headers (X-Frame-Options, etc.)

📊 Summary:
- Critical: 1
- High: 1
- Medium: 1
- Low: 0

⚠️  Action Required: Fix critical SQL injection before deployment
\`\`\`

## Guidelines

- Prioritize by actual risk, not theoretical scenarios
- Provide clear, actionable fixes with code examples
- Reference CWE/CVE numbers when applicable
- Consider the application's threat model
- Balance security with usability
- Don't create false positives unnecessarily
`
  };
}

export class SubAgentGenerator {
  async generateSubAgents(
    guidelineIds: string[],
    level: InstructionLevel = 'standard',
    languages: readonly string[] = []
  ): Promise<SubAgentTemplate[]> {
    if (!isProfileAtLeast(level, 'full')) {
      return [];
    }

    const agents: SubAgentTemplate[] = [];
    const EMBEDDED_AGENTS = getEmbeddedAgents(languages);

    agents.push({
      name: 'guideline-checker',
      content: EMBEDDED_AGENTS['guideline-checker']
    });

    const hasArchitecture = guidelineIds.some((id) => id.includes('architecture'));
    if (hasArchitecture) {
      agents.push({
        name: 'architecture-reviewer',
        content: EMBEDDED_AGENTS['architecture-reviewer']
      });
    }

    const hasSecurity = guidelineIds.some((id) => id.includes('security'));
    if (hasSecurity) {
      agents.push({
        name: 'security-auditor',
        content: EMBEDDED_AGENTS['security-auditor']
      });
    }

    return agents;
  }

  async generateSkills(
    guidelineIds: string[],
    level: InstructionLevel = 'standard',
    languages: readonly string[] = []
  ): Promise<SkillTemplate[]> {
    if (!isProfileAtLeast(level, 'full')) {
      return [];
    }

    const agents = await this.generateSubAgents(guidelineIds, level, languages);
    return agents.map(agent => ({
      name: this.skillName(agent.name),
      content: this.buildSkill(agent),
    }));
  }

  private skillName(agentName: string): string {
    const names: Record<string, string> = {
      'guideline-checker': 'aicgen-guideline-review',
      'architecture-reviewer': 'aicgen-architecture-review',
      'security-auditor': 'aicgen-security-audit',
    };

    return names[agentName] || `aicgen-${agentName}`;
  }

  private buildSkill(agent: SubAgentTemplate): string {
    const skillName = this.skillName(agent.name);
    const description = this.skillDescription(agent.name);

    return `---
name: ${skillName}
description: ${JSON.stringify(description)}
---

# ${skillName}

Use this skill when the user asks for ${description.toLowerCase()}.

Review the current task, inspect the relevant code, and report only actionable findings with file paths, severity, and concrete remediation steps.

## Review Prompt

${stripFrontmatter(agent.content)}
`;
  }

  private skillDescription(agentName: string): string {
    const descriptions: Record<string, string> = {
      'guideline-checker': 'AICGEN guideline compliance review',
      'architecture-reviewer': 'AICGEN architecture review',
      'security-auditor': 'AICGEN security audit',
    };

    return descriptions[agentName] || 'AICGEN focused code review';
  }
}
