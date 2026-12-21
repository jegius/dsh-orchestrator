/** System default language detection and human-gate copy (RU/EN) for user-facing gate docs, statuses and prompts. */
export interface SystemLanguage {
  code: string
  /** English display name (e.g. Russian). */
  name: string
  /** Native display name (e.g. Русский). */
  nativeName: string
}

export interface LanguageDetectOptions {
  env?: Record<string, string | undefined>
  appleLanguages?: readonly string[]
  intlLocale?: string
  override?: string
}

const LANGUAGE_NAMES: Record<string, { name: string; nativeName: string }> = {
  ru: { name: 'Russian', nativeName: 'Русский' },
  en: { name: 'English', nativeName: 'English' },
  de: { name: 'German', nativeName: 'Deutsch' },
  fr: { name: 'French', nativeName: 'Français' },
  es: { name: 'Spanish', nativeName: 'Español' },
  it: { name: 'Italian', nativeName: 'Italiano' },
  pt: { name: 'Portuguese', nativeName: 'Português' },
  zh: { name: 'Chinese', nativeName: '中文' },
  ja: { name: 'Japanese', nativeName: '日本語' },
  ko: { name: 'Korean', nativeName: '한국어' },
  tr: { name: 'Turkish', nativeName: 'Türkçe' },
  uk: { name: 'Ukrainian', nativeName: 'Українська' },
  kk: { name: 'Kazakh', nativeName: 'Қазақша' },
}

export const RUSSIAN_LANGUAGE: SystemLanguage = { code: 'ru', name: 'Russian', nativeName: 'Русский' }
export const ENGLISH_LANGUAGE: SystemLanguage = { code: 'en', name: 'English', nativeName: 'English' }

function languageOfTag(tag: string | undefined): SystemLanguage | undefined {
  const raw = (tag ?? '').trim().toLowerCase()
  if (raw === '') return undefined
  const code = raw.split(/[._-]/)[0] ?? ''
  if (code === '') return undefined
  const names = LANGUAGE_NAMES[code]
  return names === undefined ? { code, name: code.toUpperCase(), nativeName: code.toUpperCase() } : { code, ...names }
}

function envLanguage(env: Record<string, string | undefined>): SystemLanguage | undefined {
  for (const key of ['LC_ALL', 'LC_MESSAGES', 'LANG', 'LANGUAGE']) {
    const tag = env[key]?.split(':')[0]
    if (tag !== undefined && !/^(?:c|posix)$/i.test(tag.trim())) {
      const found = languageOfTag(tag)
      if (found !== undefined) return found
    }
  }
  return undefined
}

function appleLanguage(options: LanguageDetectOptions): SystemLanguage | undefined {
  return languageOfTag((options.appleLanguages ?? [])[0])
}

function intlLanguage(options: LanguageDetectOptions): SystemLanguage | undefined {
  return languageOfTag(options.intlLocale ?? Intl.DateTimeFormat().resolvedOptions().locale)
}

/** Detect the OS/DSH default language: explicit override -> env locale -> macOS system language -> Intl -> English. */
function overrideLanguage(options: LanguageDetectOptions, env: Record<string, string | undefined>): SystemLanguage | undefined {
  return languageOfTag(options.override ?? env['ORCHESTRATOR_LANGUAGE'] ?? env['DSH_LANGUAGE'] ?? env['DSH_LOCALE'])
}

export function detectSystemLanguage(options: LanguageDetectOptions = {}): SystemLanguage {
  const env = options.env ?? (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}
  const explicit = overrideLanguage(options, env)
  if (explicit !== undefined) return explicit
  return envLanguage(env) ?? appleLanguage(options) ?? intlLanguage(options) ?? ENGLISH_LANGUAGE
}

let configuredLanguage: SystemLanguage | undefined

/** Host boot configures the resolved system language for core prompt/artifact defaults without mutating process.env. */
export function configureHumanLanguage(language: SystemLanguage): void {
  configuredLanguage = language
}

export function systemLanguage(): SystemLanguage {
  return configuredLanguage ?? detectSystemLanguage()
}

export interface HumanGateCopy {
  lang: SystemLanguage
  promptLine: string
  artifactApproved: (note: string) => string
  deliveryEnabled: (humanGate: boolean, base: string, files: number, lines: number) => string
  deliverySkipped: (reason: string) => string
  limitsLine: string
  pushStatus: (pr: { pushedAt?: string | undefined; pushError?: string | undefined; remote?: string | undefined }) => string
  summaryTitle: (on: boolean) => string
  baseLine: (base: string, count: number, basePush: string) => string
  basePush: (state: { basePushedAt?: string | undefined; basePushError?: string | undefined }) => string
  listLine: (pr: { id: string; status: string; title: string; pushedAt?: string | undefined; pushError?: string | undefined; remote?: string | undefined; branch: string; baseBranch: string; files: number; changedLines: number }) => string
  doc: {
    task: string; branch: string; status: string; size: string; gate: string; files: string; fileHead: string; evidence: string
    reviewed: string; tested: string; ready: string; merged: string; diff: string; checklist: string; pending: string; notMerged: string
    checklistItems: (baseBranch: string, maxFiles: number, maxLines: number) => string[]
  }
  mergeApprovedPartial: (base: string, note: string) => string
  status: {
    pending: (count: number, base: string) => string
    approved: (count: number, base: string, note: string) => string
    autoApproved: (count: number, base: string) => string
    mergeFailed: (error: string) => string
    basePushFailed: (base: string, error: string, note?: string) => string
    autoMergeFailed: (error: string) => string
    completed: (count: number, base: string) => string
  }
  final: {
    gateStart: (roleId: string, retry: boolean) => string
    fallback: (from: string, to: string) => string
    invalidVerdict: (errors: string) => string
    reviewerFailed: (errors: string) => string
    reviewed: (verdict: string, summary: string) => string
    completed: (summary: string) => string
    completedCount: (count: number) => string
    didNotPass: (reasons: string) => string
    noReviewer: string
    manualOnly: string
    noGateArtifact: (playbookId: string) => string
    interrupted: string
  }
  events: {
    humanGate: (status: string) => string
    humanGateApproved: (count: number, base: string, note: string) => string
    bypassed: (count: number, base: string) => string
    prMerged: (id: string, base: string, title: string, auto: boolean) => string
    mergeFailed: (error: string) => string
    basePushed: (base: string) => string
    basePushSkipped: (base: string) => string
    basePushFailed: (base: string, error: string) => string
  }
}

const EN_COPY: Omit<HumanGateCopy, 'lang'> = {
  artifactApproved: note => 'Human gate approved by owner: ' + note,
  deliveryEnabled: (humanGate, base, files, lines) => 'Small PR delivery enabled: base ' + base + ', limits ' + String(files) + ' files / ' + String(lines) + ' changed lines per file; human gate ' + (humanGate ? 'ON' : 'OFF (auto-merge)'),
  deliverySkipped: reason => 'Small PR delivery skipped: ' + reason + '. Using the direct workspace flow (no PRs, no human gate).',
  promptLine: 'Human-gate language: write the final gate summary, verdict explanation, user-facing final answer, PR/human-gate documents and any human-gate notes in the SYSTEM DEFAULT LANGUAGE (English). Keep code, file paths, identifiers, commands and raw evidence verbatim.',
  limitsLine: 'Small PR limits: max 5 files per PR, max 300 changed lines per file',
  pushStatus: pr => pr.pushedAt !== undefined ? 'pushed to origin at ' + pr.pushedAt : pr.pushError !== undefined ? 'push FAILED: ' + pr.pushError : 'not pushed (no origin remote)',
  summaryTitle: on => '## Small pull requests (human gate: ' + (on ? 'ON' : 'OFF — auto-merge') + ')',
  baseLine: (base, count, basePush) => 'Base branch: ' + base + ' · ' + String(count) + ' PR(s) · base push: ' + basePush,
  basePush: state => state.basePushError !== undefined ? 'FAILED: ' + state.basePushError : state.basePushedAt !== undefined ? 'pushed at ' + state.basePushedAt : 'not pushed (no origin remote)',
  listLine: pr => '- ' + pr.id + ' [' + pr.status + '] ' + pr.title + ' · push: ' + EN_COPY.pushStatus(pr) + ' · branch ' + pr.branch + ' → ' + pr.baseBranch + ', ' + String(pr.files) + ' file(s), ' + String(pr.changedLines) + ' changed line(s)',
  doc: {
    task: 'Task', branch: 'Branch', status: 'Status', size: 'Size', gate: 'Human gate', files: '## Files', fileHead: '| file | status | + | - | changed | total lines |', evidence: '## Review and test evidence',
    reviewed: 'Reviewed', tested: 'Tested by QA', ready: 'Ready for merge', merged: 'Merged', diff: '## Diff', checklist: '## Human gate checklist', pending: 'pending', notMerged: 'not merged yet',
    checklistItems: (baseBranch, maxFiles, maxLines) => [
      '- [ ] The diff is small and human-reviewable (≤' + String(maxFiles) + ' files, ≤' + String(maxLines) + ' changed lines per file) and contains no unrelated/generated changes.',
      '- [ ] The change is correct in the context of the whole application (existing behavior, integration, regressions, security/a11y where relevant) and is covered by the QA evidence.',
      '- [ ] Approve and merge into ' + baseBranch + '; the orchestrator merges only after human approval (or auto-merges when humanGate is disabled).',
    ],
  },
  mergeApprovedPartial: (base, note) => 'Human gate approved; PRs merged locally into ' + base + ' but base push failed — ' + note,
  status: {
    pending: (count, base) => 'Human gate: ' + String(count) + ' small PR(s) ready for review and merge into ' + base + '. Review the PR docs in the artifact and approve to merge.',
    approved: (count, base, note) => 'Human gate approved: ' + String(count) + ' small PR(s) merged into ' + base + ' — ' + note,
    autoApproved: (count, base) => 'Completed: ' + String(count) + ' small PR(s) auto-merged into ' + base + ' (human gate disabled)',
    mergeFailed: error => 'Human gate merge failed: ' + error + '. Resolve the conflict and retry approve/merge.',
    basePushFailed: (base, error, note) => 'PRs merged locally into ' + base + (note === undefined ? '' : ' (' + note + ')') + ' but push to origin failed: ' + error + '. Push the base branch manually or fix remote/auth, then retry/complete.',
    autoMergeFailed: error => 'Auto-merge failed: ' + error + '. Review PRs and retry approve/merge or resolve conflicts.',
    completed: (count, base) => 'Run completed: ' + String(count) + ' small PR(s) approved and merged into ' + base,
  },
  final: {
    gateStart: (roleId, retry) => 'Final delivery gate by ' + roleId + (retry ? ' (retry after invalid output)' : ''),
    fallback: (from, to) => 'Final reviewer model ' + from + ' unavailable; used fallback ' + to,
    invalidVerdict: errors => 'Final reviewer returned an invalid verdict: ' + errors,
    reviewerFailed: errors => 'Final reviewer failed to produce a valid verdict: ' + errors,
    reviewed: (verdict, summary) => 'Final review ' + verdict + ': ' + summary,
    completed: summary => 'Run completed: ' + summary,
    completedCount: count => 'Run completed: ' + String(count) + ' tasks passed review',
    didNotPass: reasons => 'Final gate did not pass: ' + reasons,
    noReviewer: 'No enabled reviewer role is available for the final delivery gate.',
    manualOnly: 'Manual acceptance is not an independent review; this playbook has no separate final gate, so an explicit delivery decision is required.',
    noGateArtifact: playbookId => 'All tasks passed review. Playbook ' + playbookId + ' does not require a separate final gate.',
    interrupted: 'Run was interrupted by a host restart or unload; unresolved work is blocked for human review.',
  },
  events: {
    humanGate: status => 'Human gate pending: ' + status,
    humanGateApproved: (count, base, note) => 'Human gate approved: ' + String(count) + ' small PR(s) merged into ' + base + ' — ' + note,
    bypassed: (count, base) => 'Human gate disabled (full access): ' + String(count) + ' small PR(s) auto-merged into ' + base,
    prMerged: (id, base, title, auto) => id + ' merged into ' + base + (auto ? ' (auto-merge)' : '') + ': ' + title,
    mergeFailed: error => 'Human gate merge failed: ' + error,
    basePushed: base => 'Base branch ' + base + ' pushed to origin after merge',
    basePushSkipped: base => 'Base branch ' + base + ' not pushed: no origin remote configured',
    basePushFailed: (base, error) => 'Base branch ' + base + ' push failed after merge: ' + error,
  },
}

const RU_COPY: Omit<HumanGateCopy, 'lang'> = {
  artifactApproved: note => 'Human gate одобрен владельцем: ' + note,
  deliveryEnabled: (humanGate, base, files, lines) => 'Доставка маленькими PR включена: база ' + base + ', лимиты ' + String(files) + ' файлов / ' + String(lines) + ' изменённых строк на файл; human gate ' + (humanGate ? 'ВКЛ' : 'ВЫКЛ (авто-мерж)'),
  deliverySkipped: reason => 'Доставка маленькими PR пропущена: ' + reason + '. Используется прямая работа в workspace (без PR и human gate).',
  promptLine: 'Язык human gate: финальное резюме гейта, объяснение вердикта, итоговый ответ пользователю, PR/human-gate документы и любые заметки для человека пиши на ЯЗЫКЕ СИСТЕМЫ ПО УМОЛЧАНИЮ (русский). Код, пути к файлам, идентификаторы, команды и сырые evidence оставляй без изменений.',
  limitsLine: 'Лимиты маленького PR: максимум 5 файлов на PR, максимум 300 изменённых строк на файл',
  pushStatus: pr => pr.pushedAt !== undefined ? 'запушен в origin в ' + pr.pushedAt : pr.pushError !== undefined ? 'ПУШ НЕ УДАЛСЯ: ' + pr.pushError : 'не запушен (нет remote origin)',
  summaryTitle: on => '## Маленькие pull request (human gate: ' + (on ? 'ВКЛ' : 'ВЫКЛ — авто-мерж') + ')',
  baseLine: (base, count, basePush) => 'Базовая ветка: ' + base + ' · PR: ' + String(count) + ' · пуш базы: ' + basePush,
  basePush: state => state.basePushError !== undefined ? 'НЕ УДАЛСЯ: ' + state.basePushError : state.basePushedAt !== undefined ? 'запушена в ' + state.basePushedAt : 'не запушена (нет remote origin)',
  listLine: pr => '- ' + pr.id + ' [' + pr.status + '] ' + pr.title + ' · пуш: ' + RU_COPY.pushStatus(pr) + ' · ветка ' + pr.branch + ' → ' + pr.baseBranch + ', файлов: ' + String(pr.files) + ', изменённых строк: ' + String(pr.changedLines),
  doc: {
    task: 'Задача', branch: 'Ветка', status: 'Статус', size: 'Размер', gate: 'Human gate', files: '## Файлы', fileHead: '| файл | статус | + | - | изменено | всего строк |', evidence: '## Ревью и тестовые доказательства',
    reviewed: 'Ревью', tested: 'Проверено QA', ready: 'Готов к мержу', merged: 'Смержен', diff: '## Дифф', checklist: '## Чек-лист human gate', pending: 'ожидает', notMerged: 'ещё не смержен',
    checklistItems: (baseBranch, maxFiles, maxLines) => [
      '- [ ] Дифф маленький и понятный человеку (≤' + String(maxFiles) + ' файлов, ≤' + String(maxLines) + ' изменённых строк на файл), без посторонних/сгенерированных изменений.',
      '- [ ] Изменение корректно в контексте всего приложения (существующее поведение, интеграция, регрессии, security/a11y где применимо) и покрыто QA-доказательствами.',
      '- [ ] Одобрить и смержить в ' + baseBranch + '; оркестратор мержит только после одобрения человеком (или авто-мерж, если human gate выключен).',
    ],
  },
  mergeApprovedPartial: (base, note) => 'Human gate одобрен; PR смержены локально в ' + base + ', но пуш базовой ветки не удался — ' + note,
  status: {
    pending: (count, base) => 'Human gate: ' + String(count) + ' маленьких PR готовы к ревью и мержу в ' + base + '. Проверьте PR-документы в артефакте и одобрьте мерж.',
    approved: (count, base, note) => 'Human gate одобрен: ' + String(count) + ' маленьких PR смержены в ' + base + ' — ' + note,
    autoApproved: (count, base) => 'Завершено: ' + String(count) + ' маленьких PR авто-смержены в ' + base + ' (human gate выключен)',
    mergeFailed: error => 'Мерж human gate не удался: ' + error + '. Разрешите конфликт и повторите одобрение/мерж.',
    basePushFailed: (base, error, note) => 'PR смержены локально в ' + base + (note === undefined ? '' : ' (' + note + ')') + ', но пуш в origin не удался: ' + error + '. Запушьте базовую ветку вручную или исправьте remote/auth и повторите.',
    autoMergeFailed: error => 'Авто-мерж не удался: ' + error + '. Проверьте PR и повторите одобрение/мерж или разрешите конфликты.',
    completed: (count, base) => 'Запуск завершён: ' + String(count) + ' маленьких PR одобрены и смержены в ' + base,
  },
  final: {
    gateStart: (roleId, retry) => 'Финальный гейт (teamlead ' + roleId + ')' + (retry ? ' — повтор после некорректного ответа' : ''),
    fallback: (from, to) => 'Модель финального ревьюера ' + from + ' недоступна; использован fallback ' + to,
    invalidVerdict: errors => 'Финальный ревьюер вернул некорректный вердикт: ' + errors,
    reviewerFailed: errors => 'Финальный ревьюер не выдал валидный вердикт: ' + errors,
    reviewed: (verdict, summary) => 'Финальное ревью ' + verdict + ': ' + summary,
    completed: summary => 'Запуск завершён: ' + summary,
    completedCount: count => 'Запуск завершён: ' + String(count) + ' задач прошли ревью',
    didNotPass: reasons => 'Финальный гейт не пройден: ' + reasons,
    noReviewer: 'Нет доступной включённой роли ревьюера для финального гейта.',
    manualOnly: 'Ручное принятие не является независимым ревью; в этом плейбуке нет отдельного финального гейта, поэтому требуется явное решение о доставке.',
    noGateArtifact: playbookId => 'Все задачи прошли ревью. Плейбук ' + playbookId + ' не требует отдельного финального гейта.',
    interrupted: 'Запуск был прерван перезапуском или выгрузкой хоста; незавершённая работа заблокирована для проверки человеком.',
  },
  events: {
    humanGate: status => 'Human gate ожидает: ' + status,
    humanGateApproved: (count, base, note) => 'Human gate одобрен: ' + String(count) + ' маленьких PR смержены в ' + base + ' — ' + note,
    bypassed: (count, base) => 'Human gate выключен (полный доступ): ' + String(count) + ' маленьких PR авто-смержены в ' + base,
    prMerged: (id, base, title, auto) => id + ' смержен в ' + base + (auto ? ' (авто-мерж)' : '') + ': ' + title,
    mergeFailed: error => 'Мерж human gate не удался: ' + error,
    basePushed: base => 'Базовая ветка ' + base + ' запушена в origin после мержа',
    basePushSkipped: base => 'Базовая ветка ' + base + ' не запушена: remote origin не настроен',
    basePushFailed: (base, error) => 'Пуш базовой ветки ' + base + ' не удался после мержа: ' + error,
  },
}

/** Localized human-gate copy for the given (or system default) language; unknown languages fall back to English. */
export function humanGateCopy(language: SystemLanguage = systemLanguage()): HumanGateCopy {
  return { lang: language, ...(language.code === 'ru' ? RU_COPY : EN_COPY) }
}

export function humanGateLanguageBlock(language: SystemLanguage = systemLanguage()): string[] {
  return [humanGateCopy(language).promptLine]
}
