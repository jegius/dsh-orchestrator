/** Chat follow-up checks (preview, Playwright): a message to a finished run starts a revision run in a 1:1 chat thread. */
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
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].filter(Boolean)
const browser = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, executablePath: executableCandidates[0] }))
const checks = []
const errors = []
function check(condition, label) {
  checks.push({ label, ok: Boolean(condition) })
  if (!condition) errors.push('check failed: ' + label)
}
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
const page = await context.newPage()
page.on('pageerror', error => errors.push('pageerror: ' + error.message))
page.on('console', message => { if (message.type() === 'error') errors.push('console.error: ' + message.text().slice(0, 160)) })

await page.goto(base + '/?lang=ru', { waitUntil: 'networkidle', timeout: 30000 })
await page.waitForSelector('.orch-run-picker select', { timeout: 15000 })
await page.selectOption('.orch-run-picker select', 'run-simple-code-2060')
await page.waitForTimeout(500)
const chatTab = page.locator('.orch-tab').filter({ hasText: /Чат|Chat/ })
await chatTab.first().click()
await page.waitForSelector('.orch-chat-composer', { timeout: 15000 })
await page.waitForTimeout(350)

const before = await page.evaluate(() => ({
  bars: document.querySelectorAll('.orch-chat-board-bar').length,
  composer: document.querySelector('.orch-chat-composer')?.textContent ?? '',
  activeRun: document.querySelector('.orch-run-picker select')?.value,
}))
check(before.bars === 1, 'one linked-board bar in the chat (1:1 chat↔board)')
check(/Доработка тимлиду|Revision to teamlead/.test(before.composer), 'finished run offers revision follow-up mode')
check(/Запустить доработку|Start revision/.test(before.composer), 'send button starts a revision')
check(!/Комментарий тимлиду|Comment to teamlead|Отправить комментарий|Send comment/.test(before.composer), 'no passive comment mode on a finished run')

const message = 'Оптимизируй решение: сделай алгоритм O(n log n) и объясни, почему это быстрее.'
await page.locator('.orch-chat-input').fill(message)
await page.locator('.orch-chat-send').click()
await page.waitForFunction(() => /Доработка #1|Revision #1/.test(document.querySelector('.orch-chat-thread')?.textContent ?? ''), undefined, { timeout: 15000 })
await page.waitForTimeout(600)

const after = await page.evaluate(() => ({
  text: document.querySelector('.orch-chat-thread')?.textContent ?? '',
  composer: document.querySelector('.orch-chat-composer')?.textContent ?? '',
  bars: document.querySelectorAll('.orch-chat-board-bar').length,
  activeRun: document.querySelector('.orch-run-picker select')?.value,
  sessionCount: document.querySelectorAll('.orch-chat-session-option, .orch-chat-session').length,
}))
check(after.bars === 1, 'still one linked-board bar after follow-up')
check(/Доработка #1/.test(after.text), 'revision plan is shown in the chat')
check(/Готово — доработка прошла финальный гейт\.|Done — revision passed the final gate\./.test(after.text), 'revision completed through the final gate')
check(/Итоговый артефакт \(доработка 1\)|Final artifact \(revision 1\)/.test(after.text), 'artifact button points to the revised artifact')
check(message.includes('O(n log n)') && after.activeRun !== before.activeRun, 'a new revision run became active')
await page.screenshot({ path: path.join(outDir, 'chat-followup-revision-ru.png') })
console.log('  saved docs/assets/chat-followup-revision-ru.png')

await page.locator('.orch-chat-actions .orch-btn').first().click()
await page.waitForSelector('.orch-board-view', { timeout: 10000 })
await page.waitForTimeout(450)
const board = await page.evaluate(() => ({
  run: document.querySelector('.orch-run-picker select')?.value,
  text: document.querySelector('.orch-board-view')?.textContent ?? '',
}))
check(board.run === after.activeRun, 'Open process shows the revision run on the board')
check(/доработ|revision/i.test(board.text), 'board shows the revision task')
await page.screenshot({ path: path.join(outDir, 'chat-followup-board-revision-ru.png') })
console.log('  saved docs/assets/chat-followup-board-revision-ru.png')

await browser.close()
for (const item of checks) console.log((item.ok ? 'PASS ' : 'FAIL ') + item.label)
if (errors.length > 0) {
  for (const error of errors) console.error(error)
  process.exit(1)
}
console.log('Chat follow-up checks: ' + String(checks.filter(item => item.ok).length) + '/' + String(checks.length) + ' passed')
