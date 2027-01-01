import { BookTypeFilter } from '../ui/BookTypeFilter'
import type { BookType } from '../domain/books'
import { ArrowRightIcon, MagnifyingGlassIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { browseModes, defaultPopularCategory, defaultReleasePeriod, discoverSections, popularTitle } from '../domain/catalog'
import type { BrowseQuery, DiscoverSection } from '../domain/catalog'
import { useBrowseTitles } from '../data/useBrowseTitles'
import { inOrder, readWatchlistOrder } from '../data/watchlist-order'
import { isWatchlisted, localDate, primaryCategory } from '../domain/media'
import type { LibraryEntry } from '../domain/media'
import { isReviewSeason, reviewYear } from '../domain/year'
import { BrowseShelf } from '../ui/BrowseShelf'
import { CategoryPicker } from '../ui/CategoryPicker'
import { FeaturedTitle } from '../ui/FeaturedTitle'
import { LikedShelf } from '../ui/LikedShelf'
import { ProgressList } from '../ui/MediaCards'
import type { OpenLog, QuickComplete } from '../ui/MediaCards'
import { ReleaseDatePicker } from '../ui/ReleaseDatePicker'
import { iconSize } from '../ui/tokens'
import { useDesktop } from '../ui/useDesktop'

export function Dashboard({ entries, onLog, onComplete }: {
  entries: ReadonlyMap<string, LibraryEntry>
  onLog: OpenLog
  onComplete: QuickComplete
}) {
  const [category, setCategory] = useState<DiscoverSection>(defaultPopularCategory)
  const [bookType, setBookType] = useState<BookType>()
  const [period, setPeriod] = useState(defaultReleasePeriod)
  const desktop = useDesktop()
  const today = localDate()
  const popularQuery: BrowseQuery = { mode: 'popular', bookType: category === 'Books' ? bookType : undefined }
  const popular = useBrowseTitles(category, popularQuery)
  const recent = [...entries.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  const inProgress = recent.filter((entry) => entry.status === 'In progress').slice(0, 3)
  // Whatever you dragged to the top of a Watchlist comes first here too.
  const queues = Object.values(readWatchlistOrder())
  const tops = Array.from({ length: 3 }, (_, index) => queues.flatMap((ids) => ids[index] ?? [])).flat()
  const planned = inOrder(recent.filter((entry) => isWatchlisted(entry) && entry.status !== 'In progress' && entry.status !== 'Completed'), tops, ({ media }) => media.id).slice(0, 3)

  const searchPrompt = entries.size ? null : (
    <Link className="search-prompt" to="/search">
      <MagnifyingGlassIcon size={iconSize.sm} aria-hidden="true" />
      <span>Search movies, TV, anime, games, and books</span>
      <ArrowRightIcon size={iconSize.md} aria-hidden="true" />
    </Link>
  )

  return (
    <>
      <header className="page-intro dashboard-intro">
        <div>
          <h1 tabIndex={-1}>Dashboard</h1>
          <p>{entries.size ? 'Pick up where you left off.' : 'Start your library with a title you’ve watched, played, or read.'}</p>
        </div>
        {desktop ? searchPrompt : null}
        {entries.size && isReviewSeason(today) ? <Link className="button button-secondary" to="/library?view=year">{reviewYear(today)} in review <ArrowRightIcon size={iconSize.sm} aria-hidden="true" /></Link> : null}
      </header>
      <FeaturedTitle feed={popular} query={popularQuery} />

      {inProgress.length ? (
        <section className="shelf progress-row" aria-labelledby="continue-heading">
          <h2 id="continue-heading">Continue where you left off</h2>
          <ProgressList entries={inProgress} label="In progress" />
        </section>
      ) : null}
      {planned.length ? (
        <section className="shelf progress-row" aria-labelledby="backlog-heading">
          <div className="shelf-heading"><h2 id="backlog-heading">Up next</h2><Link to={'/library?' + new URLSearchParams({ status: 'Watchlist', category: primaryCategory(planned[0].media) })} className="text-action">View backlog <ArrowRightIcon size={iconSize.sm} aria-hidden="true" /></Link></div>
          <ProgressList entries={planned} label="Backlog" />
        </section>
      ) : null}

      {desktop ? null : searchPrompt}

      {browseModes.flatMap((mode) => {
        const query: BrowseQuery = mode === 'popular' ? popularQuery : { ...(mode === 'release' ? { mode, period } : { mode }), bookType: popularQuery.bookType }
        const shelf = (
          <BrowseShelf key={mode} category={category} query={query} feed={mode === 'popular' ? popular : undefined} entries={entries} onLog={onLog} onComplete={onComplete}>
            {mode === 'popular' ? <CategoryPicker value={category} options={discoverSections} onChange={setCategory} label={popularTitle + ' categories'} /> : null}
            {mode === 'popular' && category === 'Books' && <BookTypeFilter value={bookType} onChange={setBookType} />}
            {mode === 'release' ? <ReleaseDatePicker value={period} onChange={setPeriod} /> : null}
          </BrowseShelf>
        )
        // Right after the lead shelf, so its late arrival moves nothing already on screen.
        return mode === 'popular' ? [shelf, <LikedShelf key="liked" category={category} entries={entries} onLog={onLog} onComplete={onComplete} />] : [shelf]
      })}

      {recent.length ? (
        <section className="shelf" aria-labelledby="recent-heading">
          <div className="shelf-heading"><h2 id="recent-heading">Recently logged</h2><Link to="/library" className="text-action">View library <ArrowRightIcon size={iconSize.sm} aria-hidden="true" /></Link></div>
          <ProgressList entries={recent.slice(0, 3)} label="Recently logged" />
        </section>
      ) : null}
    </>
  )
}
