/**
 * Build the browser half as a DSH client-modules CJS closure factory.
 *
 * DSH 0.2.2-rc.3 serves client bundles as classic scripts that call
 * `window.__ModuleLoader__.load({ id, factory })`. The factory receives a
 * synchronous `require` backed by the shell's module table (seed list in
 * packages/client/web platform.ts). Platform modules and React must stay
 * external; everything else is bundled into the closure.
 */
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))

/** DSH 0.2.2-rc.3 browser module-table seed (qJ() in dsh-web-frontend dist). */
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

const banner = [
  '/* dsh-orchestrator-hello client bundle: DSH client-modules closure factory. */',
  'window.__ModuleLoader__.load({',
  `  id: ${JSON.stringify(pkg.name)},`,
  '  factory: (require) => {',
  '    var module = { exports: {} };',
  '    var exports = module.exports;',
].join('\n')

const footer = [
  '    return module.exports;',
  '  },',
  '});',
].join('\n')

await build({
  entryPoints: [resolve(root, 'src/client/index.tsx')],
  outfile: resolve(root, 'lib/client.js'),
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: ['es2022'],
  jsx: 'automatic',
  external: PLATFORM_MODULES,
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  banner: { js: banner },
  footer: { js: footer },
  sourcemap: false,
  minify: false,
  legalComments: 'none',
  logLevel: 'info',
})
