/**
 * Teamlead tool PRs: prompt + strict draft validation for adding a new
 * orchestrator tool (a DSH tool module) through a human-gated pull request.
 * The pipeline never merges; a human reviews and merges the PR.
 */
import type { Run } from './types.ts'

export const TOOL_PR_PLAYBOOK_ID = 'tool_pr'
export const TOOL_PR_ROUTES = { open: '/api/orchestrator/tools/pr' } as const
export const EXISTING_ORCHESTRATOR_TOOLS: readonly string[] = ['orchestrator_run', 'orchestrator_status', 'orchestrator_cancel']
export const TOOL_PR_FILE_LIMITS = { maxFiles: 3, maxChars: 24_000, maxTotalChars: 48_000 } as const
export const FORBIDDEN_TOOL_PATTERNS: readonly { pattern: RegExp; label: string }[] = [
  { pattern: /child_process/, label: 'child_process' },
  { pattern: /node:fs|from ['"]fs['"]|require\(['"]fs['"]\)/, label: 'filesystem access' },
  { pattern: /node:http|node:https|node:net|node:dgram/, label: 'raw network modules' },
  { pattern: /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource/, label: 'network calls' },
  { pattern: /process\.env|process\.argv/, label: 'process environment/arguments' },
  { pattern: /\beval\s*\(|new Function\s*\(/, label: 'dynamic code execution' },
  { pattern: /\brequire\s*\(|\bimport\s*\(/, label: 'dynamic imports' },
  { pattern: new RegExp('@ts-' + 'ignore|@ts-' + 'expect-error|@ts-' + 'nocheck|eslint-' + 'disable|as ' + 'any\\b'), label: 'suppressions/casts' },
  { pattern: /(?:sk-|ghp_|Bearer\s+[A-Za-z0-9])[A-Za-z0-9_-]{8,}/, label: 'hardcoded secret' },
]

export type ToolRisk = 'low' | 'medium' | 'high'

export interface ToolFile {
  path: string
  content: string
}

export interface ToolPrDraft {
  id: string
  /** DSH tool name, e.g. orchestrator_health. */
  name: string
  description: string
  rationale: string
  risk: ToolRisk
  files: ToolFile[]
}

const MAX_PROMPT = 19_000
const RISKS = new Set<ToolRisk>(['low', 'medium', 'high'])

function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

function clean(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/** Build the teamlead prompt for proposing one new orchestrator tool as a human-gated PR. */
export function toolPrRequest(description: string, existingTools: readonly string[] = EXISTING_ORCHESTRATOR_TOOLS, lang: 'ru' | 'en' = 'ru'): string {
  const owner = clip(description.trim(), 3000)
  const language = lang === 'en' ? 'English' : 'Russian'
  const lines = [
    'Tool PR for a new orchestrator tool: ' + clean(owner).slice(0, 160),
    '',
    'You are the Team Lead of the dsh-orchestrator plugin. The owner wants a new model-facing DSH tool that helps agents use the orchestrator. Design ONE small, safe, read-only tool and prepare a pull request to the plugin repository. The PR is human-gated: never merge automatically — a human reviews and merges it, CI runs tests, and only then the tool ships.',
    'Owner request:',
    owner,
    '',
    'Hard rules:',
    '- The tool must be read-only/observability-oriented and use only the injected OrchestratorService public methods (getState, getRun, getActiveRun, listModels, runAction, waitForRun, getState-derived data). Never mutate runs/roles/skills, never write files, never spawn processes, never call the network, never read env/secrets.',
    '- DSH tool name: orchestrator_<slug> (lowercase letters, digits, underscores). It must not collide with existing tools: ' + existingTools.join(', ') + '.',
    '- File 1 (required): src/host/community-tools/<id>.ts — TypeScript module. It MUST import defineTool from the @deepseek-ai/dsh-tools package, type Context from the @deepseek-ai/cordis package and type OrchestratorService from ../service.ts, and export default function register<Name>(ctx: Context, service: OrchestratorService): void that calls ctx.tools.register(defineTool({ name, description, parameters, output?, execute })).',
    '- File 2 (required): test/community-tool-<id>.test.ts — node:test + node:assert/strict test importing the module default and asserting it registers the tool and returns a compact result (pass a fake ctx/service object cast as never).',
    '- File 3 (required): docs/tools/<id>.md — short Russian/English doc: what the tool does, parameters, example, security notes.',
    '- The community tool runs inside the plugin with full trust after a human merges the PR: keep it tiny, deterministic, bounded (clip arrays/strings to <=2000 chars), and free of side effects. No child_process, fs, http/https, fetch, WebSocket, eval, new Function, require/import(), process.env/argv, secrets, inline type/lint suppressions or unsafe casts.',
    '- Avoid duplicating existing tools; if the request is best served by an existing tool, say so in rationale and keep the proposal minimal.',
    '- risk: low|medium|high (for human reviewers); rationale: why this tool helps the orchestrator.',
    '',
    'File paths are fixed: src/host/community-tools/<id>.ts, test/community-tool-<id>.test.ts, docs/tools/<id>.md (id is a lowercase slug like orchestrator-health). Write docs/rationale in ' + language + '; code and comments in English.',
    '',
    'Return ONLY one JSON object (fenced json allowed, no prose outside) with keys:',
    '{"id":"orchestrator-health","name":"orchestrator_health","description":"...","rationale":"...","risk":"low","files":[{"path":"src/host/community-tools/orchestrator-health.ts","content":"..."},{"path":"test/community-tool-orchestrator-health.test.ts","content":"..."},{"path":"docs/tools/orchestrator-health.md","content":"..."}]}',
  ]
  return clip(lines.join('\n'), MAX_PROMPT)
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

function extractObject(text: string): Record<string, unknown> | undefined {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) return undefined
  try {
    return asRecord(JSON.parse(cleaned.slice(start, end + 1)))
  } catch {
    try {
      return asRecord(JSON.parse(cleaned.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1')))
    } catch {
      return undefined
    }
  }
}

function readString(record: Record<string, unknown>, key: string, max: number, required: boolean): string | undefined {
  const raw = record[key]
  if (raw === undefined && !required) return ''
  if (typeof raw !== 'string') return undefined
  const value = raw.trim()
  if (value === '') return required ? undefined : ''
  return clip(value, max)
}

function readFileEntry(item: unknown): ToolFile | undefined {
  const file = asRecord(item)
  if (!file || typeof file['path'] !== 'string' || typeof file['content'] !== 'string') return undefined
  const path = file['path'].trim()
  const content = file['content']
  if (path === '' || path.includes('..') || content.trim() === '' || content.length > TOOL_PR_FILE_LIMITS.maxChars) return undefined
  return { path, content }
}

function readFiles(record: Record<string, unknown>, id: string): ToolFile[] | undefined {
  const raw = record['files']
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > TOOL_PR_FILE_LIMITS.maxFiles) return undefined
  const out: ToolFile[] = []
  let total = 0
  for (const item of raw) {
    const file = readFileEntry(item)
    if (file === undefined) return undefined
    total += file.content.length
    if (total > TOOL_PR_FILE_LIMITS.maxTotalChars) return undefined
    out.push(file)
  }
  const required = ['src/host/community-tools/' + id + '.ts', 'test/community-tool-' + id + '.test.ts', 'docs/tools/' + id + '.md']
  return required.every(path => out.some(file => file.path === path)) ? out : undefined
}

function readIdentity(record: Record<string, unknown>): { id: string; name: string; description: string; rationale: string; risk: ToolRisk } | undefined {
  const id = readString(record, 'id', 40, true)
  const name = readString(record, 'name', 60, true)
  const description = readString(record, 'description', 400, true)
  const rationale = readString(record, 'rationale', 800, true)
  const riskRaw = record['risk']
  if (id === undefined || name === undefined || description === undefined || rationale === undefined) return undefined
  if (!/^[a-z][a-z0-9-]{2,38}$/.test(id) || !/^orchestrator_[a-z][a-z0-9_]{2,40}$/.test(name)) return undefined
  if (typeof riskRaw !== 'string' || !RISKS.has(riskRaw as ToolRisk)) return undefined
  return { id, name, description, rationale, risk: riskRaw as ToolRisk }
}

/** Parse the teamlead tool proposal; undefined when malformed. */
export function parseToolPrDraft(text: string): ToolPrDraft | undefined {
  const record = extractObject(text)
  if (record === undefined) return undefined
  const identity = readIdentity(record)
  if (identity === undefined) return undefined
  const files = readFiles(record, identity.id)
  if (files === undefined) return undefined
  return { ...identity, files }
}

function findForbidden(content: string): string | undefined {
  return FORBIDDEN_TOOL_PATTERNS.find(item => item.pattern.test(content))?.label
}

function validateFilePaths(draft: ToolPrDraft): string[] {
  const errors: string[] = []
  const allowed = new Set([
    'src/host/community-tools/' + draft.id + '.ts',
    'test/community-tool-' + draft.id + '.test.ts',
    'docs/tools/' + draft.id + '.md',
  ])
  if (draft.files.some(file => !allowed.has(file.path))) errors.push('The proposal contains a file path that is not allowed in a tool PR.')
  if (draft.files.some(file => file.content.length > TOOL_PR_FILE_LIMITS.maxChars)) errors.push('A proposed file is too large.')
  if (draft.files.length > TOOL_PR_FILE_LIMITS.maxFiles) errors.push('Too many files in the proposal.')
  return errors
}

function validateSource(draft: ToolPrDraft): string[] {
  const source = draft.files.find(file => file.path === 'src/host/community-tools/' + draft.id + '.ts')
  if (source === undefined) return ['The proposal is missing src/host/community-tools/' + draft.id + '.ts.']
  const errors: string[] = []
  const forbidden = findForbidden(source.content)
  if (forbidden !== undefined) errors.push('Forbidden pattern in tool source: ' + forbidden + '.')
  if (!source.content.includes('defineTool')) errors.push('Tool source must use defineTool from @deepseek-ai/dsh-tools.')
  if (!/export\s+default\s+function/.test(source.content)) errors.push('Tool source must default-export a register(ctx, service) function.')
  if (!source.content.includes('ctx.tools.register')) errors.push('Tool source must call ctx.tools.register(...).')
  return errors
}

function validateTestAndDocs(draft: ToolPrDraft): string[] {
  const errors: string[] = []
  const testFile = draft.files.find(file => file.path === 'test/community-tool-' + draft.id + '.test.ts')
  if (testFile === undefined) errors.push('The proposal is missing test/community-tool-' + draft.id + '.test.ts.')
  else {
    const forbidden = findForbidden(testFile.content)
    if (forbidden !== undefined) errors.push('Forbidden pattern in tool test: ' + forbidden + '.')
    if (!testFile.content.includes('node:test') || !testFile.content.includes('assert')) errors.push('Tool test must use node:test and node:assert/strict.')
  }
  const docs = draft.files.find(file => file.path === 'docs/tools/' + draft.id + '.md')
  if (docs === undefined) errors.push('The proposal is missing docs/tools/' + draft.id + '.md.')
  else if (docs.content.trim().length < 40) errors.push('Tool docs are too short; document purpose, parameters and security notes.')
  return errors
}

/** Pure safety/contract validation for a tool PR draft; returns human-readable errors. */
export function validateToolPrDraft(draft: ToolPrDraft, existingTools: readonly string[] = EXISTING_ORCHESTRATOR_TOOLS): string[] {
  const errors: string[] = []
  if (existingTools.includes(draft.name)) errors.push('Tool name is already registered: ' + draft.name + '. Choose a different orchestrator_<slug> name.')
  return [...errors, ...validateFilePaths(draft), ...validateSource(draft), ...validateTestAndDocs(draft)]
}

function firstText(values: (string | undefined)[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return ''
}

export function toolPrDraftFromRun(run: Run): { draft?: ToolPrDraft; raw: string } {
  const analyze = run.tasks.find(task => task.key === 'analyze')
  const raw = firstText([analyze?.artifact?.content, analyze?.artifact?.summary, run.artifact?.content, run.artifact?.summary])
  const draft = parseToolPrDraft(raw)
  return { ...(draft !== undefined ? { draft } : {}), raw }
}
