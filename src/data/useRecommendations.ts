import { useState } from 'react'
import { mediaKey } from '../domain/catalog'
import type { LibraryEntry, Media } from '../domain/media'
import { likedSeeds, notInLibrary } from '../domain/recommend'
import { useConnection, useSimilarTitles } from './useCatalog'

/** Titles like the most recent one you liked that has any to offer, or nothing: no seeds, no results, or offline. */
export function useRecommendations(entries: ReadonlyMap<string, LibraryEntry>): { seed: Media; items: Media[] } | undefined {
  const connected = useConnection()
  const [passed, setPassed] = useState<readonly string[]>([])
  const seed = likedSeeds(entries.values()).find((media) => !passed.includes(mediaKey(media)))
  const { status, data } = useSimilarTitles(connected ? seed?.identity : undefined)
  if (!seed || !connected) return
  const items = data && 'items' in data ? notInLibrary(data.items, entries.values()) : []
  if (items.length) return { seed, items }
  // Nothing to show for this one, so try the next.
  if (!['idle', 'loading', 'offline'].includes(status)) setPassed([...passed, mediaKey(seed)])
}
