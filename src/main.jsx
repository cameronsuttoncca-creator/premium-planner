// Starting point: loads the font and styles, starts the offline helper, then shows the App on the page.

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/cormorant-garamond'
import './index.css'
import App from './App.jsx'
import { startAppInstall } from './lib/appInstall'
import { openBigStore } from './lib/bigStore'

// Offline use, new versions and the Install button (see src/lib/appInstall.js).
startAppInstall()

// Step 124: your data lives in the browser's larger store (IndexedDB); it's read into memory
// before the app is drawn, so every page has it straight away.
openBigStore().then(() =>
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
)
