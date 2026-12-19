#!/usr/bin/env node
/**
 * Browser E2E for the hello-plugin spike against a running scratch DSH Web host.
 *
 * It drives the real DSH shell in headless Chromium:
 *   1. token login -> app shell -> sidebar "Orchestrator" row;
 *   2. row click -> main panel heading + 3 Kanban columns + SSE "Live";
 *   3. Add card (POST /api/.../cards) and Move card (POST /api/.../move);
 *   4. second tab: a card added there reaches tab 1 through SSE;
 *   5. "← Conversation" (ctx.layout.selectPanel(null)) and reopen via sidebar;
 *   6. in-panel "Board" (ctx.layout.selectPanel("orchestrator-board")).
 *
 * Usage (scratch profile only; never the real desktop profile):
 *   DSH_LOG_FILE=/tmp/dsh-orchestrator-web.log \
 *   PLAYWRIGHT_MODULE=/path/to/node_modules/playwright \
 *   SCREENSHOT_DIR=/path/to/docs/research \
 *   node scripts/e2e-browser.cjs
 *
 * Env:
 *   DSH_BASE_URL       default http://127.0.0.1:38765
 *   DSH_TOKEN          launch token; alternatively DSH_LOG_FILE (read from the "dsh web: ..." line)
 *   PLAYWRIGHT_MODULE  module path/name exporting chromium (default "playwright")
 *   SCREENSHOT_DIR     optional; saves hello-plugin-board.png / hello-plugin-sidebar.png
 */
const fs = require('node:fs')
const path = require('node:path')

const baseUrl = process.env.DSH_BASE_URL ?? 'http://127.0.0.1:38765'
const base = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/'
const token = process.env.DSH_TOKEN ?? readToken(process.env.DSH_LOG_FILE)
const screenshotDir = process.env.SCREENSHOT_DIR
const playwright = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const { chromium } = playwright

const log = (...args) => console.log(...args)
const assert = (condition, message) => { if (!condition) throw new Error('ASSERT: ' + message) }

function readToken(logFile) {
  if (!logFile) throw new Error('set DSH_TOKEN or DSH_LOG_FILE')
  const text = fs.readFileSync(logFile, 'utf8')
  const match = text.match(/[?&]token=([A-Za-z0-9_-]+)/)
  if (match === null) throw new Error('no launch token in ' + logFile)
  return match[1]
}

async function dismissDialogs(page) {
  // The first-run "Get started" dialog mounts shortly after the shell renders.
  await page.waitForTimeout(1500)
  for (let i = 0; i < 4; i++) {
    const close = page.getByRole('button', { name: 'Close', exact: true })
    const cont = page.getByRole('button', { name: 'Continue', exact: true })
    const dialog = page.locator('[role="dialog"]')
    if (await dialog.count() === 0 || !(await dialog.first().isVisible().catch(() => false))) return
    if (await close.isVisible().catch(() => false)) { await close.click(); log('   dismissed dialog via Close'); await page.waitForTimeout(800); continue }
    if (await cont.isVisible().catch(() => false)) { await cont.click(); log('   dismissed dialog via Continue'); await page.waitForTimeout(800); continue }
    await page.keyboard.press('Escape'); await page.waitForTimeout(800)
  }
}

async function saveScreenshot(page, name) {
  if (!screenshotDir) return
  fs.mkdirSync(screenshotDir, { recursive: true })
  await page.screenshot({ path: path.join(screenshotDir, name) })
}

;(async () => {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push('pageerror: ' + error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push('console.error: ' + message.text()) })

  await page.goto(base + '?token=' + encodeURIComponent(token), { waitUntil: 'domcontentloaded', timeout: 30000 })
  const orchestratorRow = page.getByRole('button', { name: 'Orchestrator', exact: true })
  await orchestratorRow.waitFor({ state: 'visible', timeout: 30000 })
  assert(page.url() === base, 'token exchange must redirect to the clean base URL, got ' + page.url())
  log('1. app loaded; sidebar row "Orchestrator" visible at', page.url())
  await dismissDialogs(page)
  await saveScreenshot(page, 'hello-plugin-sidebar.png')

  await orchestratorRow.click()
  const heading = page.getByRole('heading', { name: 'Orchestrator board', exact: true })
  await heading.waitFor({ state: 'visible', timeout: 15000 })
  const selected = await orchestratorRow.evaluate(element => element.getAttribute('aria-current'))
  assert(selected === 'page', 'selected sidebar row must expose aria-current="page", got ' + selected)
  log('2. main panel rendered: heading "Orchestrator board"; sidebar row aria-current="page"')

  await page.getByText('Live', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
  for (const column of ['Backlog', 'In progress', 'Done']) {
    await page.locator(`section[aria-label="${column} column"]`).waitFor({ state: 'visible', timeout: 5000 })
  }
  await page.getByText('Verify host routes inside Connection auth', { exact: true }).waitFor({ state: 'visible', timeout: 5000 })
  await page.getByText('Verify sidebar.panellist + main slot registration', { exact: true }).waitFor({ state: 'visible', timeout: 5000 })
  log('3. three Kanban columns, seeded cards and SSE "Live" indicator visible')

  const unique = 'Playwright card ' + Date.now()
  await page.getByLabel('New card title').fill(unique)
  await page.getByRole('button', { name: 'Add card', exact: true }).click()
  const card = page.locator('section[aria-label="Backlog column"] article').filter({ hasText: unique })
  await card.waitFor({ state: 'visible', timeout: 10000 })
  log('4. POST /api/orchestrator-hello/board/cards created card:', unique)

  await card.getByRole('button', { name: /^Start / }).click()
  await page.locator('section[aria-label="In progress column"] article').filter({ hasText: unique }).waitFor({ state: 'visible', timeout: 10000 })
  log('5. POST /api/orchestrator-hello/board/move moved card to In progress')

  const page2 = await context.newPage()
  page2.on('pageerror', error => errors.push('page2 pageerror: ' + error.message))
  page2.on('console', message => { if (message.type() === 'error') errors.push('page2 console.error: ' + message.text()) })
  await page2.goto(base, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page2.getByRole('button', { name: 'Orchestrator', exact: true }).waitFor({ state: 'visible', timeout: 20000 })
  await dismissDialogs(page2)
  await page2.getByRole('button', { name: 'Orchestrator', exact: true }).click()
  await page2.getByRole('heading', { name: 'Orchestrator board', exact: true }).waitFor({ state: 'visible', timeout: 15000 })
  await page2.getByText('Live', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
  const crossTab = 'SSE cross-tab ' + Date.now()
  await page2.getByLabel('New card title').fill(crossTab)
  await page2.getByRole('button', { name: 'Add card', exact: true }).click()
  await page.locator('section[aria-label="Backlog column"] article').filter({ hasText: crossTab }).waitFor({ state: 'visible', timeout: 10000 })
  await page2.close()
  log('6. SSE cross-tab: card added in tab 2 appeared in tab 1:', crossTab)

  await page.getByRole('button', { name: '← Conversation', exact: true }).click()
  await page.locator('[contenteditable="true"][aria-label^="Describe what you want to build"]').waitFor({ state: 'visible', timeout: 10000 })
  assert(!(await heading.isVisible().catch(() => false)), 'board heading must be hidden after returning to conversation')
  log('7. ← Conversation called ctx.layout.selectPanel(null) and restored the conversation')

  await orchestratorRow.click()
  await heading.waitFor({ state: 'visible', timeout: 10000 })
  await page.getByText(crossTab, { exact: true }).waitFor({ state: 'visible', timeout: 5000 })
  log('8. sidebar row reopened the board; state persisted across panel navigation')

  await page.getByRole('button', { name: 'Board', exact: true }).click()
  await heading.waitFor({ state: 'visible', timeout: 5000 })
  log('9. in-panel Board button called ctx.layout.selectPanel("orchestrator-board") without error')

  await saveScreenshot(page, 'hello-plugin-board.png')
  log('10. screenshots saved:', screenshotDir ?? '(skipped; set SCREENSHOT_DIR to save)')
  log('page errors:', errors.length === 0 ? 'none' : errors)
  const relevant = errors.filter(error => /orchestrator|slot|layout|sidebar|uncaught|TypeError|ReferenceError/i.test(error))
  assert(relevant.length === 0, 'orchestrator/slot errors: ' + relevant.join('; '))
  await browser.close()
  log('E2E PASS')
})().catch(async (error) => {
  console.error('E2E FAIL:', error.stack || error)
  process.exit(1)
})
