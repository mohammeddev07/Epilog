import { MoonIcon, SunIcon } from '@phosphor-icons/react'
import { useSyncExternalStore } from 'react'
import { centerOf } from './ink'
import type { InkPoint } from './ink'
import { iconSize } from './tokens'

const darkQuery = '(prefers-color-scheme: dark)'
function subscribe(onChange: () => void) {
  const query = window.matchMedia(darkQuery)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export function ThemeToggle({ theme, onTheme, className = 'icon-button' }: { theme: 'system' | 'light' | 'dark'; onTheme: (theme: 'light' | 'dark', from: InkPoint) => void; className?: string }) {
  const systemDark = useSyncExternalStore(subscribe, () => window.matchMedia(darkQuery).matches)
  const dark = theme === 'dark' || (theme === 'system' && systemDark)
  const next = dark ? 'light' : 'dark'
  return (
    <button type="button" className={`${className} theme-toggle`} aria-label={`Switch to ${next} appearance`} title={`Switch to ${next}`}
      onClick={(event) => onTheme(next, centerOf(event.currentTarget))}>
      {dark ? <SunIcon size={iconSize.sm} aria-hidden="true" /> : <MoonIcon size={iconSize.sm} aria-hidden="true" />}
    </button>
  )
}
