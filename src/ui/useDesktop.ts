import { useSyncExternalStore } from 'react'

/** Must match the breakpoint in src/ui/desktop/*.css: anything wider than --bp-tablet. */
const desktopQuery = '(width > 56em)'

function subscribe(onChange: () => void) {
  const query = window.matchMedia(desktopQuery)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** For desktop-only elements, so phones never render them or load their artwork. */
export function useDesktop() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(desktopQuery).matches, () => false)
}
