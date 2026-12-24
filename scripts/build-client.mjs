/**
 * Bundle the browser half of dsh-orchestrator as a DSH lazy-CJS closure
 * factory: window.__ModuleLoader__.load({ id, factory: (require) => ... }).
 *
 * Only platform-baseline modules stay external; everything else is bundled.
 * The browser is not a Node environment: no node built-ins may leak in.
 */
import { build } from 'esbuild'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outIndex = process.argv.indexOf('--outfile')
const outfile = outIndex !== -1 && process.argv[outIndex + 1] !== undefined ? resolve(root, process.argv[outIndex + 1]) : resolve(root, 'lib/client.js')
await mkdir(dirname(outfile), { recursive: true })
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))

/** Platform seed modules DSH provides through the module loader (0.2.2-rc.3). */
const PLATFORM_MODULES = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  'zod',
  '@tanstack/react-virtual',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-dockkit',
]

await build({
  entryPoints: [resolve(root, 'src/client/index.tsx')],
  outfile,
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: ['es2022'],
  jsx: 'automatic',
  external: PLATFORM_MODULES,
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV ?? 'production'),
  },
  banner: {
    js: [
      'window.__ModuleLoader__.load({',
      '  id: ' + JSON.stringify(pkg.name) + ',',
      '  factory: (require) => {',
      '    var module = { exports: {} };',
      '    var exports = module.exports;',
    ].join('\n'),
  },
  footer: {
    js: '    return module.exports;\n  },\n});',
  },
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
})