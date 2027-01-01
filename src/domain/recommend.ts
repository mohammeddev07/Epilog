import { mediaKey } from './catalog'
import type { DiscoverSection } from './catalog'
import { comparableTitle } from './match'
import { primaryCategory } from './media'
import type { LibraryEntry, Media } from './media'

const seedLimit = 3
const recentLimit = 10

const isWatched = ({ status, completions, watched }: LibraryEntry) =>
  status === 'Completed' || status === 'In progress' || (status !== 'Dropped' && (completions.length > 0 || watched.length > 0))

/** A fixed pseudo-random position for a title, so the order holds while the library changes but differs with each `random`. */
function shuffleRank(media: Media, random: number) {
  let hash = Math.floor(random * 2 ** 32)
  for (const character of mediaKey(media)) {
    hash = Math.imul(hash ^ character.codePointAt(0)!, 0x9e3779b1)
    hash ^= hash >>> 15
  }
  return hash >>> 0
}

/**
 * Titles in a category to find others like: the most recent you liked or rated 4 or 5 or, with none of those, a random
 * pick of those you recently watched, played or read. `random` is from 0 up to 1. Anime films count as Anime only.
 */
export function suggestionSeeds(entries: Iterable<LibraryEntry>, category: DiscoverSection, random: number): Media[] {
  const recent = [...entries]
    .filter(({ media }) => media.identity && primaryCategory(media) === category)
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
  const liked = recent.filter(({ liked, rating }) => liked || (rating ?? 0) >= 4)
  const seeds = liked.length ? liked : recent.filter((entry) => isWatched(entry) && (entry.rating ?? 3) >= 3).slice(0, recentLimit)
    .toSorted((a, b) => shuffleRank(a.media, random) - shuffleRank(b.media, random))
  return seeds.slice(0, seedLimit).map(({ media }) => media)
}

const names = (media: Media) => [media.title, ...(media.aliases ?? [])].map(comparableTitle)
const sameYear = (a: Media, b: Media) => a.year === undefined || b.year === undefined || Math.abs(a.year - b.year) <= 1

/** Drops titles already saved. Imported ones have no catalog ID, so those are recognised by name, format and year. */
export function notInLibrary(items: readonly Media[], entries: Iterable<LibraryEntry>): Media[] {
  const saved = [...entries].map(({ media }) => media)
  const keys = new Set(saved.map(mediaKey))
  const unlinked = saved.filter(({ identity }) => !identity).map((media) => ({ media, names: new Set(names(media)) }))
  return items.filter((item) => !keys.has(mediaKey(item)) && !unlinked.some(({ media, names: known }) =>
    media.format === item.format && sameYear(media, item) && names(item).some((name) => known.has(name))))
}
