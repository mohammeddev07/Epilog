import { ArrowRightIcon } from '@phosphor-icons/react'
import { Link } from 'react-router'
import type { useBrowseTitles } from '../data/useBrowseTitles'
import { mediaKey } from '../domain/catalog'
import type { BrowseQuery } from '../domain/catalog'
import { formatLabel } from '../domain/media'
import { Poster } from './MediaCards'
import { browsePath } from './popular-navigation'
import { iconSize } from './tokens'

/** The desktop Dashboard's lead: the first title of the feed the Popular shelf shows. */
export function FeaturedTitle({ feed, query }: { feed: ReturnType<typeof useBrowseTitles>; query: BrowseQuery }) {
  const media = feed.items.at(0)
  // The skeleton is the same size as the panel, so nothing below moves when the feed arrives.
  if (!media) return feed.loading ? <div className="featured-title" data-loading aria-hidden="true" /> : null

  return (
    <section className="featured-title" aria-labelledby="featured-heading">
      <div className="featured-copy">
        <h2 id="featured-heading">{media.title}</h2>
        <p className="featured-meta">{formatLabel(media)}{media.year ? ` · ${media.year}` : ''}</p>
        {media.description ? <p className="featured-description">{media.description}</p> : null}
        <div className="featured-actions">
          <Link to={browsePath(feed.category, query, mediaKey(media))} className="button button-primary">
            <span>View<span className="sr-only"> {media.title}</span></span> <ArrowRightIcon size={iconSize.sm} aria-hidden="true" />
          </Link>
          <Link to={browsePath(feed.category, query)} className="button featured-browse">See all popular this week</Link>
        </div>
      </div>
      <div className="featured-art"><Poster key={media.id} media={media} eager /></div>
    </section>
  )
}
