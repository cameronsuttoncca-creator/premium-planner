// Gives any screen the current category list (from your saved data).

import { createContext, useContext } from 'react'
import { DEFAULT_CATEGORIES, findCategory } from '../lib/categories'

export const CategoriesContext = createContext({ list: DEFAULT_CATEGORIES, defaultId: 'personal' })

export function useCategories() {
  const { list, defaultId } = useContext(CategoriesContext)
  return { list, defaultId, get: (id) => findCategory(list, id) }
}
