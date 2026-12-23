// Starting point: loads the font and styles, starts the offline helper, then shows the App on the page.

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import './index.css'
import './meridian.css'
import './styles/home.css'
import './styles/money-a.css'
import './styles/money-b.css'
import './styles/money-c.css'
import './styles/plan-a.css'
import './styles/plan-b.css'
import './styles/life.css'
import './styles/settings.css'
import './styles/life-b.css'
import './styles/global.css'
import App from './App.jsx'
import { startAppInstall } from './lib/appInstall'
import { openBigStore } from './lib/bigStore'
import { StorageBlocked } from './components/StorageBlocked'

// Offline use, new versions and the Install button (see src/lib/appInstall.js).
startAppInstall()

// Step 124: your data lives in the browser's larger store (IndexedDB); it's read into memory
// before the app is drawn, so every page has it straight away. Step 178: if it can't be opened, the
// app says so instead of starting empty.
openBigStore().then((mode) =>
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      {mode === 'blocked' ? <StorageBlocked /> : <App />}
    </StrictMode>,
  ),
)
