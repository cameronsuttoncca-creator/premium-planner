// Which Settings groups start folded on a phone, and the shared fold state for them.
// (Step 79: the page became five groups, so the choices are kept under a new key.)
import { createContext } from 'react'

export const SettingsFoldContext = createContext(null)

export const SETTINGS_FOLD_KEY = 'premium-planner:settings-groups-folded'
export const SETTINGS_FOLDED_AT_FIRST = ['Categories', 'Money', 'Devices', 'Health', 'Your data']
