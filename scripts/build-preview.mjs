/**
 * Bundle the standalone preview: React + the canvas + the mock client into
 * preview/dist/app.js (IIFE, React bundled), and copy the HTML shell to
 * preview/dist/index.html.
 *
 * Usage: node scripts/build-preview.mjs
 */
import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = resolve(root, 'preview/dist')
const outFile = resolve(outDir, 'app.js')

await mkdir(outDir, { recursive: true })

const result = await build({
  entryPoints: [resolve(root, 'preview/main.tsx')],
  outfile: outFile,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2022'],
  jsx: 'automatic',
  minify: false,
  sourcemap: false,
  legalComments: 'none',
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  logLevel: 'info',
})

if (result.errors.length > 0) {
  console.error('Preview build failed.')
  process.exit(1)
}

const html = await readFile(resolve(root, 'preview/index.html'), 'utf8')
await writeFile(resolve(outDir, 'index.html'), html, 'utf8')

console.log('Preview built:')
console.log('  preview/dist/app.js')
console.log('  preview/dist/index.html')
console.log('Serve it with: node scripts/serve-preview.mjs  (http://127.0.0.1:4173)')
