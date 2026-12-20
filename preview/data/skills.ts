/**
 * Preview skills: built-in curated skills plus imported and user skills.
 */
import type { SkillRecord } from '../../src/core/types.ts'
import { hashOf, iso } from './shared.ts'

const BUILTIN_SKILLS: { id: string; name: string; description: string; roles: string[]; tags: string[]; version: string }[] = [
  { id: 'planning', name: 'Planning', description: 'Decompose a request into a validated DAG with clear ownership and write scopes.', roles: ['teamlead'], tags: ['planning', 'lead'], version: '1.2.0' },
  { id: 'requirements', name: 'Requirements', description: 'Turn a request into testable scenarios, edge cases, and acceptance criteria.', roles: ['system-analyst', 'teamlead'], tags: ['requirements', 'analysis'], version: '1.1.0' },
  { id: 'architecture', name: 'Architecture', description: 'Define contracts, boundaries, failure modes, and ADR-backed decisions.', roles: ['solution-architect'], tags: ['architecture', 'design'], version: '1.0.0' },
  { id: 'research', name: 'Research', description: 'Collect facts with sources, separate evidence from inference, and synthesize.', roles: ['researcher'], tags: ['research', 'sources'], version: '1.0.0' },
  { id: 'source-verification', name: 'Source Verification', description: 'Check that every factual claim has a reachable, matching source.', roles: ['researcher', 'reviewer'], tags: ['research', 'verification'], version: '1.0.0' },
  { id: 'frontend', name: 'Frontend Engineering', description: 'Accessible UI, state handling, and client-side verification.', roles: ['frontend-dev'], tags: ['frontend', 'ui', 'accessibility'], version: '1.3.0' },
  { id: 'backend', name: 'Backend Engineering', description: 'API boundaries, validation, persistence, and failure handling.', roles: ['backend-dev'], tags: ['backend', 'api'], version: '1.2.0' },
  { id: 'testing', name: 'Testing', description: 'Fixtures, boundary cases, regression coverage, and honest evidence.', roles: ['tester', 'backend-dev', 'frontend-dev'], tags: ['testing', 'qa'], version: '1.1.0' },
  { id: 'review-core', name: 'Review Core', description: 'How to run an evidence-based review and emit a consistent verdict.', roles: ['reviewer', 'teamlead'], tags: ['review', 'gate'], version: '1.4.0' },
  { id: 'review-code', name: 'Review: Code', description: 'Correctness, edge cases, error handling, tests, and security review.', roles: ['reviewer'], tags: ['review', 'code'], version: '1.3.0' },
  { id: 'review-research', name: 'Review: Research', description: 'Source verification, quote matching, and fact/opinion separation.', roles: ['reviewer'], tags: ['review', 'research'], version: '1.0.0' },
  { id: 'review-architecture', name: 'Review: Architecture', description: 'Contracts, boundaries, scalability, risks, and ADR quality.', roles: ['reviewer'], tags: ['review', 'architecture'], version: '1.1.0' },
  { id: 'review-tests', name: 'Review: Tests', description: 'Test quality, scenario coverage, false greens, and flaky patterns.', roles: ['reviewer'], tags: ['review', 'tests'], version: '1.1.0' },
  { id: 'review-final', name: 'Review: Final Gate', description: 'Trace every run criterion and confirm readiness for delivery.', roles: ['reviewer', 'teamlead'], tags: ['review', 'final'], version: '1.2.0' },
  { id: 'delivery', name: 'Delivery', description: 'Release notes, rollout steps, monitoring, and rollback readiness.', roles: ['teamlead'], tags: ['delivery', 'release'], version: '1.0.0' },
]

function builtinBody(name: string, description: string, tags: string[]): string {
  return [
    '# ' + name,
    '',
    description,
    '',
    '## When to use',
    '',
    '- The task touches the ' + tags.join(', ') + ' concern described above.',
    '- You need a repeatable checklist rather than ad-hoc reasoning.',
    '- A reviewer must be able to trace your claims to concrete evidence.',
    '',
    '## Workflow',
    '',
    '1. Restate the goal and the acceptance criteria you own.',
    '2. Collect concrete evidence from the workspace (files, commands, sources) before deciding.',
    '3. Work in small, reviewable steps; stay inside your write scopes and note anything you could not verify.',
    '4. Self-check every criterion and run the relevant checks before returning the artifact.',
    '5. Summarise what changed, what was verified, and any residual risk.',
    '',
    '## Red flags',
    '',
    '- Claiming completion without evidence or commands.',
    '- Editing files outside the declared write scopes.',
    '- Treating an unverified criterion as met.',
    '- Hiding a failure behind a vague summary.',
    '',
    '## Evidence to return',
    '',
    '- A short outcome summary with file paths.',
    '- Commands run with their observed results, or sources with links and quotes.',
    '- Open questions and follow-ups for the reviewer or the next task.',
  ].join('\n')
}

const CSV_EXPORT_SKILL_BODY = [
  '# CSV export patterns',
  '',
  'Community checklist for streaming CSV downloads from a web API.',
  '',
  '## Workflow',
  '',
  '1. Stream rows instead of buffering the full result set.',
  '2. Set Content-Type: text/csv; charset=utf-8 and a Content-Disposition filename.',
  '3. Escape quotes, commas, newlines, and spreadsheet formula prefixes (=, +, -, @).',
  '4. Cap the row count and return a structured error when the cap is exceeded.',
  '',
  '## Red flags',
  '',
  '- Building the entire CSV in memory before responding.',
  '- Trusting client-side filters on the server.',
  '- Missing formula-injection protection in exported cells.',
  '',
  '> Quarantined on import: review every instruction before activating this skill.',
].join('\n')

const A11Y_SKILL_BODY = [
  '# Accessibility audit',
  '',
  'Checklist for auditing an interactive dialog before release.',
  '',
  '## Workflow',
  '',
  '1. Confirm every control has a programmatic name and visible focus state.',
  '2. Verify async status is announced through a polite live region.',
  '3. Check that closing a modal returns focus to its trigger.',
  '4. Run an axe pass and record the exact tool version and output.',
  '',
  '## Evidence to return',
  '',
  '- axe output or a manual checklist with pass/fail per rule.',
  '- Keyboard walkthrough notes.',
  '',
  '> Quarantined on import: review every instruction before activating this skill.',
].join('\n')

const HOUSE_STYLE_BODY = [
  '# House style',
  '',
  'This team conventions for code and UI copy.',
  '',
  '- Prefer explicit names over abbreviations; no data or info suffixes.',
  '- User-facing copy is short, specific, and free of exclamation marks.',
  '- Every async action shows pending, success, and error states.',
  '- Tests follow Arrange / Act / Assert with one behaviour per test.',
].join('\n')

export function buildSkills(now: number): SkillRecord[] {
  const builtinAt = iso(now - 30 * 86_400_000)
  const builtins: SkillRecord[] = BUILTIN_SKILLS.map(meta => {
    const body = builtinBody(meta.name, meta.description, meta.tags)
    return {
      id: meta.id,
      name: meta.name,
      description: meta.description,
      version: meta.version,
      roles: meta.roles,
      tags: meta.tags,
      source: 'builtin',
      trust: 'curated',
      builtin: true,
      license: 'MIT',
      hash: hashOf(body),
      createdAt: builtinAt,
      updatedAt: builtinAt,
      content: body,
    } satisfies SkillRecord
  })
  const importedAt = iso(now - 26 * 3_600_000)
  const imported1: SkillRecord = {
    id: 'csv-export-patterns',
    name: 'CSV Export Patterns',
    description: 'Community checklist for streaming CSV downloads and formula-injection escaping.',
    version: '0.9.0',
    roles: ['backend-dev', 'frontend-dev'],
    tags: ['csv', 'export', 'imported'],
    source: 'imported',
    trust: 'quarantined',
    license: 'MIT',
    hash: hashOf(CSV_EXPORT_SKILL_BODY),
    createdAt: importedAt,
    updatedAt: importedAt,
    content: CSV_EXPORT_SKILL_BODY,
  }
  const imported2: SkillRecord = {
    id: 'a11y-audit',
    name: 'Accessibility Audit',
    description: 'Pre-release dialog accessibility checklist covering focus, live regions, and axe evidence.',
    version: '1.1.0',
    roles: ['frontend-dev', 'reviewer'],
    tags: ['accessibility', 'review', 'imported'],
    source: 'imported',
    trust: 'quarantined',
    license: 'CC-BY-4.0',
    hash: hashOf(A11Y_SKILL_BODY),
    createdAt: importedAt,
    updatedAt: importedAt,
    content: A11Y_SKILL_BODY,
  }
  const user: SkillRecord = {
    id: 'house-style',
    name: 'House Style',
    description: 'Team conventions for naming, UI copy, async states, and test structure.',
    version: '2.0.1',
    roles: ['frontend-dev', 'backend-dev'],
    tags: ['style', 'conventions'],
    source: 'user',
    trust: 'community',
    hash: hashOf(HOUSE_STYLE_BODY),
    createdAt: iso(now - 10 * 86_400_000),
    updatedAt: iso(now - 3 * 86_400_000),
    content: HOUSE_STYLE_BODY,
  }
  return [...builtins, imported1, imported2, user]
}
