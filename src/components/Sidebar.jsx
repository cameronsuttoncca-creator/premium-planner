// The search box in the computer's sidebar (the sidebar itself is SideNav.jsx).

import { forwardRef } from 'react'
import { CloseIcon, SearchIcon } from './Icons'

/** The search box. Press Enter to see results; Esc clears it. "/" anywhere jumps here. */
export const SearchBox = forwardRef(function SearchBox({ query, onChange, onSubmit }, ref) {
  return (
    <form
      className="search-box"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <SearchIcon size={16} />
      <input
        ref={ref}
        type="search"
        value={query}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onChange('')
            e.currentTarget.blur()
          }
        }}
        placeholder="Search everything"
        aria-label="Search tasks"
        maxLength={200}
      />
      {query ? (
        <button type="button" className="search-clear" onClick={() => onChange('')} aria-label="Clear search">
          <CloseIcon size={12} />
        </button>
      ) : (
        <kbd className="search-key" title='Press "/" to search'>
          /
        </kbd>
      )}
    </form>
  )
})
