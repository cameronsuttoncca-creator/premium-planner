// Draws the home-screen icons (PNG pictures) from the navy diamond logo.
// Run with: node scripts/make-icons.mjs   (only needed if the logo changes)
// Uses the Playwright browser that the browser tests already use.

import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const NAVY = '#0b1324'
const BLUE = '#5b8cff'

// rounded: the corners are rounded (normal icon). Otherwise the navy fills the whole square,
// and the phone cuts its own shape (Android "maskable" icons, iPhone icons).
// diamond: how much of the width the diamond takes up.
const svg = ({ rounded, diamond }) => {
  const h = (100 * diamond) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
    <rect width="100" height="100" rx="${rounded ? 25 : 0}" fill="${NAVY}"/>
    <path d="M50 ${50 - h}L${50 + h} 50L50 ${50 + h}L${50 - h} 50z" fill="${BLUE}"/>
  </svg>`
}

const ICONS = [
  { file: 'icon-192.png', size: 192, rounded: true, diamond: 0.62 },
  { file: 'icon-512.png', size: 512, rounded: true, diamond: 0.62 },
  // Android may cut maskable icons to a circle, so the diamond stays well inside the middle.
  { file: 'icon-maskable-512.png', size: 512, rounded: false, diamond: 0.46 },
  { file: 'apple-touch-icon.png', size: 180, rounded: false, diamond: 0.56 },
]

// The home-screen shortcuts (Step 185): a white drawing on a navy circle.
const DRAWINGS = {
  'add-expense.png': '<path d="M12 5v14M15.5 8.2c-.7-1-2-1.5-3.5-1.5-2 0-3.5 1-3.5 2.6 0 3.6 7.2 1.8 7.2 5.4 0 1.6-1.6 2.6-3.7 2.6-1.7 0-3.1-.6-3.8-1.7"/>',
  'add-task.png': '<path d="M6.5 12.5l3.800 3.800 7.200-8"/>',
  'add-note.png': '<path d="M7.5 5.5h9v13h-9zM10 9.5h4M10 12.5h4"/>',
}
const drawing = (path) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="100%" height="100%">
    <circle cx="12" cy="12" r="12" fill="${NAVY}"/>
    <g fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(2.4 2.4) scale(.8)">${path}</g>
  </svg>`

const browser = await chromium.launch()
for (const icon of [...ICONS, ...Object.keys(DRAWINGS).map((file) => ({ file, size: 192 }))]) {
  const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } })
  await page.setContent(`<body style="margin:0;background:transparent">${DRAWINGS[icon.file] ? drawing(DRAWINGS[icon.file]) : svg(icon)}</body>`)
  await page.screenshot({ path: `public/icons/${icon.file}`, omitBackground: true })
  await page.close()
}
await browser.close()
console.log('Icons written to public/icons/')
