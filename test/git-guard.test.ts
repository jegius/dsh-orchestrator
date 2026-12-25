/** Shared git state is host-owned: agents may inspect git but never mutate branches/WIP/history/refs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gitMutationViolation } from '../src/core/git-guard.ts'

await test('git guard blocks mutating shared-state commands (stash/checkout/switch/reset/clean/restore/commit/push/add/branch/rebase/merge/cherry-pick)', () => {
  for (const command of [
    'git stash', 'git stash pop', 'git checkout -b refactor-g2', 'git checkout main', 'git switch main', 'git reset --hard HEAD',
    'git reset --soft HEAD~1', 'git clean -fd', 'git restore .', 'git commit -m "wip"', 'git push origin HEAD', 'git add -A',
    'git branch refactor-g2', 'git branch -D old', 'git rebase main', 'git merge main', 'git cherry-pick abc123', 'git -C . reset --hard',
  ]) {
    assert.ok(gitMutationViolation(command) !== undefined, 'must block: ' + command)
  }
})

await test('git guard allows read-only inspection and non-git commands; detects mutations inside chains and bash -c', () => {
  for (const command of [
    'git status --short', 'git diff --stat', 'git log --oneline -5', 'git show HEAD:src/core/index.ts', 'git rev-parse HEAD',
    'git branch --show-current', 'git branch --list', 'git ls-files src', 'git grep foo', 'git fetch origin --prune', 'git fetch --dry-run', 'git fetch origin main', 'pnpm typecheck', 'echo "git reset --hard"',
    'cat <<\'EOF\'\ngit stash\nEOF',
  ]) {
    assert.equal(gitMutationViolation(command), undefined, 'must allow: ' + command.replace(/\n/g, '\\n'))
  }
  assert.ok(gitMutationViolation('cd /repo && git stash') !== undefined)
  assert.ok(gitMutationViolation('pnpm typecheck; git reset --hard') !== undefined)
  assert.ok(gitMutationViolation("bash -c 'git checkout -b x'") !== undefined)
  assert.ok(gitMutationViolation('FOO=1 git commit -m x') !== undefined)
  assert.ok(gitMutationViolation('git fetch --upload-pack=evil origin') !== undefined)
  assert.ok(gitMutationViolation('git pull origin main') !== undefined)
  assert.ok(gitMutationViolation('git push origin main') !== undefined)
})
