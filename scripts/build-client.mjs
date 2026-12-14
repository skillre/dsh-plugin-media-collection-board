#!/usr/bin/env node
/**
 * Bundle the browser half and wrap it in the DSH client-module envelope.
 *
 * The shell serves every `dsh.client` bundle as one lazy registration:
 *
 *     window.__ModuleLoader__.load({ id, factory: (require) => module.exports })
 *
 * The envelope's `require` only resolves the browser module table, so relative
 * imports must be bundled into one CommonJS body. `react` stays external.
 */
import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const entry = join(root, 'src', 'client', 'index.tsx')
const output = join(root, 'lib', 'client.js')
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))

const result = await build({
  entryPoints: [entry],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  external: ['react'],
  write: false,
  logLevel: 'warning',
  legalComments: 'none',
  jsx: 'transform',
})

const bundle = result.outputFiles?.[0]?.text
if (typeof bundle !== 'string' || bundle === '') throw new Error('esbuild produced no client bundle')

// Embed the bundle verbatim: prefixing lines would alter template literals.
const envelope = `window.__ModuleLoader__.load({
\tid: ${JSON.stringify(pkg.name)},
\tfactory: (require) => {
\t\tvar module = { exports: {} };
\t\tvar exports = module.exports;
${bundle}
\t\treturn module.exports;
\t}
});
`

await mkdir(dirname(output), { recursive: true })
await writeFile(output, envelope, 'utf8')
if (!envelope.includes(bundle)) throw new Error('build-client: the bundle was modified while wrapping it')
process.stdout.write(`built ${output} (${String(envelope.length)} bytes)\n`)
