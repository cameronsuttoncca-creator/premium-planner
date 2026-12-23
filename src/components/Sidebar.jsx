// The search button in the computer's sidebar (the sidebar itself is SideNav.jsx).
// It opens the "Search or jump to" palette (CommandPalette in Search.jsx); "/" or Ctrl/⌘ K does too.

import { SearchIcon } from './Icons'

const onMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '')

export function SearchBox({ onOpen, open = false }) {
  return (
    <button type="button" className="search-box gl-search-open" onClick={onOpen} aria-haspopup="dialog" aria-expanded={open} aria-label="Search or jump to" title='Search or jump to a page (or press "/")'>
      <SearchIcon size={15} />
      <span className="gl-search-label">Search or jump to</span>
      <kbd className="search-key" aria-hidden="true">
        {onMac() ? '⌘K' : 'Ctrl K'}
      </kbd>
    </button>
  )
}
