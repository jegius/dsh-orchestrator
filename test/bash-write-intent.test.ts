/** Bash/run_code write-intent attribution: read-only/test vs specific write targets vs broad script writes. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bashWriteIntent, codeMayWrite, traceWriteIntent } from '../src/core/bash-write-intent.ts'

await test('write intent: read-only inspection and test commands are none', () => {
  for (const command of [
    "grep -n 'x' docs/adr/a.md",
    "sed -n '1,20p' docs/design/x.md",
    "awk 'BEGIN{ printf \"a->b: %d\\n\", 1 }'",
    "git status --short && git diff --stat && git log --oneline -3",
    'node --test test/leetcode-2060/*.test.js',
    "node -e 'const b=require(\"./bench.json\"); console.log(b)'",
    'pnpm verify',
    'find docs -name "*.md"',
    'ls docs && cat README.md',
    'git --git-dir .git status',
    'git --git-dir=.git status',
    'git -C repo branch --show-current',
    'git -C repo remote -v',
    'git stash list',
    'git stash show -p',
    'git worktree list',
    'gh issue list',
    'gh repo view',
    'gh api repos/a/b',
    'env',
    'env FOO=bar',
    'command -v git',
  ]) {
    assert.deepEqual(bashWriteIntent(command), { kind: 'none' }, command)
  }
})

await test('write intent: direct path writes resolve targets (redirection, cp/rm/sed -i, cd, variables, git paths)', () => {
  const cases: [string, string[]][] = [
    ['echo hi > docs/adr/x.md', ['docs/adr/x.md']],
    ["sed -i 's/a/b/' docs/adr/x.md", ['docs/adr/x.md']],
    ['cd docs/adr && echo x > y.md', ['docs/adr/y.md']],
    ['D=test-results/q; cp "$D/a" "$D/b"', ['test-results/q/b']],
    ['rm -rf docs/design', ['docs/design']],
    ['mkdir -p docs/design && touch docs/design/x.md', ['docs/design', 'docs/design/x.md']],
    ['git checkout -- docs/adr/a.md', ['docs/adr/a.md']],
    ['git rm docs/adr/old.md', ['docs/adr/old.md']],
  ]
  for (const [command, targets] of cases) {
    const got = bashWriteIntent(command)
    assert.equal(got.kind, 'specific', command)
    if (got.kind === 'specific') assert.deepEqual(got.targets.sort(), targets.sort(), command)
  }
})

await test('write intent: scripts/interpreters/unknown commands and broad git ops are broad; code writes are detected', () => {
  for (const command of [
    "node -e 'require(\"fs\").writeFileSync(\"docs/adr/x.md\", \"x\")'",
    'python3 scripts/gen.py',
    'node scripts/generate.js',
    'node -e "require(\"fs\").mkdirSync(\"docs/adr\", {recursive:true})"',
    'git checkout .',
    'git restore .',
    'git stash push',
    'git worktree add ../x',
    'gh issue create --title x',
    'env node -e 1',
    'command node -e 1',
    'find docs -delete',
    "awk '{print > \"/tmp/x\"}'",
    'rsync -a src/ docs/',
  ]) {
    assert.deepEqual(bashWriteIntent(command), { kind: 'broad' }, command)
  }
  assert.deepEqual(bashWriteIntent('node test-results/leetcode-2060/probe.js | tee test-results/out.txt'), { kind: 'specific', targets: ['test-results/leetcode-2060/probe.js', 'test-results/out.txt'] })
  assert.deepEqual(bashWriteIntent('node test/run.js'), { kind: 'specific', targets: ['test/run.js'] })
  assert.equal(codeMayWrite("await fs.promises.writeFile('docs/x', 'y')"), true)
  assert.equal(codeMayWrite("const b = require('./bench.json'); console.log(b)"), false)
})

await test('traceWriteIntent: bash command, run_code write code, and read-only tools', () => {
  assert.deepEqual(traceWriteIntent({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command: 'echo x > docs/adr/x.md' }) }), { kind: 'specific', targets: ['docs/adr/x.md'] })
  assert.deepEqual(traceWriteIntent({ kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command: 'node --test test/*.test.js' }) }), { kind: 'none' })
  assert.deepEqual(traceWriteIntent({ kind: 'tool_call', toolName: 'run_code', arguments: JSON.stringify({ code: "await fs.promises.writeFile('docs/x', 'y')" }) }), { kind: 'broad' })
  assert.deepEqual(traceWriteIntent({ kind: 'tool_call', toolName: 'run_code', arguments: JSON.stringify({ code: "console.log(require('./bench.json'))" }) }), { kind: 'none' })
  assert.deepEqual(traceWriteIntent({ kind: 'tool_call', toolName: 'read', arguments: JSON.stringify({ file_path: 'docs/x' }) }), { kind: 'none' })
  assert.deepEqual(traceWriteIntent({ kind: 'tool_result', toolName: 'bash', arguments: '{}' }), { kind: 'none' })
})
