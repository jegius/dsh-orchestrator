#!/usr/bin/env node
/**
 * Build a distributable dsh-orchestrator archive from the repo's built output.
 *
 * Outputs:
 *   dist/dsh-orchestrator-<version>.tgz — installable archive with lib/, skills/,
 *     locale/, cordis.patch.yml, docs/INSTALL.md, scripts/install-release.sh,
 *     README.md, LICENSE and a rewritten package.json.
 *   dist/SHA256SUMS — "<sha256>  dsh-orchestrator-<version>.tgz".
 *
 * The archived package.json is pruned so the tarball installs as a local DSH
 * plugin without build tooling: devDependencies, npm scripts and unused runtime
 * dependencies are dropped; exports, dsh, engines and peerDependencies stay.
 * Runtime imports of lib/ are checked against the kept dependency/peer sets so
 * a newly used package cannot silently vanish from the archive.
 *
 * Requires a prior build (pnpm build): no dev dependencies are used here, only
 * Node builtins and the system tar.
 *
 * Usage: node scripts/package-release.mjs [--out-dir <dir>] [--help]
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGE_NAME = 'dsh-orchestrator'
const VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
/** Static/dynamic import and require forms; anchored so string literals like 'from' do not match. */
const IMPORT_PATTERNS = [
  /(?:^|\n)[ \t]*import\s+(?:type\s+)?(?:[\w*{}\n\r\t, $]+?\s+from\s+)?['"]([^'"]+)['"]/g,
  /(?:^|\n)[ \t]*export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/g,
  /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
]
const BUILTINS = new Set([...builtinModules, ...builtinModules.map(name => 'node:' + name)])
const USAGE = [
  'Usage: node scripts/package-release.mjs [--out-dir <dir>] [--help]',
  '',
  'Builds dist/dsh-orchestrator-<version>.tgz and dist/SHA256SUMS from the current',
  'lib/, skills/, locale/, cordis.patch.yml, README.md, LICENSE and docs/INSTALL.md.',
  'Run "pnpm build" (or "pnpm verify") first.',
].join('\n')

function fail(message) {
  console.error('package-release: ' + message)
  process.exit(1)
}

function parseArgs(argv) {
  let outDir = join(ROOT, 'dist')
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      console.log(USAGE)
      process.exit(0)
    } else if (arg === '--out-dir') {
      const value = argv[index + 1]
      if (value === undefined || value === '') fail('--out-dir needs a directory')
      outDir = resolve(value)
      index += 1
    } else if (arg.startsWith('--out-dir=')) {
      const value = arg.slice('--out-dir='.length)
      if (value === '') fail('--out-dir needs a directory')
      outDir = resolve(value)
    } else {
      fail('unknown argument: ' + arg + ' (try --help)')
    }
  }
  return { outDir }
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    fail('cannot read JSON ' + relative(ROOT, file) + ': ' + String(error))
  }
}

function walk(dir) {
  const files = []
  if (!existsSync(dir)) return files
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...walk(full))
    else if (entry.isFile()) files.push(full)
  }
  return files
}

function packageNameOf(spec) {
  return spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]
}

/** Bare package imports actually present in the built JS (host modules + client bundle). */
function scanRuntimeImports(dir) {
  const found = new Map()
  for (const file of walk(dir)) {
    if (!/\.[cm]?js$/.test(file)) continue
    const text = readFileSync(file, 'utf8')
    for (const pattern of IMPORT_PATTERNS) {
      for (const match of text.matchAll(pattern)) {
        const spec = match[1]
        if (spec.startsWith('.') || spec.startsWith('/') || BUILTINS.has(spec)) continue
        const name = packageNameOf(spec)
        if (!found.has(name)) found.set(name, new Set())
        found.get(name).add(relative(ROOT, file).split('\\').join('/'))
      }
    }
  }
  return found
}

function buildManifest(pkg, runtimeImports, manifestFiles) {
  const dependencies = pkg.dependencies ?? {}
  const peers = pkg.peerDependencies ?? {}
  for (const [name, files] of runtimeImports) {
    if (Object.hasOwn(dependencies, name) || Object.hasOwn(peers, name)) continue
    fail('lib imports "' + name + '" (' + [...files].join(', ') + '), but it is not declared in dependencies or peerDependencies')
  }
  const keptDependencies = Object.fromEntries(Object.entries(dependencies).filter(([name]) => runtimeImports.has(name)))
  const prunedDependencies = Object.keys(dependencies).filter(name => !Object.hasOwn(keptDependencies, name))
  const manifest = {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    type: pkg.type,
    main: pkg.main,
    types: pkg.types,
    exports: pkg.exports,
    files: manifestFiles,
    license: pkg.license,
    engines: pkg.engines,
    dsh: pkg.dsh,
    dependencies: keptDependencies,
    peerDependencies: pkg.peerDependencies,
  }
  if (pkg.private === true) manifest.private = true
  return { manifest, prunedDependencies }
}

function copyIntoStage(stageDir, manifestFiles) {
  for (const entry of manifestFiles) {
    const source = join(ROOT, entry)
    if (!existsSync(source)) fail('missing build input: ' + entry)
    const target = join(stageDir, entry)
    mkdirSync(dirname(target), { recursive: true })
    cpSync(source, target, { recursive: true, filter: path => !path.endsWith('.DS_Store') })
    if (entry === 'scripts/install-release.sh') chmodSync(target, 0o755)
  }
}

function validateStage(stageDir, pkg) {
  const required = ['lib/index.js', 'lib/client.js', 'cordis.patch.yml', 'package.json', 'README.md', 'scripts/install-release.sh', 'skills']
  for (const entry of required) {
    if (!existsSync(join(stageDir, entry))) fail('archive is missing required entry: ' + entry)
  }
  if (pkg.name !== PACKAGE_NAME) fail('package.json name must be ' + PACKAGE_NAME + ', got ' + String(pkg.name))
  if (!VERSION_RE.test(String(pkg.version))) fail('package.json version is not a release version: ' + String(pkg.version))
  if (typeof pkg.engines?.dsh !== 'string' || pkg.engines.dsh === '') fail('package.json engines.dsh is required for DSH compatibility checks')
  const patch = pkg.dsh?.bundle?.patch
  if (typeof patch !== 'string' || !existsSync(join(stageDir, patch))) fail('package.json dsh.bundle.patch does not point to a packaged file')
  if (typeof pkg.exports?.['./client']?.default !== 'string') fail('package.json exports["./client"].default is required by DSH client modules')
  if (typeof pkg.exports?.['.']?.default !== 'string') fail('package.json exports["."].default is required by the DSH loader')
  const patchText = readFileSync(join(stageDir, patch), 'utf8')
  const rowPattern = new RegExp('name:\\s*[\'"]?' + pkg.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\'"]?')
  if (!rowPattern.test(patchText)) fail('cordis.patch.yml has no row whose name equals the package name ' + pkg.name)
  const skills = walk(join(stageDir, 'skills')).filter(file => file.endsWith('SKILL.md'))
  if (skills.length === 0) fail('archive has no built-in skills (skills/*/SKILL.md)')
  return skills.length
}

function tarEntries(stageDir) {
  const topLevel = new Set(['package.json'])
  for (const entry of readdirSync(stageDir)) topLevel.add(entry)
  return [...topLevel].sort()
}

function runTar(stageDir, archivePath) {
  const args = ['-czf', archivePath, '-C', stageDir, ...tarEntries(stageDir)]
  const result = spawnSync('tar', args, { stdio: 'inherit', env: { ...process.env, COPYFILE_DISABLE: '1' } })
  if (result.error) fail('failed to run tar: ' + result.error.message)
  if (result.status !== 0) fail('tar exited with status ' + String(result.status))
}

function main() {
  const { outDir } = parseArgs(process.argv.slice(2))
  const pkg = readJson(join(ROOT, 'package.json'))
  if (pkg.name !== PACKAGE_NAME) fail('package.json name must be ' + PACKAGE_NAME)
  for (const built of ['lib/index.js', 'lib/client.js', 'cordis.patch.yml']) {
    if (!existsSync(join(ROOT, built))) fail('built output is missing (' + built + '); run "pnpm build" first')
  }
  if (!existsSync(join(ROOT, 'scripts/install-release.sh'))) fail('scripts/install-release.sh is missing; the release archive must ship the installer')
  if (!existsSync(join(ROOT, 'README.md'))) fail('README.md is missing')
  const runtimeImports = scanRuntimeImports(join(ROOT, 'lib'))
  const manifestFiles = ['lib', 'skills']
  if (existsSync(join(ROOT, 'locale'))) manifestFiles.push('locale')
  manifestFiles.push('cordis.patch.yml', 'scripts/install-release.sh')
  if (existsSync(join(ROOT, 'docs/INSTALL.md'))) manifestFiles.push('docs/INSTALL.md')
  manifestFiles.push('README.md')
  if (existsSync(join(ROOT, 'LICENSE'))) manifestFiles.push('LICENSE')
  const { manifest, prunedDependencies } = buildManifest(pkg, runtimeImports, manifestFiles)
  mkdirSync(outDir, { recursive: true })
  const stageDir = join(outDir, '.stage-' + String(process.pid))
  rmSync(stageDir, { recursive: true, force: true })
  mkdirSync(stageDir, { recursive: true })
  try {
    copyIntoStage(stageDir, manifestFiles)
    writeFileSync(join(stageDir, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')
    const skillCount = validateStage(stageDir, pkg)
    const archiveName = PACKAGE_NAME + '-' + pkg.version + '.tgz'
    const archivePath = join(outDir, archiveName)
    runTar(stageDir, archivePath)
    const digest = createHash('sha256').update(readFileSync(archivePath)).digest('hex')
    writeFileSync(join(outDir, 'SHA256SUMS'), digest + '  ' + archiveName + '\n')
    const size = statSync(archivePath).size
    console.log('package-release: ' + relative(ROOT, archivePath) + ' (' + String(size) + ' bytes)')
    console.log('package-release: sha256 ' + digest + ' (written to ' + relative(ROOT, join(outDir, 'SHA256SUMS')) + ')')
    console.log('package-release: ' + String(manifestFiles.length) + ' top-level entries, ' + String(skillCount) + ' built-in skills')
    console.log('package-release: kept dependencies: ' + (Object.keys(manifest.dependencies).join(', ') || '(none)'))
    if (prunedDependencies.length > 0) console.log('package-release: pruned unused dependencies: ' + prunedDependencies.join(', '))
    console.log('package-release: pruned devDependencies and npm scripts from the archived package.json')
  } finally {
    rmSync(stageDir, { recursive: true, force: true })
  }
}

main()
