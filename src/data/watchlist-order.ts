import type { DiscoverSection } from '../domain/catalog'

// The order you drag Watchlist titles into. Title ids only, kept in this browser: never synced or backed up.
const key = 'epilog:watchlist-order:v1'
type Orders = Partial<Record<DiscoverSection, readonly string[]>>

export function readWatchlistOrder(): Orders {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (!value || typeof value !== 'object') return {}
    return Object.fromEntries(Object.entries(value).filter(([, ids]) => Array.isArray(ids) && ids.every((id) => typeof id === 'string')))
  } catch {
    return {}
  }
}

export function saveWatchlistOrder(section: DiscoverSection, ids: readonly string[]) {
  try {
    localStorage.setItem(key, JSON.stringify({ ...readWatchlistOrder(), [section]: ids }))
  } catch { /* Storage is blocked: the order lasts until the page closes. */ }
}

export function clearWatchlistOrder() {
  try { localStorage.removeItem(key) } catch { /* Nothing was stored. */ }
}

/** Titles you've placed come first, in your order; the rest keep theirs. */
export function inOrder<T>(items: readonly T[], ids: readonly string[] | undefined, id: (item: T) => string) {
  if (!ids?.length) return [...items]
  const rank = new Map(ids.map((value, index) => [value, index]))
  return items.toSorted((a, b) => (rank.get(id(a)) ?? ids.length) - (rank.get(id(b)) ?? ids.length))
}
