// Lets components read the install / new-version state from src/lib/appInstall.js.

import { useSyncExternalStore } from 'react'
import { getState, installApp, subscribe, switchToNewVersion } from '../lib/appInstall'

export function useAppInstall() {
  const state = useSyncExternalStore(subscribe, getState)
  return { ...state, install: installApp, reload: switchToNewVersion }
}
