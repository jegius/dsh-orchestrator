/**
 * Capture documentation screenshots of the standalone canvas preview.
 *
 * Usage:
 *   node scripts/serve-preview.mjs          # terminal 1 (http://127.0.0.1:4173)
 *   node preview/screenshot.mjs             # terminal 2
 *
 * Requires Playwright (resolved from the local project, PLAYWRIGHT_MODULE, or
 * common sibling checkouts on this machine). Chromium is launched from the
 * default Playwright cache; set CHROMIUM_EXECUTABLE to override.
 *
 * Outputs to docs/assets/canvas-preview*.png without touching screenshots
 * copied from other verification runs.
 */
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = resolve(root, 'docs/assets')
const base = (process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173').replace(/\/+$/, '')

const moduleCandidates = [
  process.env.PLAYWRIGHT_MODULE,
  'playwright',
  '/Users/alfa/IdeaProjects/sbqueue-test-ui/node_modules/playwright/index.mjs',
  '/Users/alfa/IdeaProjects/sbwindow-client-search-ui/node_modules/playwright/index.mjs',
  '/Users/alfa/IdeaProjects/sbwindow-tasks-ui-3/node_modules/playwright/index.mjs',
  '/Users/alfa/IdeaProjects/sbwindow-host-ui/node_modules/playwright/index.mjs',
].filter(Boolean)

let chromium
for (const candidate of moduleCandidates) {
  try {
    const specifier = candidate.startsWith('/') ? pathToFileURL(candidate).href : candidate
    const mod = await import(specifier)
    chromium = mod.chromium ?? mod.default?.chromium
    if (chromium !== undefined) break
  } catch {
    // try the next known location
  }
}
if (chromium === undefined) {
  console.error('Playwright is not available. Install it (npm i -D playwright) or set PLAYWRIGHT_MODULE to a playwright module entry.')
  process.exit(1)
}

const executableCandidates = [
  process.env.CHROMIUM_EXECUTABLE,
  '/Users/alfa/Library/Caches/ms-playwright/chromium_headless_shell-1187/chrome-mac/headless_shell',
  '/Users/alfa/Library/Caches/ms-playwright/chromium-1187/chrome-mac/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(value => typeof value === 'string' && existsSync(value))

async function launch() {
  try {
    return await chromium.launch({ headless: true })
  } catch (error) {
    for (const executablePath of executableCandidates) {
      try {
        return await chromium.launch({ headless: true, executablePath })
      } catch {
        // try next
      }
    }
    throw error
  }
}

let browser
try {
  browser = await launch()
} catch (error) {
  console.error('Could not launch Chromium: ' + (error instanceof Error ? error.message : String(error)))
  process.exit(1)
}

try {
  const response = await fetch(base + '/')
  if (!response.ok) throw new Error('HTTP ' + response.status)
} catch (error) {
  console.error('Preview server is not reachable at ' + base + '. Start it first: node scripts/serve-preview.mjs')
  console.error('  (' + (error instanceof Error ? error.message : String(error)) + ')')
  await browser.close()
  process.exit(1)
}

await mkdir(outDir, { recursive: true })
const errors = []
const checks = []
function watch(page, label) {
  page.on('pageerror', error => errors.push(label + ' pageerror: ' + error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(label + ' console.error: ' + message.text())
  })
}
function check(condition, label) {
  checks.push({ label, ok: Boolean(condition) })
  if (!condition) errors.push('check failed: ' + label)
}

async function open({ width = 1680, height = 1050, query = '', locale = 'en-US' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale })
  const page = await context.newPage()
  watch(page, query || 'default')
  await page.goto(base + '/' + query, { waitUntil: 'networkidle', timeout: 30000 })
  const boardTab = page.locator('.orch-tab').filter({ hasText: /Доска|Board/ })
  if ((await boardTab.count()) > 0) await boardTab.first().click()
  await page.waitForSelector('.orch-card, .orch-empty', { timeout: 15000 })
  await page.waitForTimeout(750)
  return { context, page }
}

async function shot(page, name) {
  await page.waitForTimeout(350)
  const target = resolve(outDir, name)
  await page.screenshot({ path: target })
  console.log('  saved docs/assets/' + name)
}

// 1. Default board (EN, light) — the required canvas-preview.png
{
  const { context, page } = await open({ query: '?lang=en' })
  check((await page.locator('.orch-card').count()) === 11, '11 cards on the main run')
  check((await page.locator('.orch-col').count()) === 6, 'six board columns')
  check((await page.locator('.orch-inspector').count()) === 0, 'inspector does not auto-open on mount')
  console.log('1. board (EN, light)')
  await shot(page, 'canvas-preview.png')
  // 2. task detail: blocked task with blocker, attempts, findings, actions
  await page.locator('#orch-card-run-csv-export-7f3a-be-export-tests').click()
  await page.waitForSelector('.orch-inspector', { timeout: 8000 })
  check((await page.locator('.orch-insp-title').innerText()) === 'API contract tests for CSV filters', 'card click opens the inspector')
  await page.waitForTimeout(900)
  await shot(page, 'canvas-preview-detail.png')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(350)
  check((await page.locator('.orch-inspector').count()) === 0, 'Escape closes the inspector')
  // 3. Team
  await page.locator('#orch-tab-team').click()
  await page.waitForSelector('.orch-role-card', { timeout: 8000 })
  await page.waitForTimeout(500)
  check((await page.locator('.orch-role-card').count()) === 8, 'eight role cards')
  console.log('2. team tab')
  await shot(page, 'canvas-preview-team.png')
  // 4. Skills (quarantined import selected by default)
  await page.locator('#orch-tab-skills').click()
  await page.waitForSelector('.orch-skills', { timeout: 8000 })
  await page.waitForTimeout(500)
  check((await page.locator('.orch-quarantine-banner').count()) === 1, 'quarantined skill shows the quarantine banner')
  console.log('3. skills tab')
  await shot(page, 'canvas-preview-skills.png')
  // 5. Settings after a Jev connection test
  await page.locator('#orch-tab-settings').click()
  await page.waitForSelector('.orch-settings', { timeout: 8000 })
  await page.getByRole('button', { name: 'Test Jev' }).click()
  await page.waitForSelector('.orch-jev-result', { timeout: 8000 })
  await page.waitForTimeout(500)
  check((await page.locator('.orch-jev-result').getAttribute('data-ok')) === 'true', 'Jev test reports reachable for the mock local endpoint')
  console.log('4. settings tab (Jev tested)')
  await shot(page, 'canvas-preview-settings.png')
  await context.close()
}

// 6. RU board
{
  const { context, page } = await open({ query: '?lang=ru', locale: 'ru-RU' })
  const tabTexts = await page.locator('.orch-tab').allInnerTexts()
  check(tabTexts.some(text => text.includes('Доска')), 'RU UI renders')
  console.log('5. board (RU)')
  await shot(page, 'canvas-preview-ru.png')
  await context.close()
}

// 6b. Verbose final gate: compact plaque (<=500 chars), scrollable modal, whole-board scroll
{
  const { context, page } = await open({ width: 1440, height: 760, query: '?lang=ru', locale: 'ru-RU' })
  await page.selectOption('.orch-run-picker select', 'run-verbose-final-5e2a')
  const boardTab = page.locator('.orch-tab').filter({ hasText: /Доска|Board/ })
  if ((await boardTab.count()) > 0) await boardTab.first().click()
  await page.waitForSelector('.orch-final-compact', { timeout: 8000 })
  await page.waitForTimeout(350)
  const compact = await page.evaluate(() => {
    const brief = document.querySelector('.orch-final-brief')?.textContent ?? ''
    const scroll = document.querySelector('.orch-board-scroll')
    return {
      briefLen: Array.from(brief).length,
      hasFull: document.body.textContent.includes('Этот длинный текст нужен, чтобы проверить'),
      button: document.querySelector('[data-open-final-gate]')?.textContent ?? '',
      pageScrolls: scroll ? scroll.scrollHeight > scroll.clientHeight : false,
    }
  })
  check(compact.briefLen > 0 && compact.briefLen <= 500, 'final-gate plaque brief is <= 500 characters (' + String(compact.briefLen) + ')')
  check(!compact.hasFull, 'verbose verdict is not rendered in the compact plaque')
  check(compact.button.includes('Подробнее'), 'compact plaque has a details button')
  check(compact.pageScrolls, 'board page scrolls as a whole')
  await shot(page, 'final-gate-compact-ru.png')
  await page.locator('[data-open-final-gate]').click()
  await page.waitForSelector('.orch-final-modal', { timeout: 8000 })
  await page.waitForTimeout(300)
  const modal = await page.evaluate(() => {
    const dialog = document.querySelector('.orch-final-modal')
    const body = document.querySelector('.orch-final-modal-body')
    return {
      dialog: dialog?.getAttribute('role') === 'dialog' && dialog?.getAttribute('aria-modal') === 'true',
      bodyScrolls: body ? body.scrollHeight > body.clientHeight : false,
      hasFull: (dialog?.textContent ?? '').includes('Этот длинный текст нужен, чтобы проверить'),
      hasActions: (dialog?.textContent ?? '').includes('Принять результат вручную') || (dialog?.textContent ?? '').includes('Решение человека'),
    }
  })
  check(modal.dialog, 'final-gate details open in an accessible dialog')
  check(modal.bodyScrolls, 'final-gate modal body scrolls internally')
  check(modal.hasFull && modal.hasActions, 'modal shows the full verdict and human actions')
  await shot(page, 'final-gate-modal-ru.png')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  check((await page.locator('.orch-final-modal').count()) === 0, 'Escape closes the final-gate modal')
  await page.evaluate(() => { const scroll = document.querySelector('.orch-board-scroll'); if (scroll) scroll.scrollTop = scroll.scrollHeight })
  await page.waitForTimeout(250)
  const scrolled = await page.evaluate(() => { const scroll = document.querySelector('.orch-board-scroll'); return scroll ? scroll.scrollTop > 0 && scroll.scrollTop >= scroll.scrollHeight - scroll.clientHeight - 2 : false })
  check(scrolled, 'whole board scrolls to the bottom')
  await page.locator('.orch-card').last().click()
  await page.waitForSelector('.orch-inspector', { timeout: 8000 })
  await page.waitForTimeout(300)
  const inspectorVisible = await page.evaluate(() => { const rect = document.querySelector('.orch-inspector')?.getBoundingClientRect(); return rect ? rect.top >= 0 && rect.top < innerHeight && rect.bottom > 0 : false })
  check(inspectorVisible, 'inspector stays visible when opened after scrolling the board')
  await page.keyboard.press('Escape')
  await context.close()
}

// 7. Dark board
{
  const { context, page } = await open({ query: '?lang=en&theme=dark' })
  check((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'dark theme applied')
  console.log('6. board (dark)')
  await shot(page, 'canvas-preview-dark.png')
  await context.close()
}

// 8. Empty state
{
  const { context, page } = await open({ query: '?lang=en&empty=1' })
  check((await page.locator('.orch-empty').count()) === 1, 'empty state renders')
  console.log('7. empty state')
  await shot(page, 'canvas-preview-empty.png')
  await context.close()
}

// 9. Mobile board
{
  const { context, page } = await open({ width: 430, height: 900, query: '?lang=en' })
  const overflow = await page.evaluate(() => {
    const el = document.querySelector('.orch-board-scroll')
    return el === null ? { clientWidth: 0, scrollWidth: 0 } : { clientWidth: el.clientWidth, scrollWidth: el.scrollWidth }
  })
  check(overflow.scrollWidth > overflow.clientWidth, 'mobile board scrolls horizontally')
  console.log('8. mobile board')
  await shot(page, 'canvas-preview-mobile.png')
  await context.close()
}

await browser.close()
console.log('')
console.log('checks: ' + checks.filter(entry => entry.ok).length + '/' + checks.length + ' passed')
if (errors.length > 0) {
  console.error('issues:')
  for (const entry of errors) console.error('  - ' + entry)
  process.exit(1)
}
console.log('Screenshots written to docs/assets/canvas-preview*.png')
