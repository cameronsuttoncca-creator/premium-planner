// Starting point: loads the font and styles, starts the offline helper, then shows the App on the page.

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/cormorant-garamond'
import './index.css'
import './styles/nav.css'
import './styles/money.css'
import './styles/plan.css'
import './styles/home.css'
import './styles/global.css'
import './styles/phone.css'
import './styles/study.css'
import './styles/airforce.css'
import './styles/jobs.css'
import './styles/calendar.css'
import './styles/travel.css'
import './styles/tripDays.css'
import './styles/atlas.css'
import './styles/ownPace.css'
import './styles/vault.css'
import './styles/cardPlan.css'
import './styles/monthClose.css'
import './styles/nextBook.css'
import './styles/jarvis.css'
import App from './App.jsx'
import { startAppInstall } from './lib/appInstall'
import { openBigStore } from './lib/bigStore'
import { journalAtStart } from './lib/journalLook'
import { AppLock } from './components/AppLock'
import { AppSafety } from './components/PageSafety'
import { StorageBlocked, StorageOff } from './components/StorageBlocked'

// Offline use, new versions and the Install button (see src/lib/appInstall.js).
startAppInstall()

// Step 124: your data lives in the browser's larger store (IndexedDB); it's read into memory
// before the app is drawn, so every page has it straight away. Step 178: if it can't be opened, the
// app says so instead of starting empty.
Promise.all([openBigStore(), journalAtStart()]).then(([mode]) =>
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      {mode === 'blocked' ? (
        <StorageBlocked />
      ) : mode === 'off' ? (
        <StorageOff />
      ) : (
        <AppLock>
          <AppSafety>
            <App />
          </AppSafety>
        </AppLock>
      )}
    </StrictMode>,
  ),
)
