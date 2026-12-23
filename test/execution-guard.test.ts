/** Design-only execution guard: read-only bash, no run_code/prototypes/oracles during planning/analysis/architecture/lead-review. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { bashViolation, executionViolation } from '../src/core/execution-guard.ts'
import { buildExpertPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { BUILTIN_PLAYBOOKS } from '../src/core/playbooks-catalog.ts'
import { createRun, expandPlaybook, getPlaybook, heuristicRoute } from '../src/core/index.ts'
import { createRoleGuard, type RoleGuard } from '../src/host/role-guard.ts'
import type { AgentTraceEvent } from '../src/core/agent-trace.ts'
import type { RoleConfig } from '../src/core/types.ts'

function bashEvent(command: string): AgentTraceEvent {
  return { kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command }) }
}

function runCodeEvent(): AgentTraceEvent {
  return { kind: 'tool_call', toolName: 'run_code', arguments: '{"code":"console.log(1)"}' }
}

function role(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(item => item.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

await test('bashViolation allows read-only inspection commands', () => {
  const allowed = [
    'ls -la docs/analysis',
    'cat docs/analysis/leetcode-2060-analysis.md',
    'grep -n "node" docs/analysis/leetcode-2060-analysis.md',
    'grep -n "AC\\|O[0-9]\\|R[0-9]" docs/analysis/leetcode-2060-analysis.md',
    'grep -n ">" docs/design/DESIGN.md',
    'echo "a | b > c"',
    'sed -n "1,20p" docs/plans/plan.md',
    'head -20 docs/design/DESIGN.md',
    'wc -l docs/design/DESIGN.md',
    'find docs -name "*.md"',
    'cd docs && ls analysis',
    'git status --porcelain 2>/dev/null | head -20',
    'git diff --stat',
    'git log --oneline -3',
    'pwd',
    'node -e "console.log(1)"',
    'node -e "const fs=require(\'fs\'); console.log(fs.readdirSync(\'docs\').length)"',
    'node --eval="console.log(1)"', 'node --experimental-strip-types -e "console.log(1)"',
    'node --version && node -e 1',
    'echo $(node -e 1)',
    'dsh --version', 'ps aux | grep node',
  ]
  for (const command of allowed) assert.equal(bashViolation(command), undefined, command)
})

await test('bashViolation blocks code execution, prototypes, oracles, tests and shell writes', () => {
  const blocked: [string, RegExp][] = [
    ['node -e "require(\'fs\').writeFileSync(\'/tmp/probe\', \'1\')"', /node/],
    ['node -e "require(\'child_process\').execSync(\'ls\')"', /node/],
    ['node -e "require(\'./src/app.js\')"', /node/],
    ['node -e "import(\'fs\')"', /node/],
    ['node -e "fetch(\'https://example.com\')"', /node/],
    ['node /tmp/probe.js', /node/],
    ['python3 - <<PY\nprint(1)\nPY', /python3/],
    ['npx tsx scratch.ts', /npx/],
    ['pnpm test', /pnpm/],
    ['npm run build', /npm/],
    ['bash -c "node -e 1"', /bash/],
    ['cat probe.js | node', /node/],
    ['echo "x" > /tmp/probe.js', /redirection/],
    ['echo "x" >> docs/design/DESIGN.md', /redirection/],
    ['echo "x" | tee /tmp/probe.js', /redirection/],
    ['sed -i "" "s/a/b/" docs/design/DESIGN.md', /sed -i/],
    ['git commit -m "x"', /git write/],
    ['rm -rf /tmp/probe.js', /rm/],
    ['curl https://example.com', /curl/],
    ['find . -exec node {} ;', /find -exec may only run read-only inspection commands/],
    ['awk "BEGIN{system(\"node -e 1\")}"', /awk/],
    ['echo $(node -e "require(\'fs\').writeFileSync(\'/tmp/x\', \'1\')")', /command substitution/],
  ]
  for (const [command, expected] of blocked) {
    const problem = bashViolation(command)
    assert.ok(problem !== undefined, 'must block: ' + command)
    assert.match(problem, expected, command + ' → ' + problem)
  }
})

await test('bashViolation: mkdir/touch inside allowed scopes and read-only awk are allowed; outside targets and dangerous awk are blocked', () => {
  const scopes = ['docs/design/', 'docs/architecture/', 'docs/adr/']
  const allowed = [
    'mkdir -p docs/design docs/architecture docs/adr && ls docs',
    'mkdir -p docs',
    'touch docs/design/DESIGN.md',
    "awk '{ if (length($0) > 100) print }' docs/plan.md",
    "awk '{print}' docs/analysis/x.md",
    'mkdir -p docs/design && node -e 1', 'mkdir -p /tmp/x',
  ]
  for (const command of allowed) assert.equal(bashViolation(command, scopes), undefined, command)
  const blocked: [string, RegExp, readonly string[] | undefined][] = [
    ['mkdir -p src', /outside the allowed write scopes/, scopes],
    ['mkdir -p docs/../src', /outside the allowed write scopes/, scopes],
    ['mkdir -p /etc/x', /outside the allowed write scopes/, scopes],
    ['mkdir', /needs a target path/, scopes],
    ['touch src/app.js', /outside the allowed write scopes/, scopes],
    ['awk \'BEGIN{system("node -e 1")}\'', /awk program is not read-only/, scopes],
    ['awk \'{print > "/tmp/x"}\' docs/plan.md', /awk program is not read-only/, scopes],
    ['awk -f script.awk docs/plan.md', /awk program is not read-only/, scopes],
    ['mkdir -p docs/design && python3 -c 1', /not in the read-only allowlist/, scopes],
    ['mkdir -p docs/design', /none configured/, undefined],
  ]
  for (const [command, expected, allowedScopes] of blocked) {
    const problem = bashViolation(command, allowedScopes)
    assert.ok(problem !== undefined, 'must block: ' + command)
    assert.match(problem, expected, command + ' → ' + problem)
  }
})

await test('bashViolation: scoped heredoc/redirection/tee/sed -i doc writes are allowed; writes outside scopes are blocked', () => {
  const scopes = ['docs/design/', 'docs/architecture/', 'docs/adr/']
  const allowed = [
    "cat > docs/design/leetcode-2060-design-v1-superseded.md <<'EOF'\n# Superseded artifact\nconst x = `code`; if (a > b) {}\nEOF",
    'cat >> docs/architecture/notes.md <<EOF\nmore notes\nEOF',
    'echo "# Title" > docs/design/new.md',
    'echo "more" >> docs/design/new.md',
    'printf "x\\n" > docs/design/p.md',
    'printf "x\\n" | tee docs/design/t.md',
    'sed -i "" "s/a/b/" docs/design/x.md',
    "sed -i 's/a/b/' docs/architecture/x.md",
    'cat > docs/design/x.md <<EOF\n$(node -e 1) and `x` in a heredoc body are content\nEOF',
    'cp leetcode-2060/DESIGN.md docs/design/old-design.md',
    'mv docs/design/a.md docs/design/b.md',
    'rm docs/design/old.md',
    'cp -r docs/design/a docs/design/b',
    'cp docs/design/a.md /tmp/plan.backup 2>/dev/null',
    'cp docs/design/a.md /tmp/plan.backup 2>/dev/null && ls /tmp/plan.backup',
    'cp -r docs/design/a /tmp/design-backup 2>/dev/null',
    'find docs/design docs/architecture -type f -exec ls -la {} \\; ; echo ---; ls docs',
    'find docs -name "*.md" -exec wc -l {} +',
    'find docs -type f -exec grep -n "draft" {} \\;',
    'ls docs/adr docs/architecture docs/design 2>&1; ls leetcode-2060/final 2>&1',
    'find docs -type f 2>&1 | head -20',
    'node --version',
    'node -v',
    'npm --version',
    'python3 --version',
    'command -v node',
    'for f in docs/design/leetcode-2060-design.md docs/adr/0001-digit-surplus-dp.md; do echo "== $f"; grep -oE \']\\(([^)]+)\\)\' "$f" | sed -E \'s/^\]\\(|\\)$//g\' | sort -u | while read -r p; do d=$(dirname "$f"); [ -e "$d/$p" ] && echo "ok $p" || echo "MISSING $p"; done; done',
    'echo "today: $(date)"',
    'x=$(dirname docs/design/x.md); echo "$x"',
    'if [ -d docs/design ]; then ls docs/design; fi',
    'for f in docs/design/*.md; do wc -l "$f"; done',
    'while read -r p; do echo "$p"; done < docs/design/x.md',
  ]
  for (const command of allowed) assert.equal(bashViolation(command, scopes), undefined, command)
  const blocked: [string, RegExp][] = [
    ["cat > src/x.js <<'EOF'\nconst x = 1\nEOF", /redirection writes outside/],
    ['echo x > /tmp/x.js', /redirection writes outside/],
    ['printf x | tee /tmp/x.js', /redirection\/tee writes outside/],
    ['sed -i "" "s/a/b/" src/x.js', /sed -i needs a doc path/],
    ['sed -i "" "s/a/b/" /tmp/x.js', /sed -i target .*outside the allowed write scopes/],
    ["cat > docs/design/x.md <<'EOF'\nEOF\n$(node -e \"require('fs').writeFileSync('/tmp/x','1')\")", /command substitution/],
    ['cp docs/design/a.md src/a.md', /cp target .*outside the allowed write scopes/],
    ['cp src/app.ts /etc/x.js 2>/dev/null', /cp target .*outside the allowed write scopes/],
    ['mv leetcode-2060/DESIGN.md docs/design/x.md', /mv target .*outside the allowed write scopes/],
    ['rm src/x.js', /rm target .*outside the allowed write scopes/],
    ['rm docs', /rm target .*outside the allowed write scopes/],
    ['find . -exec node -e 1 {} \\;', /find -exec may only run read-only inspection commands/],
    ['find . -exec rm {} \\;', /find -exec may only run read-only inspection commands/],
    ['find . -exec sh -c "node -e 1" {} \\;', /find -exec may only run read-only inspection commands/],
    ['find docs -delete', /find -delete writes files/],
    ['find docs -exec awk \'BEGIN{system(\"x\")}\' {} \\;', /awk program is not read-only/],
    ['node -e "require(\'fs\').writeFileSync(\'/tmp/x\', \'1\')"', /command "node" is not in the read-only allowlist/],
    ['node server/server.js', /command "node" is not in the read-only allowlist/],
    ['npm test', /command "npm" is not in the read-only allowlist/],
    ['dsh run --help', /command "dsh" is not in the read-only allowlist/],
    ['for f in docs; do node -e "require(\'fs\').writeFileSync(\'/tmp/x\', \'1\')"; done', /command "node" is not in the read-only allowlist/],
    ['d=$(node -e "require(\'fs\').writeFileSync(\'/tmp/x\', \'1\')"); echo "$d"', /command substitution executes code/],
    ['echo \`node -e "require(\'fs\').writeFileSync(\'/tmp/x\', \'1\')"\`', /command substitution executes code/],
    ['while read -r p; do sh -c "node -e 1"; done', /command "sh" is not in the read-only allowlist/],
    ['if node -e "require(\'fs\').writeFileSync(\'/tmp/x\', \'1\')"; then echo ok; fi', /command "node" is not in the read-only allowlist/],
    ['cat <(node /tmp/probe.js)', /process substitution executes code/], ['cat >(tee /tmp/probe.js)', /process substitution writes files/],
    ['for f in docs; do echo $(python3 -c 1); done', /command substitution executes code/],
  ]
  for (const [command, expected] of blocked) {
    const problem = bashViolation(command, scopes)
    assert.ok(problem !== undefined, 'must block: ' + command)
    assert.match(problem, expected, command + ' → ' + problem)
  }
})

await test('executionViolation applies only to design-only stages and blocks run_code/bash there', () => {
  for (const stage of ['planning', 'analysis', 'architecture', 'lead_review']) {
    assert.match(executionViolation(runCodeEvent(), stage) ?? '', /run_code/, stage)
    assert.match(executionViolation(bashEvent('node -e "require(\'fs\').writeFileSync(\'/tmp/x\', \'1\')"'), stage) ?? '', /not allowed/, stage)
    assert.equal(executionViolation(bashEvent('node -e "console.log(1)"'), stage), undefined, stage + ' read-only inline node')
    assert.equal(executionViolation(bashEvent('grep -n "node" docs/x.md'), stage), undefined, stage + ' read-only grep')
  }
  for (const stage of ['implementation', 'fix', 'testing', 'regression', 'rootcause', 'answer']) {
    assert.equal(executionViolation(runCodeEvent(), stage), undefined, stage + ' may run code')
    assert.equal(executionViolation(bashEvent('node -e "console.log(1)"'), stage), undefined, stage + ' may run node')
  }
  assert.equal(executionViolation({ kind: 'tool_result', toolName: 'bash', arguments: '{"command":"node -e 1"}' }, 'architecture'), undefined, 'results are not calls')
})

async function workspace(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-exec-guard-'))
  await mkdir(path.join(root, 'docs', 'architecture'), { recursive: true })
  await mkdir(path.join(root, 'src'), { recursive: true })
  await writeFile(path.join(root, 'src', 'app.js'), '// code\n')
  return root
}

function guardFor(roleId: string, stage: string, taskScopes: string[], cwd: string): RoleGuard {
  return createRoleGuard({ roleId, stage, taskScopes, hasQa: true, cwd, enabled: true })
}

await test('role guard: architect/analyst bash execution or run_code aborts immediately; read-only grep passes', async () => {
  const root = await workspace()
  try {
    const architect = guardFor('solution-architect', 'architecture', ['docs/architecture/'], root)
    architect.onTrace(bashEvent('node -e "require(\'fs\').writeFileSync(\'/tmp/out\', \'1\')"'))
    assert.equal(architect.signal.aborted, true, 'architect node write script is aborted')
    const reason: unknown = architect.signal.reason
    assert.ok(reason instanceof Error)
    assert.match(reason.message, /role boundary violation: solution-architect at stage architecture — bash was not allowed \(command "node" is not in the read-only allowlist/)
    const analyst = guardFor('system-analyst', 'analysis', ['docs/analysis/'], root)
    analyst.onTrace(runCodeEvent())
    assert.equal(analyst.signal.aborted, true, 'analyst run_code is aborted')
    assert.match(analyst.signal.reason instanceof Error ? analyst.signal.reason.message : '', /role boundary violation: system-analyst at stage analysis — code execution via run_code is blocked/)
    const reader = guardFor('solution-architect', 'architecture', ['docs/architecture/'], root)
    reader.onTrace(bashEvent('grep -n "algorithm" docs/architecture/design.md'))
    assert.equal(reader.signal.aborted, false, 'read-only grep is fine')
    reader.onTrace({ kind: 'tool_call', toolName: 'read', arguments: '{"file_path":"docs/analysis/x.md"}' })
    assert.equal(reader.signal.aborted, false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('role guard: design-only stages cannot write /tmp scratch; developers still may; docs writes are allowed', async () => {
  const root = await workspace()
  try {
    const architect = guardFor('solution-architect', 'architecture', ['docs/architecture/'], root)
    const before = architect.snapshot()
    await writeFile(path.join(root, 'docs', 'architecture', 'DESIGN.md'), '# Design\n')
    architect.assertClean(before)
    const scratch = guardFor('solution-architect', 'architecture', ['docs/architecture/'], root)
    scratch.onTrace({ kind: 'tool_call', toolName: 'write', arguments: JSON.stringify({ file_path: path.join(tmpdir(), 'architect-probe.js') }) })
    assert.equal(scratch.signal.aborted, true, 'architect /tmp probe is blocked')
    assert.match(scratch.signal.reason instanceof Error ? scratch.signal.reason.message : '', /outside its allowed scope|outside working directory/)
    const dev = guardFor('backend-dev', 'implementation', ['src/'], root)
    dev.onTrace({ kind: 'tool_call', toolName: 'write', arguments: JSON.stringify({ file_path: path.join(tmpdir(), 'dev-scratch.js') }) })
    assert.equal(dev.signal.aborted, false, 'developer tmp scratch is allowed')
    dev.onTrace(bashEvent('node -e "console.log(1)"'))
    assert.equal(dev.signal.aborted, false, 'developer may run code')
    const teamlead = guardFor('teamlead', 'lead_review', ['docs/reviews/'], root)
    teamlead.onTrace(bashEvent('git status --porcelain 2>/dev/null'))
    assert.equal(teamlead.signal.aborted, false, 'teamlead read-only git status is allowed')
    const committing = guardFor('teamlead', 'lead_review', ['docs/reviews/'], root)
    committing.onTrace(bashEvent('git commit -m "review"'))
    assert.equal(committing.signal.aborted, true, 'teamlead git commit is blocked at lead-review')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('prompts: architecture/analysis require paper design and forbid execution; implementation is not restricted', () => {
  const playbook = getPlaybook('coding')
  if (playbook === undefined) throw new Error('missing coding playbook')
  const request = 'Implement a rate limiter for the public API'
  const route = heuristicRoute(request, { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] as never[] }, { playbookId: 'coding' })
  const run = createRun({ id: 'run-exec', request, mode: 'demo', demo: true, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 } })
  const arch = run.tasks.find(task => task.key === 'architecture')
  const analysis = run.tasks.find(task => task.key === 'analysis')
  const impl = run.tasks.find(task => task.key === 'impl-backend')
  if (arch === undefined || analysis === undefined || impl === undefined) throw new Error('missing chain tasks')
  const archPrompt = buildExpertPrompt({ run, task: arch, role: role('solution-architect'), skills: [] })
  assert.match(archPrompt, /Execution guard: bash is READ-ONLY inspection at this stage/)
  assert.match(archPrompt, /no runnable prototypes, brute-force oracles, experiments or verification loops/)
  assert.match(archPrompt, /Produce the architecture\/design for the developer only/)
  assert.match(archPrompt, /developer implements and proves it; QA validates it/i)
  const analysisPrompt = buildExpertPrompt({ run, task: analysis, role: role('system-analyst'), skills: [] })
  assert.match(analysisPrompt, /bash is limited to read-only inspection and scoped doc writes/)
  assert.match(analysisPrompt, /Record open questions and risks instead of experimenting/)
  const implPrompt = buildExpertPrompt({ run, task: impl, role: role('backend-dev'), skills: [] })
  assert.doesNotMatch(implPrompt, /Execution guard: bash is READ-ONLY/)
  assert.match(implPrompt, /Allowed file writes \(hard guard\): server\//)
})

await test('bashViolation: pure shell arithmetic expansion is allowed at design stage; command substitution inside arithmetic stays blocked', () => {
  const scopes = ['docs/design/', 'docs/adr/']
  for (const command of ['echo $((41*41*1999))', 'printf "%d\n" $((41*41*1999))', 'echo $((41*41*1999)) $(((41*41*1999+31)//32*4))', 'echo $((1+2*3-4/2))']) {
    assert.equal(bashViolation(command, scopes), undefined, command)
  }
  for (const command of ['echo $(( $(node -e 1) ))', 'echo $((a[$(node -e 1)]))', 'echo $((a+b))']) {
    assert.match(bashViolation(command, scopes) ?? '', /command substitution executes code|not in the read-only allowlist/, command)
  }
  assert.match(bashViolation('python3 -c "print(1)"', scopes) ?? '', /python3.*not in the read-only allowlist.*echo \$\(\(/)
})
