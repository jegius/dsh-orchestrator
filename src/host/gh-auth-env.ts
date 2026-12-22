/** Propagate the host's authenticated gh token to subagent shells (keyring is not visible to child processes). */
import { execFileSync } from 'node:child_process'

export interface GhTokenState {
  injected?: string | undefined
}

const state: GhTokenState = {}

/** Read the host's gh auth token without printing it; undefined when gh is missing or not logged in. */
export function readHostGhToken(): string | undefined {
  try {
    const output = execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return output === '' ? undefined : output
  } catch {
    return undefined
  }
}

/**
 * Expose the host gh token to children via GH_TOKEN. An externally configured GH_TOKEN/GITHUB_TOKEN wins;
 * a token injected earlier by this module is refreshed when the host login changes. Never logs the token.
 */
function hasExternalToken(env: NodeJS.ProcessEnv, tokenState: GhTokenState): boolean {
  if (env['GITHUB_TOKEN'] !== undefined && env['GITHUB_TOKEN'] !== '') return true
  const current = env['GH_TOKEN']
  return current !== undefined && current !== '' && current !== tokenState.injected
}

export function ensureGhTokenEnv(readToken: () => string | undefined = readHostGhToken, env: NodeJS.ProcessEnv = process.env, tokenState: GhTokenState = state): void {
  if (hasExternalToken(env, tokenState)) return
  const token = readToken()
  if (token === undefined || token === '') return
  env['GH_TOKEN'] = token
  tokenState.injected = token
}
