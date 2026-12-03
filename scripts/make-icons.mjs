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

const browser = await chromium.launch()
for (const icon of ICONS) {
  const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } })
  await page.setContent(`<body style="margin:0;background:transparent">${svg(icon)}</body>`)
  await page.screenshot({ path: `public/icons/${icon.file}`, omitBackground: true })
  await page.close()
}
await browser.close()
console.log('Icons written to public/icons/')
