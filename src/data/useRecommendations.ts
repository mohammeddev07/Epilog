import { useState } from 'react'
import { mediaKey } from '../domain/catalog'
import type { DiscoverSection } from '../domain/catalog'
import { inCategory } from '../domain/media'
import type { LibraryEntry, Media } from '../domain/media'
import { notInLibrary, suggestionSeeds } from '../domain/recommend'
import { useConnection, useSimilarTitles } from './useCatalog'

/** Titles in a category like one you liked there, or else recently watched, or nothing: no seeds, no results, or offline. */
export function useRecommendations(entries: ReadonlyMap<string, LibraryEntry>, category: DiscoverSection): { seed: Media; items: Media[] } | undefined {
  const connected = useConnection()
  const [random] = useState(Math.random) // one draw per visit, so the pick holds while you browse
  const [passed, setPassed] = useState<readonly string[]>([])
  const seed = suggestionSeeds(entries.values(), category, random).find((media) => !passed.includes(mediaKey(media)))
  const { status, data } = useSimilarTitles(connected ? seed?.identity : undefined)
  if (!seed || !connected) return
  const items = data && 'items' in data ? notInLibrary(data.items.filter((media) => inCategory(media, category)), entries.values()) : []
  if (items.length) return { seed, items }
  // Nothing to show for this one, so try the next.
  if (!['idle', 'loading', 'offline'].includes(status)) setPassed([...passed, mediaKey(seed)])
}
