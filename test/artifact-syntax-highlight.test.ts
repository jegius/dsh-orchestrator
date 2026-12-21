/** Artifact syntax highlighting: broader language coverage, path hints, config/manifest files and code-first default file. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ArtifactReadResponse } from '../src/core/protocol.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'
import { ArtifactEditor } from '../src/client/ArtifactEditor.tsx'
import { ArtifactFileView } from '../src/client/ArtifactFileView.tsx'
import { artifactLanguageFor, isHighlightedArtifactFile } from '../src/client/artifact-language.ts'
import { artifactViewerCopy } from '../src/client/artifact-viewer-strings.ts'
import { createTranslator } from '../src/client/strings.ts'
import { detectLanguage, highlightCode, languageFromPath, normaliseLanguage } from '../src/client/trace-highlight.ts'
import { defaultArtifactFile } from '../src/core/artifact-kinds.ts'
import { readArtifactOp } from '../src/host/artifact-ops.ts'
import type { StateStore } from '../src/host/store.ts'

const t = createTranslator('ru')
const composer = { selection: null, anchor: null, commentText: '', commentError: null, comments: [], textareaRef: { current: null }, onSelect: () => undefined, onBeginComment: () => undefined, onCancelAnchor: () => undefined, onCommentTextChange: () => undefined, onAddComment: () => undefined, onRemoveComment: () => undefined }

function kinds(code: string, language: Parameters<typeof highlightCode>[1]): string[] {
  return highlightCode(code, language).map(token => token.kind)
}

function has(kindsList: readonly string[], kind: string): boolean {
  return kindsList.includes(kind)
}

function readOf(file: string, content: string): ArtifactReadResponse {
  return { runId: 'run-view', title: file, kind: 'file', file, content, truncated: false, files: [file], revisions: [], root: '/tmp/artifact', rootName: 'run-view', mainFile: 'README.md', tree: [] }
}

await test('highlighter: Go, Java, C/C++, Rust, Ruby, PHP, SQL, YAML, TOML, XML, Dockerfile and Makefile get keywords, comments, strings and keys', () => {
  assert.ok(has(kinds('package main\n// note\nfunc main() { x := 1 }', 'go'), 'kw'))
  assert.ok(has(kinds('package main\n// note\nfunc main() {}', 'go'), 'com'))
  assert.ok(has(kinds('public class App { String name = "x"; // note\n}', 'java'), 'str'))
  assert.ok(has(kinds('fn main() { let mut x = 1; // note\n}', 'rust'), 'com'))
  assert.ok(has(kinds('#include <stdio.h>\nint main() { return 0; }', 'c'), 'kw'))
  assert.ok(has(kinds('def hello(name)\n  puts "hi" # note\nend', 'ruby'), 'com'))
  assert.ok(has(kinds('<?php function f($x) { return $x; }', 'php'), 'kw'))
  assert.ok(has(kinds('-- note\nSELECT id, name FROM users WHERE id = 1;', 'sql'), 'kw'))
  assert.ok(has(kinds('-- note\nSELECT id FROM users;', 'sql'), 'com'))
  assert.ok(has(kinds('# note\nname: app\ntimeout: 30\nenabled: true', 'yaml'), 'key'))
  assert.ok(has(kinds('name: app\ntimeout: 30', 'yaml'), 'num'))
  assert.ok(has(kinds('[server]\nport = 8080\n# note', 'toml'), 'com'))
  assert.ok(has(kinds('[server]\nport = 8080', 'toml'), 'key'))
  assert.ok(has(kinds('<root id="1"><item>Text</item></root>', 'xml'), 'tag'))
  assert.ok(has(kinds('FROM node:20\n# note\nRUN npm ci', 'dockerfile'), 'kw'))
  assert.ok(has(kinds('build:\n\tgo build ./...', 'makefile'), 'key'))
})

await test('language hints: extensions, aliases and unlabeled detection cover the new artifact languages', () => {
  assert.equal(languageFromPath('main.go'), 'go')
  assert.equal(languageFromPath('app/Service.java'), 'java')
  assert.equal(languageFromPath('src/lib.rs'), 'rust')
  assert.equal(languageFromPath('db/schema.sql'), 'sql')
  assert.equal(languageFromPath('config/app.yml'), 'yaml')
  assert.equal(languageFromPath('Cargo.toml'), 'toml')
  assert.equal(languageFromPath('pom.xml'), 'xml')
  assert.equal(languageFromPath('Dockerfile'), undefined)
  assert.equal(normaliseLanguage('golang'), 'go')
  assert.equal(normaliseLanguage('c++'), 'cpp')
  assert.equal(normaliseLanguage('c#'), 'csharp')
  assert.equal(normaliseLanguage('docker'), 'dockerfile')
  assert.equal(detectLanguage('package main\n\nfunc main() {}'), 'go')
  assert.equal(detectLanguage('SELECT id, name FROM users WHERE id = 1;'), 'sql')
  assert.equal(detectLanguage('server:\n  port: 8080\n  enabled: true'), 'yaml')
  assert.equal(detectLanguage('[server]\nport = 8080'), 'toml')
  assert.equal(detectLanguage('FROM node:20\nRUN npm ci'), 'dockerfile')
  assert.equal(detectLanguage('public class App { public static void main(String[] a) {} }'), 'java')
  assert.equal(detectLanguage('fn main() { let mut x = 1; }'), 'rust')
  assert.equal(detectLanguage('def hello\n  puts "hi"\nend'), 'ruby')
  assert.equal(detectLanguage('const total = items.reduce((sum, item) => sum + item, 0)'), 'ts')
  assert.equal(detectLanguage('a { color: red; padding: 4px; }'), 'css')
})

await test('artifact-language: manifests/configs are highlighted by filename and follow the code viewer', () => {
  assert.equal(artifactLanguageFor('files/package.json'), 'json')
  assert.equal(artifactLanguageFor('Dockerfile'), 'dockerfile')
  assert.equal(artifactLanguageFor('Makefile'), 'makefile')
  assert.equal(artifactLanguageFor('deploy/app.yaml'), 'yaml')
  assert.equal(artifactLanguageFor('Cargo.toml'), 'toml')
  assert.equal(artifactLanguageFor('main.go'), 'go')
  assert.equal(artifactLanguageFor('requirements.txt'), undefined)
  assert.equal(isHighlightedArtifactFile('files/server/solution.go'), true)
  assert.equal(isHighlightedArtifactFile('files/package.json'), true)
  assert.equal(isHighlightedArtifactFile('deploy/app.yaml'), true)
  assert.equal(isHighlightedArtifactFile('data/input.txt'), false)
  assert.equal(isHighlightedArtifactFile('README.md'), false)
})

await test('ArtifactFileView: Go/SQL/YAML/Dockerfile/package.json artifacts render highlighted code; Markdown fences in new languages highlight too', () => {
  const go = renderToStaticMarkup(createElement(ArtifactFileView, { file: 'files/server/solution.go', content: 'package main\n// note\nfunc solve(x int) int { return x + 1 }', lang: 'ru', t }))
  assert.match(go, /data-file-kind="code"/)
  assert.match(go, /data-lang="go"/)
  assert.match(go, /orch-tok-kw/)
  assert.match(go, /orch-tok-com/)
  const sql = renderToStaticMarkup(createElement(ArtifactFileView, { file: 'files/db/schema.sql', content: '-- note\nSELECT id FROM users;', lang: 'ru', t }))
  assert.match(sql, /data-lang="sql"/)
  assert.match(sql, /orch-tok-kw/)
  const yaml = renderToStaticMarkup(createElement(ArtifactFileView, { file: 'files/deploy/app.yaml', content: 'name: app\ntimeout: 30\n# note', lang: 'ru', t }))
  assert.match(yaml, /data-file-kind="code"/)
  assert.match(yaml, /data-lang="yaml"/)
  assert.match(yaml, /orch-tok-key/)
  const docker = renderToStaticMarkup(createElement(ArtifactFileView, { file: 'Dockerfile', content: 'FROM node:20\nRUN npm ci', lang: 'ru', t }))
  assert.match(docker, /data-lang="dockerfile"/)
  assert.match(docker, /orch-tok-kw/)
  const manifest = renderToStaticMarkup(createElement(ArtifactFileView, { file: 'files/package.json', content: '{"name":"app","scripts":{"test":"node --test"}}', lang: 'ru', t }))
  assert.match(manifest, /data-file-kind="code"/)
  assert.match(manifest, /data-lang="json"/)
  assert.match(manifest, /orch-tok-key/)
  const md = renderToStaticMarkup(createElement(ArtifactFileView, { file: 'HANDOFF.md', content: '# Handoff\n\n\u0060\u0060\u0060go\npackage main\nfunc main() {}\n\u0060\u0060\u0060\n', lang: 'ru', t }))
  assert.match(md, /data-file-kind="markdown"/)
  assert.match(md, /data-lang="go"/)
  assert.match(md, /orch-tok-kw/)
})

await test('ArtifactEditor: code/config files use the highlighted viewer instead of the plain line reader', () => {
  const base = { t, copy: artifactViewerCopy('ru'), workspace: { root: '/tmp/artifact', rootName: 'run-view', mainFile: 'README.md', files: ['README.md', 'files/main.go', 'files/package.json', 'deploy/app.yaml', 'notes.txt'], tree: [] }, loading: false, loadError: null, editable: true, sending: false, composer, onOpenFile: () => undefined, onCloseTab: () => undefined, onDropArtifact: () => undefined, onRetry: () => undefined }
  const go = renderToStaticMarkup(createElement(ArtifactEditor, { ...base, lang: 'ru', mode: 'code', activeFile: 'files/main.go', tabs: ['files/main.go'], read: readOf('files/main.go', 'package main\nfunc main() {}') }))
  assert.match(go, /orch-artifact-code/)
  assert.match(go, /data-lang="go"/)
  assert.doesNotMatch(go, /orch-art-line/)
  const yaml = renderToStaticMarkup(createElement(ArtifactEditor, { ...base, lang: 'ru', mode: 'project', activeFile: 'deploy/app.yaml', tabs: ['deploy/app.yaml'], read: readOf('deploy/app.yaml', 'name: app\ntimeout: 30') }))
  assert.match(yaml, /orch-artifact-code/)
  assert.match(yaml, /data-lang="yaml"/)
  const plain = renderToStaticMarkup(createElement(ArtifactEditor, { ...base, lang: 'ru', mode: 'docs', activeFile: 'notes.txt', tabs: ['notes.txt'], read: readOf('notes.txt', 'just notes') }))
  assert.match(plain, /orch-art-line/)
  assert.doesNotMatch(plain, /orch-artifact-code/)
})

await test('defaultArtifactFile: code/project artifacts open the main code file; docs open README', () => {
  const simple = ['README.md', 'tasks/01-impl-backend.md', 'files/server/leetcode-2060/solution.js', 'files/test/leetcode-2060/contract.test.js']
  assert.equal(defaultArtifactFile(simple, { playbookId: 'coding', delivery: { humanGate: true, prs: [] } }), 'files/server/leetcode-2060/solution.js')
  const project = ['README.md', 'files/package.json', 'files/apps/api/src/report.ts', 'files/apps/web/src/App.tsx']
  assert.equal(defaultArtifactFile(project, { playbookId: 'fullstack', delivery: { humanGate: true, prs: [] } }), 'files/apps/api/src/report.ts')
  assert.equal(defaultArtifactFile(['README.md', 'tasks/01-analysis.md'], { playbookId: 'research' }), 'README.md')
})

await test('readArtifactOp: the final artifact opens the main code file by default (so highlighted code is shown first); docs stay on README', async () => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'orch-artifact-read-'))
  const cwd = await mkdtemp(path.join(tmpdir(), 'orch-artifact-cwd-'))
  try {
    await mkdir(path.join(cwd, 'server'), { recursive: true })
    await writeFile(path.join(cwd, 'server/solution.go'), 'package main\nfunc main() {}\n', 'utf8')
    const codeRun = codingRun(cwd)
    codeRun.artifact = { summary: 'done', content: '# Report' }
    taskOf(codeRun, 'impl-backend').artifact = { summary: 'impl', content: 'impl', files: ['server/solution.go'] }
    const store = { getRun: (runId: string) => (runId === codeRun.id ? codeRun : undefined), getRootDir: () => stateDir } as unknown as StateStore
    const codeRead = await readArtifactOp(store, { runId: codeRun.id })
    assert.equal(codeRead.file, 'files/server/solution.go')
    assert.match(codeRead.content, /package main/)
    const docsRun = codingRun(await mkdtemp(path.join(tmpdir(), 'orch-artifact-empty-')))
    docsRun.artifact = { summary: 'article', content: '# Article' }
    const docsStore = { getRun: (runId: string) => (runId === docsRun.id ? docsRun : undefined), getRootDir: () => stateDir } as unknown as StateStore
    const docsRead = await readArtifactOp(docsStore, { runId: docsRun.id })
    assert.equal(docsRead.file, 'README.md')
  } finally {
    await rm(stateDir, { recursive: true, force: true })
    await rm(cwd, { recursive: true, force: true })
  }
})
