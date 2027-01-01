import { mediaKey } from './catalog'
import { comparableTitle } from './match'
import type { LibraryEntry, Media } from './media'

const seedLimit = 3

/** Recent titles you liked or rated 4 or 5, to find others like. Books are left out: Open Library suggests nothing similar. */
export function likedSeeds(entries: Iterable<LibraryEntry>): Media[] {
  return [...entries]
    .filter(({ media, liked, rating }) => media.format !== 'BOOK' && media.identity && (liked || (rating ?? 0) >= 4))
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, seedLimit).map(({ media }) => media)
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
