import { cleanQuery, discoverSections } from './catalog'
import type { DiscoverSection } from './catalog'
import { matchesQuery } from './media'
import type { LibraryEntry } from './media'

export const jumpPages = [
  { label: 'Dashboard', to: '/' },
  { label: 'Library', to: '/library' },
  { label: 'Search', to: '/search' },
  { label: 'Settings', to: '/settings' },
  { label: 'Library stats', to: '/library?view=stats' },
] as const
export type JumpPage = (typeof jumpPages)[number]

export const jumpTitleLimit = 8
export const recentTitleLimit = 4

export type JumpGroup =
  | { kind: 'pages'; items: readonly JumpPage[] }
  | { kind: 'sections'; items: readonly DiscoverSection[] }
  | { kind: 'titles'; items: readonly LibraryEntry[] }

// Lower is better. `loose` is a match on the year or on scattered words.
const rankOf = { prefix: 0, wordStart: 1, substring: 2, loose: 3, none: 4 } as const

// Accents, case and punctuation never decide a match, so "spider man" finds "Spider-Man".
function words(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function rank(text: string, query: string): number {
  const searchable = words(text)
  const wanted = words(query)
  if (!wanted) return rankOf.none
  if (searchable.startsWith(wanted)) return rankOf.prefix
  if (searchable.includes(` ${wanted}`)) return rankOf.wordStart
  return searchable.includes(wanted) ? rankOf.substring : rankOf.none
}

function titleRank({ media }: LibraryEntry, query: string) {
  const best = Math.min(...[media.title, ...(media.aliases ?? [])].map((name) => rank(name, query)))
  return best < rankOf.none ? best : matchesQuery(media, query) ? rankOf.loose : rankOf.none
}

/** Best matches first; equal matches keep the order they came in. */
function ranked<T>(items: readonly T[], score: (item: T) => number) {
  const matches = items.map((item) => ({ item, score: score(item) })).filter((match) => match.score < rankOf.none)
    .toSorted((a, b) => a.score - b.score)
  return { items: matches.map(({ item }) => item), best: matches[0]?.score ?? rankOf.none }
}

/** Groups to show for a query, best match first. Looks only at the library already on this device. */
export function quickJump(entries: Iterable<LibraryEntry>, input: string): JumpGroup[] {
  const query = cleanQuery(input)
  const recent = [...entries].toSorted((a, b) => b.updatedAt - a.updatedAt)
  if (!query) {
    const groups: JumpGroup[] = [
      { kind: 'pages', items: jumpPages },
      { kind: 'sections', items: discoverSections },
      { kind: 'titles', items: recent.slice(0, recentTitleLimit) },
    ]
    return groups.filter(({ items }) => items.length)
  }
  const pages = ranked(jumpPages, ({ label }) => rank(label, query))
  const sections = ranked(discoverSections, (section) => rank(section, query))
  const titles = ranked(recent, (entry) => titleRank(entry, query))
  const groups: { group: JumpGroup; best: number }[] = [
    { group: { kind: 'pages', items: pages.items }, best: pages.best },
    { group: { kind: 'sections', items: sections.items }, best: sections.best },
    { group: { kind: 'titles', items: titles.items.slice(0, jumpTitleLimit) }, best: titles.best },
  ]
  // Enter opens the first result, so the group holding the best match leads.
  return groups.filter(({ group }) => group.items.length).toSorted((a, b) => a.best - b.best).map(({ group }) => group)
}
