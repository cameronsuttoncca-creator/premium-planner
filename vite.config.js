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
      // "Hey Jarvis" (Step 273) and reading your papers (Step 291) need big files, fetched and kept only on devices that
      // turn them on (keptFiles.js). The PDF reader is fetched when a PDF is added.
      const files = [...built.map((f) => f.fileName).filter((f) => !/\.(wasm|onnx)$|\/(minilm-words|openPdf|pdf\.worker)[^/]*$/.test(f)), ...PUBLIC_FILES].sort()
      const source = readFileSync('src/service-worker.js', 'utf8')
        .replace("const VERSION = 'dev'", `const VERSION = '${hash.digest('hex').slice(0, 12)}'`)
        .replace('const FILES = []', `const FILES = ${JSON.stringify(files)}`)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

// Which sites the built app may load from or talk to (Step 220). The browser blocks everything else, so
// even code that shouldn't be there couldn't send your data anywhere new. Add a site here when a feature needs one.
function onlyKnownSites() {
  return {
    name: 'premium-planner-known-sites',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const service = html.match(/name="sign-in-service" content="(https:\/\/[^"/]+)/)?.[1] ?? ''
        const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`)
        const policy = [
          "default-src 'self'",
          `script-src 'self' ${inline.join(' ')} https://accounts.google.com`,
          "style-src 'self' 'unsafe-inline' https://accounts.google.com",
          "img-src 'self' data: blob: https://covers.openlibrary.org https://archive.org https://*.archive.org", // covers are kept at archive.org
          `connect-src 'self' ${service} https://accounts.google.com https://oauth2.googleapis.com https://www.googleapis.com https://sheets.googleapis.com https://*.googleusercontent.com https://openlibrary.org`,
          "media-src 'self' blob: data:", // JARVIS's Draco voice (Step 274)
          'frame-src https://accounts.google.com',
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'self'",
        ].join('; ')
        const charset = '<meta charset="UTF-8" />'
        if (!html.includes(charset)) throw new Error('index.html has no charset line to put the content policy after')
        return html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`)
      },
    },
  }
}

// base: './' lets the built app work from any web address
// (for example GitHub Pages at username.github.io/premium-planner/).
export default defineConfig({
  plugins: [react(), onlyKnownSites(), offlineHelper()],
  base: './',
  test: {
    include: ['src/**/*.test.js', 'service/**/*.test.js', 'connector/**/*.test.js'],
  },
})
