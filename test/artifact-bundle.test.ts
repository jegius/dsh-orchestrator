/** Artifact directory bundle: README + task docs + sources + copied workspace files + safe reads. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { ensureArtifactBundle, readBundleFile, type ArtifactBundle } from '../src/host/artifact-bundle.ts'
import type { Run, Task } from '../src/core/types.ts'

const STAMP = '2026-12-20T00:00:00.000Z'

function baseTask(): Pick<Task, 'runId' | 'skillIds' | 'acceptanceCriteria' | 'writeScopes' | 'review' | 'attempts' | 'reviewRound' | 'createdAt' | 'updatedAt'> {
  return { runId: 'run-bundle', skillIds: [], acceptanceCriteria: [], writeScopes: [], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] }, attempts: 1, reviewRound: 1, createdAt: STAMP, updatedAt: STAMP }
}

function fixture(cwd: string): Run {
  const research: Task = {
    ...baseTask(), id: 't1', key: 'research', title: 'Gather evidence', description: '', roleId: 'researcher', stage: 'research', status: 'done', dependsOn: [],
    artifact: {
      summary: 'Evidence collected.',
      content: '# Evidence\n\nClosures keep a reference to the outer scope.',
      links: ['https://developer.mozilla.org/en-US/docs/Web/JavaScript/Closures'],
      evidence: [{ kind: 'url', label: 'MDN', value: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Closures' }],
    },
    reviews: [{ id: 'r1', taskId: 't1', round: 1, reviewerRoleId: 'researcher-reviewer', verdict: 'pass', summary: 'Sources verified.', findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP }],
  }
  const synthesis: Task = {
    ...baseTask(), id: 't2', key: 'synthesis', title: 'Write the article', description: '', roleId: 'researcher', stage: 'synthesis', status: 'done', dependsOn: ['t1'],
    artifact: {
      summary: 'Deep article.',
      content: '# Замыкания в JavaScript\n\nПодробная статья…',
      files: ['src/demo.js', 'README.md'],
      evidence: [{ kind: 'command', label: 'node demo', value: 'OK', passed: true }],
    },
    reviews: [{ id: 'r2', taskId: 't2', round: 1, reviewerRoleId: 'researcher-reviewer', verdict: 'pass', summary: 'Every term defined.', findings: [{ id: 'f1', severity: 'minor', category: 'style', title: 'Add example', evidence: 'section 2' }], checks: [], criteria: [], source: 'dsh', createdAt: STAMP }],
  }
  return {
    id: 'run-bundle', request: 'Замыкания в JavaScript — простыми словами', cwd, mode: 'live', demo: false, status: 'completed', playbookId: 'research',
    routing: { source: 'heuristic', playbookId: 'research', roleIds: ['researcher', 'researcher-reviewer'], skillIds: ['research'], reviewDepth: 'strict' },
    tasks: [research, synthesis], counters: { revisions: 0, tasksTotal: 2, tasksDone: 2 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    finalReview: { required: true, reviewerRoleId: 'researcher-reviewer', skillIds: ['review-core', 'review-research'], maxRevisions: 1 },
    artifact: { summary: 'Deep article.', content: '# Замыкания в JavaScript\n\n## Введение\n\nПодробная разжёвывающая статья…\n', links: ['https://javascript.info/closure'] },
    createdAt: STAMP, updatedAt: STAMP, revision: 4, eventSeq: 0, events: [],
  }
}

async function makeEnv(): Promise<{ rootDir: string; cwd: string }> {
  const rootDir = await mkdtemp(path.join(tmpdir(), 'orch-bundle-state-'))
  const cwd = await mkdtemp(path.join(tmpdir(), 'orch-bundle-cwd-'))
  await mkdir(path.join(cwd, 'src'), { recursive: true })
  await writeFile(path.join(cwd, 'src/demo.js'), 'function outer() { let x = 1; return () => x }\n', 'utf8')
  return { rootDir, cwd }
}

async function assertBundle(bundle: ArtifactBundle): Promise<void> {
  assert.equal(bundle.mainFile, 'README.md')
  assert.equal(bundle.rootName, 'run-bundle')
  assert.ok(bundle.tree.some(node => node.kind === 'dir' && node.name === 'tasks'))
  assert.deepEqual([...bundle.files].sort(), ['README.md', 'files/src/demo.js', 'sources.md', 'tasks/01-research.md', 'tasks/02-synthesis.md'].sort())
  assert.match(await readFile(path.join(bundle.root, 'README.md'), 'utf8'), /Подробная разжёвывающая статья/)
  const researchDoc = await readFile(path.join(bundle.root, 'tasks/01-research.md'), 'utf8')
  assert.match(researchDoc, /Gather evidence/)
  assert.match(researchDoc, /developer\.mozilla\.org/)
  assert.match(researchDoc, /Review round 1 — pass \(researcher-reviewer\)/)
  assert.match(await readFile(path.join(bundle.root, 'sources.md'), 'utf8'), /javascript\.info\/closure/)
  assert.match(await readFile(path.join(bundle.root, 'tasks/02-synthesis.md'), 'utf8'), /Add example/)
  assert.match(await readFile(path.join(bundle.root, 'files/src/demo.js'), 'utf8'), /function outer/)
  const readme = await readBundleFile(bundle)
  assert.equal(readme.ok && readme.file.rel, 'README.md')
  assert.equal(readme.ok && readme.file.kind, 'readme')
  const taskRead = await readBundleFile(bundle, 'tasks/02-synthesis.md')
  assert.equal(taskRead.ok && taskRead.file.kind, 'file')
  assert.match(taskRead.ok ? taskRead.file.content : '', /Write the article/)
  assert.deepEqual(await readBundleFile(bundle, 'nope.md'), { ok: false, reason: 'not_found' })
  const traversal = await readBundleFile(bundle, '../run.json')
  assert.equal(traversal.ok, false)
}

await test('artifact bundle materializes a directory: README, task docs, sources and copied related files', async () => {
  const { rootDir, cwd } = await makeEnv()
  try {
    const bundle = await ensureArtifactBundle(rootDir, fixture(cwd))
    await assertBundle(bundle)
  } finally {
    await rm(rootDir, { recursive: true, force: true })
    await rm(cwd, { recursive: true, force: true })
  }
})

await test('artifact bundle preserves expert deliverables/ while rebuilding generated files', async () => {
  const { rootDir, cwd } = await makeEnv()
  try {
    const first = await ensureArtifactBundle(rootDir, fixture(cwd))
    await mkdir(path.join(first.root, 'deliverables/synthesis'), { recursive: true })
    await writeFile(path.join(first.root, 'deliverables/synthesis/glossary.md'), '# Glossary\n', 'utf8')
    const second = await ensureArtifactBundle(rootDir, fixture(cwd))
    assert.ok(second.files.includes('deliverables/synthesis/glossary.md'), 'expert-written deliverable stays in the bundle')
    assert.match(await readFile(path.join(second.root, 'deliverables/synthesis/glossary.md'), 'utf8'), /Glossary/)
    const deliverable = await readBundleFile(second, 'deliverables/synthesis/glossary.md')
    assert.equal(deliverable.ok, true)
  } finally {
    await rm(rootDir, { recursive: true, force: true })
    await rm(cwd, { recursive: true, force: true })
  }
})
