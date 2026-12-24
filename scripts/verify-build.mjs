/**
 * HMR-safe build verification: compile host (tsc) and client (esbuild) into a temp directory,
 * run scripts/verify.mjs against that build, then clean up. Never writes the live lib/ of the
 * linked plugin repo, so pnpm verify does not trigger DSH client HMR (plugin UI reload/chat jump).
 */
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc')

function run(args, env = {}) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })
  return result.status ?? 1
}

async function main() {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-orchestrator-verify-'))
  const lib = join(dir, 'lib')
  try {
    // Resolve runtime deps (cordis, react, ...) from the repo node_modules when verify.mjs imports the temp host entry.
    await symlink(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir')
    await mkdir(lib, { recursive: true })
    const host = run([tsc, '-p', 'tsconfig.build.json', '--outDir', lib, '--declarationDir', join(lib, 'types')])
    if (host !== 0) return host
    const client = run([join(root, 'scripts', 'build-client.mjs'), '--outfile', join(lib, 'client.js')])
    if (client !== 0) return client
    return run([join(root, 'scripts', 'verify.mjs')], { ORCHESTRATOR_LIB_DIR: lib })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

process.exitCode = await main()
