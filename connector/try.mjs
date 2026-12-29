// npm run connector:try   puts the connector together and runs it on this computer. See README.md.
import { build } from 'vite'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const outDir = here('../node_modules/.cache/connector-try')
await build({ configFile: false, logLevel: 'error', build: { ssr: here('./try.js'), outDir, emptyOutDir: true, copyPublicDir: false } })
await import(pathToFileURL(`${outDir}/try.js`).href)
