/**
 * JEV-9B Core ML `/decide` payload builder and transport compaction.
 *
 * JEV-9B renders each question into a 256-token bucket (state + question +
 * options). Long playbook descriptions pushed the playbook question over the
 * bucket (`tooLong(tokens: 288, bucket: 256)`), so normal payloads use short
 * `id — title` labels without descriptions and a compact state; a `tooLong`
 * rejection is retried once with an ids-only compact payload.
 */
import type { JevRequestPayload } from '../core/types.ts'

export interface DecideOption {
  choice: string
  label: string
}

export interface DecidePlanEntry {
  id: string
  type: 'choice' | 'noul' | 'score'
  options?: DecideOption[]
}

export interface DecideRequest {
  state: string
  questions: Record<string, unknown>[]
  plan: DecidePlanEntry[]
}

export interface DecidePostResult {
  transportOk: boolean
  status: number
  body?: Record<string, unknown>
  detail?: string
}

export type DecidePost = (request: { state: string; questions: Record<string, unknown>[] }) => Promise<DecidePostResult>

export interface DecideOutcome extends DecidePostResult {
  built: DecideRequest
  retriedCompact: boolean
}

const DEPTH_LABELS: Record<string, string> = {
  light: 'light — quick sanity check only',
  standard: 'standard — normal independent review',
  strict: 'strict — deep independent review with evidence and final gate',
}

function clipText(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

function shorten(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

function hintText(value: unknown): string {
  return typeof value === 'string' && value !== '' ? value : '?'
}

function playbookOptions(choices: readonly string[], titles: ReadonlyMap<string, string>, compact: boolean): DecideOption[] {
  return choices.map(choice => {
    if (choice === 'abstain') return { choice, label: compact ? 'abstain' : 'abstain — none fits' }
    if (compact) return { choice, label: choice }
    const title = titles.get(choice)
    return { choice, label: choice + ' — ' + (title === undefined ? choice : clipText(title, 20)) }
  })
}

function choiceOptions(id: string, choices: readonly string[], titles: ReadonlyMap<string, string>, compact: boolean): DecideOption[] {
  if (id === 'playbook') return playbookOptions(choices, titles, compact)
  if (id === 'review_depth') return choices.map(choice => ({ choice, label: compact ? choice : (DEPTH_LABELS[choice] ?? choice) }))
  return choices.map(choice => ({ choice, label: choice }))
}

function buildQuestion(
  q: JevRequestPayload['questions'][number],
  titles: ReadonlyMap<string, string>,
  compact: boolean,
): { question: Record<string, unknown>; entry: DecidePlanEntry } {
  if (q.type === 'choice') {
    const options = choiceOptions(q.id, q.choices ?? [], titles, compact)
    return {
      question: { kind: 'choice', text: compact ? shorten(q.prompt, 96) : q.prompt, options: options.map(option => option.label) },
      entry: { id: q.id, type: 'choice', options },
    }
  }
  if (q.type === 'noul') return { question: { kind: 'noul', text: compact ? shorten(q.prompt, 90) : q.prompt }, entry: { id: q.id, type: 'noul' } }
  return { question: { kind: 'score', text: (compact ? shorten(q.prompt, 90) : q.prompt) + ' (0 = low, 5 = high)' }, entry: { id: q.id, type: 'score' } }
}

function playbookTitles(payload: JevRequestPayload): Map<string, string> {
  const root = payload.state
  const catalog = root['catalog'] !== null && typeof root['catalog'] === 'object' ? root['catalog'] as Record<string, unknown> : {}
  const playbooks = Array.isArray(catalog['playbooks']) ? catalog['playbooks'] as Record<string, unknown>[] : []
  const titles = new Map<string, string>()
  for (const item of playbooks) {
    if (typeof item['id'] === 'string') titles.set(item['id'], typeof item['title'] === 'string' ? item['title'] : item['id'])
  }
  return titles
}

function decideState(root: JevRequestPayload['state'], compact: boolean): string {
  const hint = root['heuristicHint'] !== null && typeof root['heuristicHint'] === 'object' ? root['heuristicHint'] as Record<string, unknown> : {}
  const request = typeof root['request'] === 'string' ? root['request'] : ''
  const hintLine = 'Hint: playbook=' + hintText(hint['playbookId']) + '; review=' + hintText(hint['reviewDepth']) + '.'
  if (compact) return 'User request: ' + clipText(request, 80) + '\n' + hintLine
  return 'User request: ' + clipText(request, 140) + '\n' + hintLine + ' Pick explicit options; abstain if none fits; role/skill answers only add.'
}

/** Build the JEV-9B Core ML /decide payload: compact state + explicit option lists. */
export function buildDecideRequest(payload: JevRequestPayload, options: { compact?: boolean } = {}): DecideRequest {
  const compact = options.compact === true
  const titles = playbookTitles(payload)
  const questions: Record<string, unknown>[] = []
  const plan: DecidePlanEntry[] = []
  for (const q of payload.questions) {
    const built = buildQuestion(q, titles, compact)
    questions.push(built.question)
    plan.push(built.entry)
  }
  return { state: decideState(payload.state, compact), questions, plan }
}

function isTooLongBody(body: Record<string, unknown> | undefined): boolean {
  if (body?.['ok'] !== false) return false
  const error = body['error']
  return typeof error === 'string' && /tooLong/i.test(error)
}

/** POST a decide payload; on `tooLong` retry once with the ids-only compact payload. */
export async function postDecideWithCompaction(payload: JevRequestPayload, post: DecidePost): Promise<DecideOutcome> {
  let built = buildDecideRequest(payload)
  let result = await post({ state: built.state, questions: built.questions })
  if (!result.transportOk || !isTooLongBody(result.body)) return { ...result, built, retriedCompact: false }
  built = buildDecideRequest(payload, { compact: true })
  result = await post({ state: built.state, questions: built.questions })
  return { ...result, built, retriedCompact: true }
}
