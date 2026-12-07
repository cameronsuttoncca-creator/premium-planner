// Which Settings cards start folded on a phone, and the shared fold state for them.
import { createContext } from 'react'

export const SettingsFoldContext = createContext(null)

export const SETTINGS_FOLD_KEY = 'premium-planner:settings-folded'
export const SETTINGS_FOLDED_AT_FIRST = ['Look', 'Categories', 'Sync across devices', 'Install on this device', 'Workout routine', 'Backup', 'Import bills']
