/** Root-level repo docs/config permissions: only explicit task scopes, host allowlist, readOnly/custom roles unaffected. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectiveAllowedScopes, isWriteAllowed } from '../src/core/write-guard.ts'

await test('root repo scopes: backend implementation may write explicitly scoped README/LICENSE/package.json/.github/.gitignore/scripts/spikes', () => {
  const allowed = effectiveAllowedScopes({
    roleId: 'backend-dev', stage: 'implementation', hasQa: true,
    taskScopes: ['README.md', 'LICENSE', 'package.json', '.github/workflows/ci.yml', '.gitignore', 'scripts/release.sh', 'spikes/old', 'src/core/x.ts', 'docs/plans/PLAN.md'],
  })
  assert.ok(allowed !== undefined)
  for (const file of ['README.md', 'LICENSE', 'package.json', '.github/workflows/ci.yml', '.gitignore', 'scripts/release.sh', 'spikes/old/w.js', 'src/core/x.ts']) {
    assert.equal(isWriteAllowed(file, allowed), true, file)
  }
  assert.equal(isWriteAllowed('docs/plans/PLAN.md', allowed), false, 'unrelated scopes still do not leak into the role domain')
  assert.equal(isWriteAllowed('src/client/App.tsx', allowed), false, 'backend-dev still cannot edit frontend')
})

await test('root repo scopes: analysis/architecture allow root docs when explicitly scoped, but not root code/config; readOnly/tester/planning rules hold', () => {
  const analyst = effectiveAllowedScopes({
    roleId: 'system-analyst', stage: 'analysis', hasQa: true,
    taskScopes: ['README.md', 'LICENSE', 'ROADMAP.md', '.github/ISSUE_TEMPLATE/bug.md', 'package.json', 'scripts/release.sh', 'spikes/x', 'docs/analysis/a.md'],
  })
  assert.ok(analyst !== undefined)
  assert.equal(isWriteAllowed('README.md', analyst), true)
  assert.equal(isWriteAllowed('LICENSE', analyst), true)
  assert.equal(isWriteAllowed('.github/ISSUE_TEMPLATE/bug.md', analyst), true)
  assert.equal(isWriteAllowed('package.json', analyst), false)
  assert.equal(isWriteAllowed('scripts/release.sh', analyst), false)
  assert.equal(isWriteAllowed('spikes/x/a.js', analyst), false)
  assert.equal(isWriteAllowed('docs/analysis/a.md', analyst), true)
  const teamlead = effectiveAllowedScopes({ roleId: 'teamlead', stage: 'planning', hasQa: true, taskScopes: ['README.md', 'package.json'] })
  assert.ok(teamlead !== undefined)
  assert.equal(isWriteAllowed('README.md', teamlead), true)
  assert.equal(isWriteAllowed('package.json', teamlead), false, 'root config needs a code stage (implementation/fix)')
  const reviewer = effectiveAllowedScopes({ roleId: 'reviewer', stage: 'review', hasQa: true, taskScopes: ['README.md'] })
  assert.deepEqual(reviewer, [], 'reviewers stay read-only')
  const custom = effectiveAllowedScopes({ roleId: 'custom-role', stage: 'implementation', hasQa: true, taskScopes: ['README.md'] })
  assert.equal(custom, undefined, 'custom roles keep prompt-level contract only')
})
