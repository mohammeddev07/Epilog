import { BooksIcon, GearSixIcon, HouseIcon, MagnifyingGlassIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import type { LibraryEntry } from '../domain/media'
import { QuickJump } from './QuickJump'
import { SelectionIndicator } from './SelectionIndicator'
import { iconSize } from './tokens'

const destinations = [
  { to: '/', label: 'Dashboard', Icon: HouseIcon },
  { to: '/library', label: 'Library', Icon: BooksIcon },
  { to: '/search', label: 'Search', Icon: MagnifyingGlassIcon },
] as const

/** Desktop navigation: destinations in the center, tools at the end. Styles: ./desktop/shell.css. */
export function TopBar({ logo, themeToggle, entries }: {
  logo: ReactNode
  themeToggle: ReactNode
  entries: ReadonlyMap<string, LibraryEntry>
}) {
  return (
    <header className="top-bar">
      <Link to="/" className="wordmark">{logo} Epilog</Link>
      <nav aria-label="Primary">
        {destinations.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} end className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
            {({ isActive }) => <>{isActive && <SelectionIndicator id="topbar-selection" />}<Icon size={iconSize.md} weight={!isActive ? 'regular' : to === '/search' ? 'bold' : 'fill'} aria-hidden="true" /> {label}</>}
          </NavLink>
        ))}
      </nav>
      <div className="top-bar-actions">
        <QuickJump entries={entries} />
        {themeToggle}
        <NavLink to="/settings" className="icon-button header-link" aria-label="Settings" title="Settings">
          {({ isActive }) => <>{isActive && <SelectionIndicator id="topbar-settings" />}<GearSixIcon size={iconSize.md} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" /></>}
        </NavLink>
      </div>
    </header>
  )
}
