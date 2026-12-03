// Starting point: loads the font and styles, starts the offline helper, then shows the App on the page.

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './index.css'
import App from './App.jsx'
import { startAppInstall } from './lib/appInstall'

// Offline use, new versions and the Install button (see src/lib/appInstall.js).
startAppInstall()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
