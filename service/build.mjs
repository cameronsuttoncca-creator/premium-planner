// npm run service:build   makes paste-into-cloudflare.js: the whole service, connector included, in one file.
import { readFileSync, writeFileSync } from 'node:fs'
import { argv } from 'node:process'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const FILE = here('./paste-into-cloudflare.js')

export async function wholeService() {
  const { output } = await build({ root: here('..'), configFile: false, logLevel: 'error', build: { ssr: here('../connector/worker.js'), write: false, minify: false, target: 'es2022' } })
  if (output.length !== 1) throw new Error('The service should fit in one file')
  return `// The planner's service, ready to paste into Cloudflare (see SETUP.md). Made by \`npm run service:build\`:\n// change worker.js here, or the files in /connector, instead of this one.\n\n${output[0].code}`
}
export const savedFile = () => readFileSync(FILE, 'utf8')

if (argv[1] === fileURLToPath(import.meta.url)) writeFileSync(FILE, await wholeService())
