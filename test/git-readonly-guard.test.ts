/** Design-stage git policy: read-only git inspection (incl. branch/remote/config/tag/stash/reflog list forms) is allowed; writes and unsafe options are blocked. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bashViolation, executionViolation } from '../src/core/execution-guard.ts'

const ALLOWED = [
  'git status', 'git status --short', 'git status --porcelain=v2 --branch', 'git diff --stat', 'git diff --name-only HEAD~1',
  'git log --oneline -5', 'git log branch', 'git log --grep commit', 'git show --stat branch', 'git rev-parse --abbrev-ref HEAD',
  'git branch', 'git branch --show-current', 'git branch -a', 'git branch -r', 'git branch -vv', 'git branch --list "feat/*"',
  'git branch --contains HEAD', 'git branch --merged main', 'git branch --format="%(refname)"',
  'git remote', 'git remote -v', 'git remote show origin', 'git remote get-url origin',
  'git tag', 'git tag -l "v*"', 'git tag --list v1', 'git tag -n5', 'git tag --contains HEAD',
  'git config --get user.name', 'git config --list', 'git config -l --show-origin', 'git config user.name',
  'git config --global --get user.email', 'git config --file .gitmodules --get-regexp path',
  'git stash list', 'git stash show -p', 'git worktree list', 'git worktree list --porcelain',
  'git reflog', 'git reflog show HEAD', 'git reflog -n 5', 'git reflog -n 5 show HEAD',
  'git ls-remote origin', 'git merge-base HEAD main', 'git for-each-ref', 'git check-ignore node_modules',
  'git notes list', 'git notes show HEAD', 'git submodule status', 'git submodule summary',
  'git -C /tmp status', 'git --no-pager branch -a', 'git --git-dir=.git status', 'git --version', 'git help log',
  'pwd && ls -la && echo "---GIT---" && git status --short 2>&1 | head -40 && echo "---BRANCH---" && git branch -vv 2>&1 | head -20 && echo "---REMOTE---" && git remote -v 2>&1',
]

const BLOCKED = [
  'git branch new-feature', 'git branch -d old', 'git branch -D old', 'git branch --delete old', 'git branch -m a b', 'git branch -M a b',
  'git branch -u origin/main', 'git branch --set-upstream-to=origin/main', 'git branch --unset-upstream', 'git branch -f old HEAD', 'git branch --edit-description', 'git branch -c old new',
  'git remote add origin url', 'git remote remove origin', 'git remote rm origin', 'git remote rename a b', 'git remote set-url origin url', 'git remote set-head origin -a', 'git remote prune origin', 'git remote update',
  'git tag v1.0', 'git tag -d v1.0', 'git tag -a v1 -m msg', 'git tag -s v1 -m msg', 'git tag -f v1',
  'git config user.name "X"', 'git config --global user.name X', 'git config --unset user.name', 'git config --unset-all user.name', 'git config --add safe.directory /x', 'git config --replace-all a b c', 'git config -e', 'git config --edit',
  'git stash', 'git stash push', 'git stash pop', 'git stash apply', 'git stash drop', 'git stash clear', 'git stash branch x',
  'git worktree add ../x', 'git worktree remove ../x', 'git worktree prune',
  'git reflog expire --expire=now --all', 'git reflog delete HEAD@{1}', 'git reflog drop HEAD@{1}',
  'git symbolic-ref HEAD refs/heads/main', 'git symbolic-ref -d HEAD', 'git notes add -m x', 'git notes remove HEAD',
  'git submodule update --init', 'git submodule foreach echo', 'git add .', 'git commit -m x', 'git push', 'git pull', 'git fetch origin',
  'git checkout -- file', 'git switch main', 'git restore file', 'git reset --hard', 'git clean -fd', 'git merge main', 'git rebase main',
  'git cherry-pick abc', 'git apply x.patch', 'git rm file', 'git mv a b', 'git init', 'git clone url', 'git bisect start', 'git gc',
  'git sparse-checkout set x', 'git -c core.pager=sh status', 'git --config-env=x=y status', 'git --exec-path=/tmp status',
  'git diff --output=/tmp/x', 'git log --ext-diff', 'git cat-file --textconv HEAD:file', 'git status --output=/tmp/x',
]

await test('read-only git inspection is allowed at design stages (branch/remote/config/tag/stash/reflog list forms)', () => {
  for (const command of ALLOWED) assert.equal(bashViolation(command), undefined, command)
})

await test('mutating git commands and unsafe global/read options are blocked', () => {
  for (const command of BLOCKED) {
    const problem = bashViolation(command)
    assert.ok(problem !== undefined, 'must block: ' + command)
    assert.match(problem, /git /, command + ' → ' + problem)
  }
})

await test('the failing planning command passes executionViolation for teamlead; git writes stay blocked', () => {
  const command = ALLOWED[ALLOWED.length - 1] ?? ''
  const event = { id: 't1', kind: 'tool_call' as const, at: '2026-12-22T20:36:54.000Z', stage: 'author' as const, roleId: 'teamlead', toolName: 'bash', arguments: JSON.stringify({ command }) }
  assert.equal(executionViolation(event, 'planning', []), undefined)
  assert.match(executionViolation({ ...event, arguments: JSON.stringify({ command: 'git branch -d old' }) }, 'planning', []) ?? '', /git write\/mutating/)
  assert.match(executionViolation({ ...event, arguments: JSON.stringify({ command: 'git remote add origin u' }) }, 'planning', []) ?? '', /git write\/mutating/)
})
