/** Artifact view modes: Markdown viewer for .md, code output for simple function tasks, project hierarchy+code for big tasks. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ArtifactReadResponse } from '../src/core/protocol.ts'
import type { Run, Task } from '../src/core/types.ts'
import { ArtifactFileView } from '../src/client/ArtifactFileView.tsx'
import { ArtifactEditor } from '../src/client/ArtifactEditor.tsx'
import { classifyArtifact, defaultFileFor, isCodeFile, isMarkdownFile, isTestPath, sourcePathOf, taskBundleFiles } from '../src/client/artifact-kinds.ts'
import { artifactViewerCopy } from '../src/client/artifact-viewer-strings.ts'
import { createTranslator } from '../src/client/strings.ts'

const STAMP = '2026-12-21T20:00:00.000Z'
const t = createTranslator('ru')

function run(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run-view', request: 'Ship it', mode: 'live', demo: false, status: 'completed', playbookId: 'coding',
    routing: { source: 'user', playbookId: 'coding', roleIds: ['teamlead', 'backend-dev', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [], finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: [], maxRevisions: 1 },
    counters: { revisions: 0, tasksTotal: 0, tasksDone: 0 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: STAMP, updatedAt: STAMP, revision: 1, eventSeq: 0, events: [], ...overrides,
  }
}

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: 't-impl', runId: 'run-view', key: 'impl-backend', title: 'Implement solution', description: '', roleId: 'backend-dev', stage: 'implementation', status: 'done', dependsOn: [],
    skillIds: [], acceptanceCriteria: ['c1'], writeScopes: ['server/'], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1, reviewRound: 1, reviews: [], createdAt: STAMP, updatedAt: STAMP, ...overrides,
  }
}

const SIMPLE_FILES = ['README.md', 'tasks/01-impl-backend.md', 'files/server/leetcode-2060/solution.js', 'files/server/leetcode-2060/HANDOFF.md', 'files/scripts/validate.mjs', 'files/test/leetcode-2060/oracle.js', 'files/test/leetcode-2060/contract.test.js']
const PROJECT_FILES = ['README.md', 'tasks/03-fix.md', 'files/apps/api/src/billing/report.ts', 'files/apps/api/test/billing.report.test.ts', 'files/package.json']

await test('classify: simple function task -> code (tests do not turn it into a project); bugfix/new project -> project; docs only -> docs', () => {
  const simple = classifyArtifact(SIMPLE_FILES, run())
  assert.equal(simple.mode, 'code')
  assert.deepEqual(simple.deliverableCode, ['server/leetcode-2060/solution.js'], 'tests and tooling scripts do not count as the deliverable')
  assert.ok(simple.testCode.length === 2)
  assert.equal(defaultFileFor('code', SIMPLE_FILES, simple), 'files/server/leetcode-2060/solution.js')
  assert.equal(isMarkdownFile('README.md'), true)
  assert.equal(isMarkdownFile('files/server/solution.js'), false)
  assert.equal(isCodeFile('files/server/solution.js'), true)
  assert.equal(isCodeFile('files/package.json'), false)
  assert.equal(isTestPath('files/test/oracle.js'), true)
  assert.equal(isTestPath('files/apps/api/test/billing.report.test.ts'), true)
  assert.equal(isTestPath('files/apps/api/src/billing/report.ts'), false)

  const project = classifyArtifact(PROJECT_FILES, run({ playbookId: 'bugfix' }))
  assert.equal(project.mode, 'project')
  assert.ok(project.manifestFiles.includes('package.json'))
  assert.equal(defaultFileFor('project', PROJECT_FILES, project), 'files/apps/api/src/billing/report.ts')

  // Multiple deliverable files without manifest/PR still mean a new project (not a one-function task).
  const multi = classifyArtifact(['files/src/a.js', 'files/src/b.js'], run())
  assert.equal(multi.mode, 'project')

  const docs = classifyArtifact(['README.md', 'tasks/01-analysis.md', 'sources.md'], run())
  assert.equal(docs.mode, 'docs')
  assert.equal(defaultFileFor('docs', ['README.md', 'tasks/01-analysis.md'], docs), 'README.md')

  // PR delivery marks an existing project even when the artifact lists one changed source file.
  const prRun = run({ playbookId: 'coding', delivery: { humanGate: true, prs: [{ id: 'PR-01', runId: 'run-view', taskId: 't-impl', taskKey: 'impl-backend', roleId: 'backend-dev', stage: 'implementation', part: 1, parts: 1, title: 'Fix', branch: 'b', baseBranch: 'main', baseCommit: 'a'.repeat(40), commit: 'b'.repeat(40), files: [], changedLines: 1, diff: '', summary: '', status: 'ready_for_merge', createdAt: STAMP }] } })
  assert.equal(classifyArtifact(['files/apps/api/src/billing/report.ts'], prRun).mode, 'project')
  assert.equal(sourcePathOf('files/server/solution.js'), 'server/solution.js')
})

await test('taskBundleFiles: bundle files are mapped to a task by write scope and explicit artifact files', () => {
  const files = taskBundleFiles(SIMPLE_FILES, task())
  assert.ok(files.includes('files/server/leetcode-2060/solution.js'))
  assert.ok(files.includes('files/server/leetcode-2060/HANDOFF.md'))
  assert.ok(!files.includes('files/test/leetcode-2060/oracle.js'), 'test files outside the task scope stay with the QA task')
  const qa = task({ id: 't-qa', key: 'tests', roleId: 'tester', stage: 'testing', writeScopes: ['test/'], artifact: { summary: 'QA', content: '# QA', files: ['test/leetcode-2060/oracle.js'] } })
  const qaFiles = taskBundleFiles(SIMPLE_FILES, qa)
  assert.ok(qaFiles.includes('files/test/leetcode-2060/oracle.js'))
  assert.ok(qaFiles.includes('files/test/leetcode-2060/contract.test.js'))
})

await test('ArtifactFileView: Markdown renders through the Markdown viewer; code renders highlighted with copy; plain text stays raw', () => {
  const md = renderToStaticMarkup(createElement(ArtifactFileView, { file: 'README.md', content: '# Итог\n\n**Готово** и [ссылка](https://example.com).\n\n- пункт', lang: 'ru', t }))
  assert.match(md, /data-file-kind="markdown"/)
  assert.match(md, /orch-artifact-markdown/)
  assert.match(md, /orch-md-heading/)
  assert.match(md, /<strong><span>Готово<\/span><\/strong>/)
  assert.match(md, /<a href="https:\/\/example.com"/)
  assert.doesNotMatch(md, /orch-art-line/, 'markdown is not rendered as a raw line reader')
  const code = renderToStaticMarkup(createElement(ArtifactFileView, { file: 'files/server/solution.js', content: 'function solve(x) { return x + 1 }\nmodule.exports = { solve }', lang: 'ru', t }))
  assert.match(code, /data-file-kind="code"/)
  assert.match(code, /orch-code-idea/)
  assert.match(code, /data-lang="(?:js|ts)"/)
  assert.match(code, /Вывод кода/)
  assert.match(code, /Копировать/)
  const plain = renderToStaticMarkup(createElement(ArtifactFileView, { file: 'data/input.txt', content: 'a < b & c', lang: 'ru', t }))
  assert.match(plain, /data-file-kind="text"/)
  assert.match(plain, /a &lt; b &amp; c/)
})

function readOf(file: string, content: string): ArtifactReadResponse {
  return { runId: 'run-view', title: file, kind: 'file', file, content, truncated: false, files: [file], revisions: [], root: '/tmp/artifact', rootName: 'run-view', mainFile: 'README.md', tree: [] }
}

const composer = { selection: null, anchor: null, commentText: '', commentError: null, comments: [], textareaRef: { current: null }, onSelect: () => undefined, onBeginComment: () => undefined, onCancelAnchor: () => undefined, onCommentTextChange: () => undefined, onAddComment: () => undefined, onRemoveComment: () => undefined }

await test('ArtifactEditor: code mode renders the highlighted code output; README renders Markdown; both carry the mode marker and no raw line reader', () => {
  const props = { t, copy: artifactViewerCopy('ru'), workspace: { root: '/tmp/artifact', rootName: 'run-view', mainFile: 'README.md', files: SIMPLE_FILES, tree: [] }, activeFile: 'files/server/leetcode-2060/solution.js', tabs: ['files/server/leetcode-2060/solution.js'], loading: false, loadError: null, editable: true, sending: false, composer, onOpenFile: () => undefined, onCloseTab: () => undefined, onDropArtifact: () => undefined, onRetry: () => undefined }
  const code = renderToStaticMarkup(createElement(ArtifactEditor, { ...props, lang: 'ru', mode: 'code', read: readOf('files/server/leetcode-2060/solution.js', 'function solve() { return 42 }') }))
  assert.match(code, /data-artifact-mode="code"/)
  assert.match(code, /orch-artifact-code/)
  assert.match(code, /orch-code-idea/)
  assert.match(code, /Код решения/)
  assert.doesNotMatch(code, /orch-art-line/)
  const md = renderToStaticMarkup(createElement(ArtifactEditor, { ...props, lang: 'ru', mode: 'project', activeFile: 'README.md', tabs: ['README.md'], read: readOf('README.md', '# Отчёт\n\nВсё **готово**.') }))
  assert.match(md, /data-artifact-mode="project"/)
  assert.match(md, /orch-artifact-markdown/)
  assert.match(md, /orch-md-heading/)
  assert.match(md, /Проект: файлы и код/)
  assert.doesNotMatch(md, /orch-art-line/)
})
