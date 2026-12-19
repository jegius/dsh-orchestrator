/**
 * Jev / System One client for bounded routing decisions.
 *
 * Supported modes:
 *  - systemone: POST {origin}/v1/systemone with { model, state, questions } and
 *    read typed answers (choice/noul/score). This is the TypeSafe/Kev/JevStyle protocol.
 *  - decide: POST {origin}/decide (JEV-9B Core ML on Qwen Station): { state, questions }
 *    where questions is an array of { kind, text, options? } and decisions come back
 *    in order. Auto mode detects this protocol from GET /health (model JEV-9B/CoreML).
 *  - openai: POST {base}/chat/completions asking a gateway (e.g. AutoJev) for a
 *    JSON answer map. This is an LLM router, not the decision model; the audit
 *    records source 'llm-router'.
 *  - auto: probe local System One candidates (JevStyle :8765, Kev :8009, or an
 *    explicit JEV_URL/baseUrl). AutoJev on :9527 is an LLM gateway, not
 *    System One; it is used only when mode is explicitly 'openai'.
 *  - heuristic: no network; routing falls back to core heuristics.
 *
 * The client never throws for an unavailable Jev: callers receive an attempt
 * with an error string and fall back to heuristics. Secrets are read from the
 * environment variable named by config.apiKeyEnv and never logged or stored.
 */
import type {
  JevAnswer,
  JevAnswers,
  JevConfig,
  JevMode,
  JevQuestion,
  JevStatus,
  JevRequestPayload,
} from '../core/types.ts'
import { buildJevRequest } from '../core/index.ts'
import type { RouterCatalog } from '../core/index.ts'

export interface JevAttempt {
  ok: boolean
  status: JevStatus
  /** Normalized answers ready for core routeFromJev. */
  answers?: JevAnswers
  endpoint?: string
  mode?: JevMode
  model?: string
  latencyMs?: number
  error?: string
  /** True when the selected mode is an LLM gateway rather than System One. */
  llmRouter?: boolean
}

export interface JevClientOptions {
  config: () => JevConfig
  fetchImpl?: typeof fetch
  env?: NodeJS.ProcessEnv
  now?: () => Date
  /** Optional override for auto-probe candidate list (tests). */
  candidates?: string[]
}

const DEFAULT_SYSTEM_ONE_PATH = '/v1/systemone'
const DEFAULT_DECIDE_PATH = '/decide'
const DEFAULT_DECIDE_MODEL = 'JEV-9B-CoreML'
const DECIDE_SCORE_MAX = 5
const AUTO_CANDIDATES = [
  'http://127.0.0.1:8765',
  'http://127.0.0.1:8009',
]
const SCORE_LEVELS = ['low', 'medium', 'high']

function trimSlash(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

function originOf(url: string): string {
  try {
    return new URL(url).origin
  } catch {
    return url
  }
}

function isLikelyAutoJev(url: string): boolean {
  try {
    const u = new URL(url)
    return u.port === '9527' || u.port === '9526'
  } catch {
    return false
  }
}

function systemOneUrl(config: JevConfig, base: string): string {
  const origin = originOf(base)
  const path = config.systemOnePath?.trim() || DEFAULT_SYSTEM_ONE_PATH
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`
}

function decideUrl(config: JevConfig, base: string): string {
  const origin = originOf(base)
  const configured = config.systemOnePath?.trim()
  // In decide mode the default path is /decide; an explicit custom path wins.
  const path = configured && configured !== DEFAULT_SYSTEM_ONE_PATH ? configured : DEFAULT_DECIDE_PATH
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`
}

function isJev9bHealth(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false
  const body = value as Record<string, unknown>
  const model = typeof body['model'] === 'string' ? body['model'] : ''
  return body['ok'] === true && (/JEV-9B|CoreML/i.test(model) || (typeof body['bucket'] === 'number' && typeof body['compute'] === 'string'))
}

function defaultModelFor(config: JevConfig, mode: JevMode): string {
  if (mode === 'openai') return config.model || 'autojev/quality'
  if (mode === 'decide') return config.model || DEFAULT_DECIDE_MODEL
  return config.model || 'jev-latest'
}

function openaiUrl(base: string): string {
  const b = trimSlash(base)
  if (b.endsWith('/v1')) return `${b}/chat/completions`
  return `${b}/v1/chat/completions`
}

function probeUrls(base: string): string[] {
  const origin = originOf(base)
  const b = trimSlash(base)
  const urls = new Set<string>()
  urls.add(`${origin}/health`)
  urls.add(`${b}/health`)
  urls.add(`${origin}/v1/models`)
  urls.add(`${b}/models`)
  if (!b.endsWith('/v1')) urls.add(`${b}/v1/models`)
  return [...urls]
}

function timeoutSignal(ms: number): AbortSignal {
  const safe = Number.isFinite(ms) && ms > 0 ? Math.min(ms, 60_000) : 3000
  return AbortSignal.timeout(safe)
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'timeout'
    const cause = (error as { cause?: unknown }).cause
    if (cause instanceof Error) return `${error.message}: ${cause.message}`
    return error.message
  }
  return String(error)
}

async function readErrorBody(response: Response): Promise<string> {
  try {
    const text = await response.text()
    return text.slice(0, 400)
  } catch {
    return ''
  }
}

/** Map a core JevQuestion to the System One question object. */
export function toSystemOneQuestion(question: JevQuestion): Record<string, unknown> {
  if (question.type === 'noul') {
    return { type: 'noul', instructions: question.prompt }
  }
  if (question.type === 'choice') {
    const criteria: Record<string, string | null> = {}
    for (const choice of question.choices ?? []) criteria[choice] = null
    return { type: 'choice', instructions: question.prompt, criteria }
  }
  return { type: 'score', instructions: question.prompt, criteria: SCORE_LEVELS }
}

/** Normalize Jev's wire answers into the core's dialect. */
export function normalizeSystemOneAnswers(raw: unknown): JevAnswers | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const record = raw as Record<string, unknown>
  const answersRecord = (record['answers'] && typeof record['answers'] === 'object')
    ? record['answers'] as Record<string, unknown>
    : undefined
  if (!answersRecord) return undefined
  const result: JevAnswers = {}
  for (const [id, value] of Object.entries(answersRecord)) {
    if (value === null || typeof value !== 'object') continue
    const a = value as Record<string, unknown>
    const type = typeof a['type'] === 'string' ? a['type'] : undefined
    if (type === 'choice' || typeof a['choice'] === 'string') {
      if (typeof a['choice'] !== 'string') continue
      let confidence: number | undefined
      // Gate on the top probability (research: confidence is peakedness, not accuracy);
      // fall back to the wire confidence field only when probabilities are absent.
      if (a['probabilities'] && typeof a['probabilities'] === 'object') {
        const probabilities = a['probabilities'] as Record<string, unknown>
        // Prefer the probability of the option that was actually chosen; if the
        // gateway omitted it, fall back to the top probability (conservative).
        const chosenProbability = typeof probabilities[a['choice']] === 'number' ? probabilities[a['choice']] as number : undefined
        if (chosenProbability !== undefined) confidence = chosenProbability
        else {
          const values = Object.values(probabilities).filter((n): n is number => typeof n === 'number')
          if (values.length > 0) confidence = Math.max(...values)
        }
      }
      if (confidence === undefined && typeof a['confidence'] === 'number') confidence = a['confidence']
      result[id] = {
        choice: a['choice'],
        ...(confidence !== undefined ? { confidence } : {}),
      }
      continue
    }
    if (type === 'noul' || typeof a['noul'] === 'number') {
      const p = typeof a['noul'] === 'number' ? a['noul'] : Number.NaN
      if (!Number.isFinite(p)) continue
      result[id] = { noul: p >= 0.5, confidence: Math.max(p, 1 - p) }
      continue
    }
    if (type === 'score' || typeof a['score'] === 'number') {
      const s = typeof a['score'] === 'number' ? a['score'] : Number.NaN
      if (!Number.isFinite(s)) continue
      const max = Math.max(1, SCORE_LEVELS.length - 1)
      result[id] = { score: Math.min(1, Math.max(0, s / max)) }
    }
  }
  return Object.keys(result).length > 0 ? result : undefined
}

function parseJsonAnswerMap(text: string): JevAnswers | undefined {
  const cleaned = text.trim().replace(/^\u0060{3}(?:json)?\s*/i, '').replace(/\s*\u0060{3}$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) return undefined
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown
    if (parsed === null || typeof parsed !== 'object') return undefined
    const obj = parsed as Record<string, unknown>
    const source = (obj['answers'] && typeof obj['answers'] === 'object' ? obj['answers'] : obj) as Record<string, unknown>
    const result: JevAnswers = {}
    for (const [id, raw] of Object.entries(source)) {
      if (typeof raw === 'string') {
        result[id] = { choice: raw, confidence: 0.8 }
      } else if (typeof raw === 'boolean') {
        result[id] = { noul: raw, confidence: 0.8 }
      } else if (typeof raw === 'number') {
        result[id] = { score: Math.min(1, Math.max(0, raw > 1 ? raw / 100 : raw)) }
      } else if (raw && typeof raw === 'object') {
        const a = raw as Record<string, unknown>
        if (typeof a['choice'] === 'string') result[id] = { choice: a['choice'], confidence: typeof a['confidence'] === 'number' ? a['confidence'] : 0.8 }
        else if (typeof a['noul'] === 'boolean') result[id] = { noul: a['noul'], confidence: typeof a['confidence'] === 'number' ? a['confidence'] : 0.8 }
        else if (typeof a['noul'] === 'number') result[id] = { noul: a['noul'] >= 0.5, confidence: Math.max(a['noul'], 1 - a['noul']) }
        else if (typeof a['score'] === 'number') result[id] = { score: Math.min(1, Math.max(0, a['score'] > 1 ? a['score'] / 100 : a['score'])) }
      }
    }
    return Object.keys(result).length > 0 ? result : undefined
  } catch {
    return undefined
  }
}

export class JevClient {
  private readonly config: () => JevConfig
  private readonly fetchImpl: typeof fetch
  private readonly env: NodeJS.ProcessEnv
  private readonly now: () => Date
  private readonly candidates: string[]

  constructor(options: JevClientOptions) {
    this.config = options.config
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init))
    this.env = options.env ?? process.env
    this.now = options.now ?? (() => new Date())
    this.candidates = options.candidates ?? AUTO_CANDIDATES
  }

  private apiKey(): string | undefined {
    const name = this.config().apiKeyEnv?.trim()
    if (!name) return undefined
    const value = this.env[name]
    return value && value.trim().length > 0 ? value.trim() : undefined
  }

  private authHeadersFor(base: string): Record<string, string> {
    const key = this.apiKey()
    if (!key) return {}
    // Never leak a configured key to an auto-discovered host: only the explicit
    // base URL (or JEV_URL) origin receives the Authorization header.
    const explicit = this.explicitBase()
    if (!explicit || originOf(explicit) !== originOf(base)) return {}
    return { authorization: `Bearer ${key}` }
  }

  private explicitBase(): string | undefined {
    const config = this.config()
    const envUrl = this.env['JEV_URL']?.trim()
    const base = envUrl || config.baseUrl?.trim()
    return base ? trimSlash(base) : undefined
  }

  /** Candidate base URLs in priority order. */
  private baseCandidates(): string[] {
    const list: string[] = []
    const add = (url: string | undefined): void => {
      if (!url) return
      const normalized = trimSlash(url)
      if (normalized && !list.includes(normalized)) list.push(normalized)
    }
    add(this.explicitBase())
    for (const c of this.candidates) add(c)
    return list
  }

  /** Detect the JEV-9B Core ML protocol from its open /health payload. */
  private async isDecideService(base: string, timeoutMs: number): Promise<boolean> {
    try {
      const response = await this.fetchImpl(`${originOf(base)}/health`, {
        method: 'GET',
        headers: { accept: 'application/json', ...this.authHeadersFor(base) },
        signal: timeoutSignal(Math.min(timeoutMs, 1500)),
      })
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined)
        return false
      }
      return isJev9bHealth(await response.json() as unknown)
    } catch {
      return false
    }
  }

  private async probe(base: string, timeoutMs: number): Promise<{ reachable: boolean; detail: string; latencyMs: number }> {
    const started = Date.now()
    let lastDetail = 'no health endpoint answered'
    for (const url of probeUrls(base)) {
      try {
        const response = await this.fetchImpl(url, {
          method: 'GET',
          headers: { accept: 'application/json', ...this.authHeadersFor(base) },
          signal: timeoutSignal(Math.min(timeoutMs, 1500)),
        })
        if (response.status === 401 || response.status === 403) {
          // The service exists and asks for credentials; the decision call may still work with a key.
          return { reachable: true, detail: `HTTP ${response.status} (auth required)`, latencyMs: Date.now() - started }
        }
        if (response.status >= 200 && response.status < 500 && response.status !== 404 && response.status !== 405) {
          await response.body?.cancel().catch(() => undefined)
          return { reachable: true, detail: `HTTP ${response.status} from ${url}`, latencyMs: Date.now() - started }
        }
        lastDetail = `HTTP ${response.status} from ${url}`
      } catch (error) {
        lastDetail = errorText(error)
      }
    }
    return { reachable: false, detail: lastDetail, latencyMs: Date.now() - started }
  }

  /** Resolve the active base/mode. Explicit modes try even if health probing fails. */
  private async resolveTarget(timeoutMs: number): Promise<{
    base?: string
    mode: JevMode
    reachable: boolean
    detail: string
    latencyMs: number
    endpoint?: string
  }> {
    const config = this.config()
    if (!config.enabled || config.mode === 'heuristic') {
      return { mode: 'heuristic', reachable: false, detail: 'Jev disabled or heuristic mode selected', latencyMs: 0 }
    }
    if (config.mode === 'systemone' || config.mode === 'openai' || config.mode === 'decide') {
      const base = this.explicitBase() ?? this.baseCandidates()[0]
      if (!base) {
        return { mode: config.mode, reachable: false, detail: 'No Jev base URL configured (set jev.baseUrl or JEV_URL)', latencyMs: 0 }
      }
      const probe = await this.probe(base, timeoutMs)
      const endpoint = config.mode === 'decide' ? decideUrl(config, base) : config.mode === 'systemone' ? systemOneUrl(config, base) : openaiUrl(base)
      // Explicit modes still attempt the decision call even if no health probe answered;
      // a successful call marks the status reachable. This keeps JevStyle/Kev usable
      // when their health path differs from our probes.
      return { base, mode: config.mode, reachable: probe.reachable, detail: probe.detail, latencyMs: probe.latencyMs, endpoint }
    }
    // auto: prefer explicit base, then local System One candidates; pick the first
    // reachable. AutoJev (9527/9526) is an LLM gateway, not System One: it is used
    // only when mode is explicitly openai.
    const explicitAuto = this.explicitBase()
    if (explicitAuto && isLikelyAutoJev(explicitAuto)) {
      return {
        base: explicitAuto,
        mode: 'auto',
        reachable: false,
        detail: 'AutoJev at ' + explicitAuto + ' is an LLM router, not System One; select mode "openai" to use it or point baseUrl at JevStyle (:8765) / Kev (:8009)',
        latencyMs: 0,
      }
    }
    let lastDetail = 'no candidate reachable'
    let lastLatency = 0
    for (const base of this.baseCandidates()) {
      if (isLikelyAutoJev(base)) {
        lastDetail = 'AutoJev on ' + base + ' is an LLM router; select mode "openai" to use it'
        continue
      }
      const probe = await this.probe(base, timeoutMs)
      lastDetail = probe.detail
      lastLatency = probe.latencyMs
      if (probe.reachable) {
        if (await this.isDecideService(base, timeoutMs)) {
          return {
            base,
            mode: 'decide',
            reachable: true,
            detail: probe.detail + ' (JEV-9B Core ML /decide)',
            latencyMs: probe.latencyMs,
            endpoint: decideUrl(config, base),
          }
        }
        return {
          base,
          mode: 'systemone',
          reachable: true,
          detail: probe.detail,
          latencyMs: probe.latencyMs,
          endpoint: systemOneUrl(config, base),
        }
      }
    }
    return { mode: config.mode, reachable: false, detail: lastDetail, latencyMs: lastLatency }
  }

  private statusFor(target: Awaited<ReturnType<JevClient['resolveTarget']>>, configured: boolean, model?: string): JevStatus {
    return {
      configured,
      reachable: target.reachable,
      mode: target.mode,
      ...(target.endpoint !== undefined ? { endpoint: target.endpoint } : {}),
      ...(model !== undefined ? { model } : {}),
      checkedAt: this.now().toISOString(),
      latencyMs: target.latencyMs,
      ...(target.detail ? { detail: target.detail } : {}),
    }
  }

  /** Health/status probe used by the settings UI and run creation. */
  async check(): Promise<JevStatus> {
    const config = this.config()
    const target = await this.resolveTarget(config.timeoutMs)
    const configured = Boolean(config.enabled && config.mode !== 'heuristic' && (this.explicitBase() || target.base))
    const model = defaultModelFor(config, config.mode === 'openai' || target.mode === 'openai' ? 'openai' : target.mode === 'decide' ? 'decide' : 'systemone')
    return this.statusFor(target, configured, model)
  }

  /** Ask Jev for a bounded routing decision. Never throws. */
  async decide(request: string, catalog: RouterCatalog): Promise<JevAttempt> {
    const config = this.config()
    const target = await this.resolveTarget(config.timeoutMs)
    const configured = Boolean(config.enabled && config.mode !== 'heuristic')
    const defaultModel = defaultModelFor(config, target.mode === 'openai' ? 'openai' : target.mode === 'decide' ? 'decide' : 'systemone')
    const status = this.statusFor(target, configured, defaultModel)
    if (!config.enabled || config.mode === 'heuristic') {
      return { ok: false, status, error: 'jev-disabled' }
    }
    if (!target.base || !target.endpoint) {
      return { ok: false, status, error: 'no-endpoint' }
    }
    if (config.mode === 'auto' && !target.reachable) {
      return { ok: false, status, error: 'unreachable' }
    }
    let payload: JevRequestPayload
    try {
      payload = buildJevRequest(request, catalog)
    } catch (error) {
      return { ok: false, status, error: `catalog-error: ${errorText(error)}` }
    }
    const started = Date.now()
    try {
      if (target.mode === 'openai') {
        const prompt = buildOpenAiPrompt(payload)
        const response = await this.fetchImpl(target.endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            ...this.authHeadersFor(target.base),
          },
          body: JSON.stringify({
            model: defaultModel,
            temperature: 0,
            messages: [
              { role: 'system', content: 'You are a routing classifier. Answer only with a JSON object mapping each question id to its answer. Do not add prose.' },
              { role: 'user', content: prompt },
            ],
          }),
          signal: timeoutSignal(config.timeoutMs),
        })
        if (!response.ok) {
          const detail = await readErrorBody(response)
          return { ok: false, status, endpoint: target.endpoint, mode: target.mode, model: defaultModel, error: `http-${response.status}${detail ? `: ${detail}` : ''}` }
        }
        const body = await response.json() as Record<string, unknown>
        const choice = Array.isArray(body['choices']) ? body['choices'][0] as Record<string, unknown> | undefined : undefined
        const message = choice && typeof choice['message'] === 'object' ? choice['message'] as Record<string, unknown> : undefined
        const content = typeof message?.['content'] === 'string' ? message['content'] : ''
        const answers = parseJsonAnswerMap(content)
        const latencyMs = Date.now() - started
        if (!answers) {
          return { ok: false, status, endpoint: target.endpoint, mode: target.mode, model: defaultModel, latencyMs, error: 'invalid-answer-json' }
        }
        return {
          ok: true,
          status: { ...status, reachable: true, latencyMs, endpoint: target.endpoint, model: defaultModel },
          answers,
          endpoint: target.endpoint,
          mode: 'openai',
          model: defaultModel,
          latencyMs,
          llmRouter: true,
        }
      }
      if (target.mode === 'decide') {
        const built = buildDecideRequest(payload)
        const response = await this.fetchImpl(target.endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            ...this.authHeadersFor(target.base),
          },
          // JEV-9B /decide accepts { state, questions[] }; the model is fixed by the server.
          body: JSON.stringify({ state: built.state, questions: built.questions }),
          signal: timeoutSignal(config.timeoutMs),
        })
        if (!response.ok) {
          const detail = await readErrorBody(response)
          return { ok: false, status, endpoint: target.endpoint, mode: target.mode, model: defaultModel, error: `http-${response.status}${detail ? `: ${detail}` : ''}` }
        }
        const body = await response.json() as Record<string, unknown>
        if (body && body['ok'] === false) {
          return { ok: false, status, endpoint: target.endpoint, mode: target.mode, model: defaultModel, error: `decide-error: ${String(body['error'] ?? 'unknown')}` }
        }
        const answers = normalizeDecideAnswers(body, built.plan)
        const latencyMs = Date.now() - started
        if (!answers) {
          return { ok: false, status, endpoint: target.endpoint, mode: target.mode, model: defaultModel, latencyMs, error: 'invalid-answer-shape' }
        }
        const model = typeof body['model'] === 'string' && body['model'].trim() !== '' ? body['model'] : defaultModel
        return {
          ok: true,
          status: { ...status, reachable: true, latencyMs, endpoint: target.endpoint, model },
          answers,
          endpoint: target.endpoint,
          mode: 'decide',
          model,
          latencyMs,
        }
      }
      const questions: Record<string, unknown> = {}
      for (const q of payload.questions) questions[q.id] = toSystemOneQuestion(q)
      const response = await this.fetchImpl(target.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...this.authHeadersFor(target.base),
        },
        body: JSON.stringify({
          model: defaultModel,
          state: payload.state,
          questions,
        }),
        signal: timeoutSignal(config.timeoutMs),
      })
      if (!response.ok) {
        const detail = await readErrorBody(response)
        return { ok: false, status, endpoint: target.endpoint, mode: target.mode, model: defaultModel, error: `http-${response.status}${detail ? `: ${detail}` : ''}` }
      }
      const body = await response.json() as unknown
      const answers = normalizeSystemOneAnswers(body)
      const latencyMs = Date.now() - started
      if (!answers) {
        return { ok: false, status, endpoint: target.endpoint, mode: target.mode, model: defaultModel, latencyMs, error: 'invalid-answer-shape' }
      }
      return {
        ok: true,
        status: { ...status, reachable: true, latencyMs, endpoint: target.endpoint, model: defaultModel },
        answers,
        endpoint: target.endpoint,
        mode: 'systemone',
        model: defaultModel,
        latencyMs,
      }
    } catch (error) {
      const latencyMs = Date.now() - started
      const message = errorText(error)
      return {
        ok: false,
        status: { ...status, latencyMs, detail: message },
        endpoint: target.endpoint,
        mode: target.mode,
        model: defaultModel,
        latencyMs,
        error: message === 'timeout' ? 'timeout' : `network: ${message}`,
      }
    }
  }
}

export interface DecideOption {
  choice: string
  label: string
}

export interface DecidePlanEntry {
  id: string
  type: JevQuestion['type']
  options?: DecideOption[]
}

export interface DecideRequest {
  state: string
  questions: Record<string, unknown>[]
  plan: DecidePlanEntry[]
}

function clipText(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** Build the JEV-9B Core ML /decide payload: compact state + explicit option lists. */
export function buildDecideRequest(payload: JevRequestPayload): DecideRequest {
  const root = payload.state as Record<string, unknown>
  const catalog = root['catalog'] && typeof root['catalog'] === 'object' ? root['catalog'] as Record<string, unknown> : {}
  const playbooks = Array.isArray(catalog['playbooks']) ? catalog['playbooks'] as Record<string, unknown>[] : []
  const playbookById = new Map<string, { title: string; description: string }>()
  for (const item of playbooks) {
    if (typeof item['id'] !== 'string') continue
    playbookById.set(item['id'], {
      title: typeof item['title'] === 'string' ? item['title'] : item['id'],
      description: typeof item['description'] === 'string' ? item['description'] : '',
    })
  }
  const questions: Record<string, unknown>[] = []
  const plan: DecidePlanEntry[] = []
  const DEPTH_LABELS: Record<string, string> = {
    light: 'light — quick sanity check only',
    standard: 'standard — normal independent review',
    strict: 'strict — deep independent review with evidence and final gate',
  }
  for (const q of payload.questions) {
    if (q.type === 'choice') {
      let options: DecideOption[]
      if (q.id === 'playbook') {
        options = (q.choices ?? []).map(choice => {
          if (choice === 'abstain') return { choice, label: 'abstain — none of these fits; fall back to heuristics' }
          const info = playbookById.get(choice)
          const title = info ? clipText(info.title, 24) : choice
          const desc = info ? clipText(info.description, 44) : ''
          return { choice, label: `${choice} — ${title}${desc ? ': ' + desc : ''}` }
        })
      } else if (q.id === 'review_depth') {
        options = (q.choices ?? []).map(choice => ({ choice, label: DEPTH_LABELS[choice] ?? choice }))
      } else {
        options = (q.choices ?? []).map(choice => ({ choice, label: choice }))
      }
      questions.push({ kind: 'choice', text: q.prompt, options: options.map(option => option.label) })
      plan.push({ id: q.id, type: 'choice', options })
    } else if (q.type === 'noul') {
      questions.push({ kind: 'noul', text: q.prompt })
      plan.push({ id: q.id, type: 'noul' })
    } else {
      questions.push({ kind: 'score', text: q.prompt + ' (0 = low, 5 = high)' })
      plan.push({ id: q.id, type: 'score' })
    }
  }
  const hint = root['heuristicHint'] && typeof root['heuristicHint'] === 'object' ? root['heuristicHint'] as Record<string, unknown> : {}
  const request = typeof root['request'] === 'string' ? root['request'] : ''
  // JEV-9B has a 256-token bucket per rendered question (state + question +
  // options); keep the shared state compact and let questions carry details.
  const state = [
    'User request: ' + clipText(request, 200),
    'Hint: playbook=' + String(hint['playbookId'] ?? '?') + '; review=' + String(hint['reviewDepth'] ?? '?') + '. Choose explicit options; abstain if none fits; role/skill answers only add.',
  ].join('\n')
  return { state, questions, plan }
}

/** Normalize JEV-9B Core ML decisions (ordered like questions) into the core dialect. */
export function normalizeDecideAnswers(raw: unknown, plan: readonly DecidePlanEntry[]): JevAnswers | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const record = raw as Record<string, unknown>
  if (record['ok'] === false) return undefined
  const decisions = record['decisions']
  if (!Array.isArray(decisions)) return undefined
  const result: JevAnswers = {}
  for (let i = 0; i < plan.length; i += 1) {
    const entry = plan[i]
    const value = decisions[i]
    if (!entry || value === null || typeof value !== 'object') continue
    const decision = value as Record<string, unknown>
    const probabilities = Array.isArray(decision['probabilities'])
      ? decision['probabilities'].map(n => typeof n === 'number' && Number.isFinite(n) ? n : Number.NaN)
      : []
    const returnedOptions = Array.isArray(decision['options']) ? decision['options'].map(String) : []
    const choiceText = typeof decision['choice'] === 'string' ? decision['choice'] : ''
    if (entry.type === 'choice') {
      const options = entry.options ?? []
      let idx = choiceText && returnedOptions.length > 0 ? returnedOptions.indexOf(choiceText) : -1
      if (idx < 0 && choiceText) idx = options.findIndex(option => option.label === choiceText || option.choice === choiceText)
      if (idx < 0 && choiceText) {
        const bare = (choiceText.split(' — ')[0] ?? choiceText).trim()
        idx = options.findIndex(option => option.choice === bare)
      }
      if (idx < 0 && !choiceText && probabilities.length > 0) {
        let best = -1
        for (let p = 0; p < probabilities.length; p += 1) {
          const pv = probabilities[p]
          const bv = best >= 0 ? probabilities[best] : undefined
          if (pv !== undefined && Number.isFinite(pv) && (best < 0 || (bv !== undefined && pv > bv))) best = p
        }
        idx = best
      }
      const selected = idx >= 0 ? options[idx] : undefined
      if (!selected) continue
      const selectedProb = probabilities[idx]
      let confidence: number | undefined = selectedProb !== undefined && Number.isFinite(selectedProb) ? selectedProb : undefined
      if (confidence === undefined && typeof decision['confidence'] === 'number' && Number.isFinite(decision['confidence'])) confidence = decision['confidence']
      if (confidence === undefined && probabilities.some(Number.isFinite)) confidence = Math.max(...probabilities.filter(Number.isFinite))
      result[entry.id] = { choice: selected.choice, ...(confidence !== undefined ? { confidence: clamp01(confidence) } : {}) }
      continue
    }
    if (entry.type === 'noul') {
      let pTrue: number | undefined
      if (typeof decision['yes'] === 'number' && Number.isFinite(decision['yes'])) pTrue = clamp01(decision['yes'])
      else {
        const iTrue = returnedOptions.findIndex(option => option.trim().toLowerCase() === 'true')
        const trueProb = iTrue >= 0 ? probabilities[iTrue] : undefined
        if (trueProb !== undefined && Number.isFinite(trueProb)) pTrue = clamp01(trueProb)
        else if (typeof decision['choice'] === 'string') {
          const c = decision['choice'].trim().toLowerCase()
          if (c === 'true') pTrue = 1
          else if (c === 'false') pTrue = 0
        }
      }
      if (pTrue === undefined) continue
      result[entry.id] = { noul: pTrue >= 0.5, confidence: Math.max(pTrue, 1 - pTrue) }
      continue
    }
    let rawScore: number | undefined
    if (typeof decision['expected_score'] === 'number' && Number.isFinite(decision['expected_score'])) rawScore = decision['expected_score']
    else if (typeof decision['choice'] === 'string' && /^-?\d+(\.\d+)?$/.test(decision['choice'].trim())) rawScore = Number(decision['choice'])
    else if (typeof decision['choice'] === 'number' && Number.isFinite(decision['choice'])) rawScore = decision['choice']
    if (rawScore === undefined) continue
    result[entry.id] = { score: clamp01(rawScore / DECIDE_SCORE_MAX) }
  }
  return Object.keys(result).length > 0 ? result : undefined
}

function buildOpenAiPrompt(payload: JevRequestPayload): string {
  const lines: string[] = []
  lines.push('Route the user request using the catalog below. Return JSON only, e.g. {"playbook":{"choice":"coding","confidence":0.8},"needs_code":{"noul":true,"confidence":0.9}}.')
  lines.push('')
  lines.push('QUESTIONS:')
  for (const q of payload.questions) {
    if (q.type === 'choice') lines.push(`- ${q.id} (choice): ${q.prompt} Options: ${(q.choices ?? []).join(', ')}`)
    else if (q.type === 'noul') lines.push(`- ${q.id} (noul): ${q.prompt} Answer true/false.`)
    else lines.push(`- ${q.id} (score): ${q.prompt} Answer a number 0..1.`)
  }
  lines.push('')
  lines.push('STATE:')
  lines.push(JSON.stringify(payload.state, null, 2).slice(0, 24_000))
  return lines.join('\n')
}