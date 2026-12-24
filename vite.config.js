import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Files in /public that the app needs offline (the rest of the list comes from the build).
const PUBLIC_FILES = ['favicon.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/add-expense.png', 'icons/add-task.png', 'icons/add-note.png', 'icons/badge.png']

// Builds sw.js (the offline helper) from src/service-worker.js, filling in the list of
// files and a version that changes whenever any file changes. A changed sw.js is how
// installed copies of the app find out that a new version was published.
function offlineHelper() {
  return {
    name: 'premium-planner-offline-helper',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const built = Object.values(bundle).filter((f) => !f.fileName.endsWith('.map'))
      const hash = createHash('sha256')
      for (const f of built) hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source)
      for (const f of PUBLIC_FILES) hash.update(f).update(readFileSync(`public/${f}`))
      const files = [...built.map((f) => f.fileName), ...PUBLIC_FILES].sort()
      const source = readFileSync('src/service-worker.js', 'utf8')
        .replace("const VERSION = 'dev'", `const VERSION = '${hash.digest('hex').slice(0, 12)}'`)
        .replace('const FILES = []', `const FILES = ${JSON.stringify(files)}`)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

// base: './' lets the built app work from any web address
// (for example GitHub Pages at username.github.io/premium-planner/).
export default defineConfig({
  plugins: [react(), offlineHelper()],
  base: './',
  test: {
    include: ['src/**/*.test.js', 'service/**/*.test.js'],
  },
})
