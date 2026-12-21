/** Artifact view checks: Markdown viewer, simple-task code output, project hierarchy + code (preview, Playwright). */
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'docs/assets')
const base = (process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173').replace(/\/+$/, '')
const moduleCandidates = [
  process.env.PLAYWRIGHT_MODULE,
  'playwright',
  '/Users/alfa/IdeaProjects/sbqueue-test-ui/node_modules/playwright/index.mjs',
  '/Users/alfa/IdeaProjects/sbwindow-client-search-ui/node_modules/playwright/index.mjs',
  '/Users/alfa/IdeaProjects/sbwindow-tasks-ui-3/node_modules/playwright/index.mjs',
].filter(Boolean)
let chromium
for (const candidate of moduleCandidates) {
  try {
    const mod = await import(candidate.startsWith('/') ? pathToFileURL(candidate).href : candidate)
    chromium = mod.chromium ?? mod.default?.chromium
    if (chromium !== undefined) break
  } catch {
    // try the next known location
  }
}
if (chromium === undefined) {
  console.error('Playwright is not available. Set PLAYWRIGHT_MODULE to a playwright module entry.')
  process.exit(1)
}
const executableCandidates = [
  process.env.CHROMIUM_EXECUTABLE,
  '/Users/alfa/Library/Caches/ms-playwright/chromium_headless_shell-1187/chrome-mac/headless_shell',
  '/Users/alfa/Library/Caches/ms-playwright/chromium-1187/chrome-mac/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(value => typeof value === 'string' && existsSync(value))
const browser = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, executablePath: executableCandidates[0] }))
await mkdir(outDir, { recursive: true })
const checks = []
const errors = []
function check(condition, label) {
  checks.push({ label, ok: Boolean(condition) })
  if (!condition) errors.push('check failed: ' + label)
}
async function openBoard(runId) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 860 }, locale: 'ru-RU' })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push('pageerror: ' + error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push('console.error: ' + message.text().slice(0, 160)) })
  await page.goto(base + '/?lang=ru', { waitUntil: 'networkidle', timeout: 30000 })
  await page.waitForSelector('.orch-run-picker select', { timeout: 15000 })
  await page.selectOption('.orch-run-picker select', runId)
  const boardTab = page.locator('.orch-tab').filter({ hasText: /Доска|Board/ })
  if ((await boardTab.count()) > 0) await boardTab.first().click()
  await page.waitForSelector('.orch-board-view', { timeout: 15000 })
  await page.waitForTimeout(450)
  return { context, page }
}
async function openArtifacts(page) {
  await page.locator('.orch-banner-actions .orch-btn').first().click()
  await page.waitForSelector('.orch-board-artifacts-modal', { timeout: 8000 })
}
async function shot(page, name) {
  await page.waitForTimeout(350)
  await page.screenshot({ path: path.join(outDir, name) })
  console.log('  saved docs/assets/' + name)
}

// Simple function task: code output + Markdown viewer.
{
  const { context, page } = await openBoard('run-simple-code-2060')
  await openArtifacts(page)
  await page.waitForSelector('.orch-board-artifact-preview[data-preview-mode="code"]', { timeout: 8000 })
  await page.waitForTimeout(350)
  const modal = await page.evaluate(() => ({
    mode: document.querySelector('.orch-board-artifact-preview')?.getAttribute('data-preview-mode'),
    code: !!document.querySelector('.orch-board-artifact-preview .orch-code-idea'),
    markdown: !!document.querySelector('.orch-board-artifacts-modal .orch-trace-md'),
    tree: !!document.querySelector('.orch-board-artifact-tree'),
  }))
  check(modal.mode === 'code' && modal.code, 'simple task artifact shows code output')
  check(modal.markdown && !modal.tree, 'simple task docs stay Markdown; no project tree')
  await shot(page, 'artifact-modal-simple-code-ru.png')
  await page.getByRole('button', { name: /Открыть итоговый артефакт/ }).click()
  await page.waitForSelector('.orch-artifact-editor[data-artifact-mode="code"]', { timeout: 8000 })
  await page.waitForTimeout(800)
  const viewer = await page.evaluate(() => ({
    mode: document.querySelector('.orch-artifact-editor')?.getAttribute('data-artifact-mode'),
    active: document.querySelector('.orch-artifact-tab[data-active="true"] .orch-artifact-tab-name')?.textContent,
    code: !!document.querySelector('.orch-artifact-editor .orch-code-idea'),
    rawLines: !!document.querySelector('.orch-art-line'),
  }))
  check(viewer.mode === 'code' && viewer.active === 'solution.js' && viewer.code, 'simple task viewer opens the solution code by default')
  check(!viewer.rawLines, 'code is highlighted, not the raw line reader')
  await shot(page, 'artifact-viewer-simple-code-ru.png')
  await page.locator('.orch-artifact-tree-row[data-path="README.md"]').click()
  await page.waitForSelector('.orch-artifact-markdown .orch-trace-md', { timeout: 8000 })
  await page.waitForTimeout(300)
  const md = await page.evaluate(() => ({ markdown: !!document.querySelector('.orch-artifact-markdown .orch-trace-md'), headings: document.querySelectorAll('.orch-artifact-markdown .orch-md-heading').length, rawLines: !!document.querySelector('.orch-art-line') }))
  check(md.markdown && md.headings > 0 && !md.rawLines, 'Markdown files render in the Markdown viewer')
  await shot(page, 'artifact-viewer-markdown-ru.png')
  await context.close()
}

// Project task: project hierarchy + code in the artifacts modal and the full viewer.
{
  const { context, page } = await openBoard('run-tz-bugfix-2c91')
  await openArtifacts(page)
  await page.waitForSelector('.orch-board-artifact-preview[data-preview-mode="project"]', { timeout: 8000 })
  await page.waitForTimeout(450)
  const modal = await page.evaluate(() => ({
    mode: document.querySelector('.orch-board-artifact-preview')?.getAttribute('data-preview-mode'),
    tree: [...document.querySelectorAll('.orch-board-artifact-tree .orch-project-tree-row[data-path]')].map(el => el.getAttribute('data-path')),
    code: !!document.querySelector('.orch-board-artifact-viewer .orch-code-idea'),
    markdown: !!document.querySelector('.orch-board-artifacts-modal .orch-trace-md'),
  }))
  check(modal.mode === 'project' && modal.tree.includes('apps/api/src/billing/report.ts'), 'project artifact shows the project file hierarchy')
  check(modal.code && modal.markdown, 'project artifact shows code and Markdown docs')
  await shot(page, 'artifact-modal-project-ru.png')
  await page.getByRole('button', { name: /Открыть итоговый артефакт/ }).click()
  await page.waitForSelector('.orch-artifact-editor[data-artifact-mode="project"]', { timeout: 8000 })
  await page.waitForTimeout(800)
  const viewer = await page.evaluate(() => ({
    mode: document.querySelector('.orch-artifact-editor')?.getAttribute('data-artifact-mode'),
    active: document.querySelector('.orch-artifact-tab[data-active="true"] .orch-artifact-tab-name')?.textContent,
    code: !!document.querySelector('.orch-artifact-editor .orch-code-idea'),
    tree: [...document.querySelectorAll('.orch-artifact-tree-row[data-kind="file"]')].map(el => el.getAttribute('data-path')),
  }))
  check(viewer.mode === 'project' && viewer.active === 'report.ts' && viewer.code, 'project viewer opens project code with the hierarchy')
  check(viewer.tree.some(file => String(file).startsWith('files/apps/api/')), 'project viewer tree lists project files')
  await shot(page, 'artifact-viewer-project-ru.png')
  await context.close()
}

await browser.close()
const passed = checks.filter(item => item.ok).length
console.log('checks: ' + String(passed) + '/' + String(checks.length) + ' passed')
if (errors.length > 0) {
  console.log('issues:')
  for (const error of errors) console.log('  - ' + error)
  process.exit(1)
}
