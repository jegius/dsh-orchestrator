/** Deterministic verification commands for a task: sequential shell runs with timeout/abort evidence. */
import { spawn } from 'node:child_process'
import type { EvidenceItem, ReviewCheck, Task, VerificationCommand } from '../core/types.ts'
import { clip, errorMessage } from './service-helpers.ts'

interface CommandResult {
  passed: boolean
  output: string
}

interface VerificationSummary {
  evidence: EvidenceItem[]
  checks: ReviewCheck[]
}

function evidenceFor(command: VerificationCommand, result: CommandResult): EvidenceItem {
  return { kind: 'command', label: command.name, value: clip(result.output, 8000), passed: result.passed }
}

function checkFor(command: VerificationCommand, result: CommandResult): ReviewCheck {
  return {
    name: 'verify:' + command.name,
    status: result.passed ? 'passed' : 'failed',
    required: command.required,
    command: command.command,
    evidence: clip(result.output, 1200),
  }
}

/** Run every verification command sequentially; aborting skips the remaining commands. */
export async function runVerificationOp(task: Task, runCwd: string | undefined, signal: AbortSignal): Promise<VerificationSummary> {
  const commands = task.verification?.commands ?? []
  if (commands.length === 0) return { evidence: [], checks: [] }
  const cwd = runCwd ?? task.writeScopes[0] ?? process.cwd()
  const summary: VerificationSummary = { evidence: [], checks: [] }
  const runNext = async (index: number): Promise<void> => {
    const command = commands[index]
    if (command === undefined || signal.aborted) return
    const result = await runCommand(command, cwd, signal)
    summary.evidence.push(evidenceFor(command, result))
    summary.checks.push(checkFor(command, result))
    await runNext(index + 1)
  }
  await runNext(0)
  return summary
}

function runCommand(command: VerificationCommand, cwd: string, parent: AbortSignal): Promise<CommandResult> {
  return new Promise((resolve) => {
    const timeoutMs = Math.max(1000, Math.min(command.timeoutMs ?? 120_000, 600_000))
    let output = ''
    let settled = false
    let child: ReturnType<typeof spawn>
    const finish = (passed: boolean): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      parent.removeEventListener('abort', onAbort)
      resolve({ passed, output: output.trim() || (passed ? 'ok (no output)' : 'no output') })
    }
    const onAbort = (): void => {
      try { child?.kill('SIGTERM') } catch { /* ignore */ }
      output += '\n[aborted]'
      finish(false)
    }
    const timer = setTimeout(() => {
      try { child?.kill('SIGTERM') } catch { /* ignore */ }
      output += '\n[timeout after ' + String(timeoutMs) + 'ms]'
      finish(false)
    }, timeoutMs)
    try {
      child = spawn(command.command, { cwd, shell: true, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (error) {
      output = 'spawn failed: ' + errorMessage(error)
      finish(false)
      return
    }
    const append = (chunk: Buffer): void => {
      if (output.length < 16_000) output += chunk.toString('utf8')
    }
    child.stdout?.on('data', append)
    child.stderr?.on('data', append)
    child.on('error', (error) => { output += '\nspawn error: ' + error.message; finish(false) })
    child.on('close', (code, sig) => {
      if (code !== 0 && sig) output += '\n[signal ' + sig + ']'
      finish(code === 0)
    })
    parent.addEventListener('abort', onAbort, { once: true })
    if (parent.aborted) onAbort()
  })
}
