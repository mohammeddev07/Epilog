import { useRef } from 'react'
import { useRecommendations } from '../data/useRecommendations'
import { browsePreviewSize } from '../domain/catalog'
import type { DiscoverSection } from '../domain/catalog'
import type { LibraryEntry } from '../domain/media'
import { PosterGrid } from './MediaCards'
import type { OpenLog, QuickComplete } from './MediaCards'
import { ShelfArrows } from './ShelfArrows'
import { useDesktop } from './useDesktop'

/** Appears only once there is something to suggest, so it never shows a loading or error state. */
export function LikedShelf({ category, entries, onLog, onComplete }: {
  category: DiscoverSection
  entries: ReadonlyMap<string, LibraryEntry>
  onLog: OpenLog
  onComplete: QuickComplete
}) {
  const section = useRef<HTMLElement>(null)
  const desktop = useDesktop()
  const found = useRecommendations(entries, category)
  if (!found) return null
  const heading = `Because you liked ${found.seed.title}`
  return (
    <section className="shelf browse-shelf" aria-labelledby="liked-heading" ref={section}>
      <div className="shelf-heading">
        <h2 id="liked-heading">{heading}</h2>
        {desktop ? <ShelfArrows shelf={section} label={heading} /> : null}
      </div>
      <PosterGrid items={found.items.slice(0, browsePreviewSize)} entries={entries} shelf={heading} onLog={onLog} onComplete={onComplete} />
    </section>
  )
}
