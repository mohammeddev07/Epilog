import type { CSSProperties, ReactNode } from 'react'
import type { Media } from '../domain/media'

/** A few stacked covers that spread apart when their row is hovered, focused or pressed. */
export function PosterFan({ items, fallback, max = 3 }: { items: readonly Media[]; fallback: ReactNode; max?: number }) {
  const covers = items.filter(({ poster }) => poster).slice(0, max)
  return (
    <span className="poster-fan" aria-hidden="true" data-count={covers.length}>
      {covers.length ? covers.map((media, index) => (
        <img key={media.id} src={media.poster} alt="" width="40" height="60" loading="lazy" decoding="async" referrerPolicy="no-referrer"
          style={{ '--card': index - (covers.length - 1) / 2, zIndex: covers.length - index } as CSSProperties}
          onError={(event) => { event.currentTarget.hidden = true }} />
      )) : fallback}
    </span>
  )
}
