import { ArrowLeftIcon, ArrowRightIcon, BooksIcon, CaretRightIcon, ChartBarHorizontalIcon, FilmSlateIcon, FunnelSimpleIcon, GameControllerIcon, ShareNetworkIcon, ShootingStarIcon, TelevisionIcon, XIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { inOrder, readWatchlistOrder, saveWatchlistOrder } from '../data/watchlist-order'
import { bookTypeLabels } from '../domain/books'
import type { BookType } from '../domain/books'
import type { DiscoverSection } from '../domain/catalog'
import { inCategory, isWatchlisted, matchesQuery, statuses } from '../domain/media'
import type { LibraryEntry } from '../domain/media'
import { libraryStats, statusCounts } from '../domain/stats'
import type { StatusView } from '../domain/stats'
import { BookTypeFilter } from '../ui/BookTypeFilter'
import { CategoryPicker } from '../ui/CategoryPicker'
import { DecodeText } from '../ui/DecodeText'
import { ExpandingSearch } from '../ui/ExpandingSearch'
import { readDefaultSort, sorts } from '../ui/library-preferences'
import type { SortKey } from '../ui/library-preferences'
import { PosterGrid } from '../ui/MediaCards'
import { crossfade, rise, useMotionEnabled } from '../ui/motion'
import { PosterFan } from '../ui/PosterFan'
import { ShareDialog } from '../ui/ShareDialog'
import { SheetHeader } from '../ui/Sheet'
import { StatusTiles } from '../ui/StatusTiles'
import { TitleRows } from '../ui/TitleRows'
import type { Track } from '../ui/TitleRows'
import { iconSize } from '../ui/tokens'
import { useDesktop } from '../ui/useDesktop'
import { useModal } from '../ui/useModal'
import { LibraryStats, formatHours } from './LibraryStats'
import { YearInReview } from './YearInReview'

// Library home rows, in the order people asked for them. Each opens /library?category=<section>.
const rows = [
  { section: 'Movies', label: 'Movies', Icon: FilmSlateIcon, verb: 'watched' },
  { section: 'TV Shows', label: 'TV shows', Icon: TelevisionIcon, verb: 'watched' },
  { section: 'Games', label: 'Games', Icon: GameControllerIcon, verb: 'played' },
  { section: 'Books', label: 'Books', Icon: BooksIcon, verb: 'read' },
  { section: 'Anime', label: 'Anime', Icon: ShootingStarIcon, verb: 'watched' },
] as const satisfies readonly { section: DiscoverSection; label: string; Icon: unknown; verb: string }[]

// Anime films belong to both Movies and Anime. Where a section holds both kinds, this narrows it to one.
const scopes: Partial<Record<DiscoverSection, readonly { label: string; matches: (entry: LibraryEntry) => boolean }[]>> = {
  Movies: [{ label: 'Films', matches: ({ media }) => !media.anime }, { label: 'Anime films', matches: ({ media }) => media.anime === true }],
  Anime: [{ label: 'Series', matches: ({ media }) => media.format === 'SERIES' }, { label: 'Films', matches: ({ media }) => media.format === 'MOVIE' }],
}
const everything = 'All'
const emptyLists: Record<string, string> = { 'In progress': 'Nothing in progress', Watchlist: 'Your watchlist is empty', Planned: 'Nothing planned', Dropped: 'Nothing dropped' }
const pageSize = 48
const previewSize = 6

export interface ArtworkProgress { done: number; total: number }

interface Props {
  entries: ReadonlyMap<string, LibraryEntry>
  view: string | null
  defaultStatus: string | null
  defaultCategory?: DiscoverSection
  highlightId?: string
  artwork?: ArtworkProgress
  onTrack: Track
}

export function Library({ view, defaultCategory, ...props }: Props) {
  if (view === 'year') return <YearInReview entries={props.entries} />
  if (view === 'stats') return <LibraryStats entries={[...props.entries.values()]} category={defaultCategory} />
  if (defaultCategory) return <LibraryTitles key={defaultCategory} {...props} category={defaultCategory} />
  return <LibraryHome entries={props.entries} artwork={props.artwork} />
}

function ArtworkNote({ progress }: { progress?: ArtworkProgress }) {
  if (!progress?.total) return null
  return (
    <div className="artwork-note">
      <span>Finding posters for your imported titles</span>
      <span className="artwork-count">{progress.done} of {progress.total}</span>
      <progress aria-label="Finding posters" value={progress.done} max={progress.total} />
    </div>
  )
}

function LibraryHome({ entries, artwork }: { entries: ReadonlyMap<string, LibraryEntry>; artwork?: ArtworkProgress }) {
  const [sharing, setSharing] = useState(false)
  const shareButton = useRef<HTMLButtonElement>(null)
  const desktop = useDesktop()
  const all = [...entries.values()].sort(sorts.recent.compare)
  const stats = libraryStats(all)
  const hours = stats.watchMinutes + stats.playMinutes
  return (
    <>
      <header className="page-intro">
        <div><h1 tabIndex={-1}>Library</h1><p>Everything you watch, play, and read, in one place.</p></div>
        {entries.size ? (
          <button type="button" className="icon-button" ref={shareButton} aria-label="Share and compare" title="Share and compare" onClick={() => setSharing(true)}>
            <ShareNetworkIcon size={iconSize.md} aria-hidden="true" />
          </button>
        ) : null}
      </header>
      <ShareDialog open={sharing} trigger={shareButton} entries={all} onClose={() => setSharing(false)} />
      <ArtworkNote progress={artwork} />
      <nav aria-label="Library sections">
        <ul className="library-list">
          {rows.map(({ section, label, Icon, verb }, index) => {
            const saved = all.filter((entry) => inCategory(entry.media, section))
            const counts = statusCounts(saved)
            return (
              <li key={section}>
                <Link className="library-row" to={`/library?category=${encodeURIComponent(section)}`}>
                  {/* On desktop the first section is the lead card, with room for more covers. */}
                  <PosterFan items={saved.map(({ media }) => media)} fallback={<Icon size={iconSize.lg} />} max={desktop && index === 0 ? 5 : 3} />
                  <span className="library-row-text">
                    <span className="library-row-title">{label}</span>
                    <span className="library-row-meta">{[
                      counts['In progress'] ? `${counts['In progress']} in progress` : '',
                      counts.Watchlist ? `${counts.Watchlist} on watchlist` : '',
                      `${counts.Completed} ${verb}`,
                    ].filter(Boolean).join(' · ')}</span>
                  </span>
                  <strong className="library-row-count">{saved.length}</strong>
                  <CaretRightIcon size={iconSize.sm} aria-hidden="true" />
                </Link>
              </li>
            )
          })}
          <li>
            <Link className="library-row library-row-stats" to="/library?view=stats">
              <PosterFan items={[]} fallback={<ChartBarHorizontalIcon size={iconSize.lg} />} />
              <span className="library-row-text">
                <span className="library-row-title">Stats</span>
                <span className="library-row-meta">{hours ? `${formatHours(hours)} hours, ` : ''}{stats.finished} finished</span>
              </span>
              <CaretRightIcon size={iconSize.sm} aria-hidden="true" />
            </Link>
          </li>
        </ul>
      </nav>
      {!entries.size ? (
        <div className="empty-state library-empty">
          <BooksIcon size={iconSize.display} weight="light" aria-hidden="true" />
          <h2>Your library is empty</h2>
          <p>Log a title, or import your Letterboxd or MyAnimeList history from Settings.</p>
          <Link className="button button-secondary" to="/search">Find a title</Link>
        </div>
      ) : null}
    </>
  )
}

function LibraryTitles({ entries, category, defaultStatus, highlightId, artwork, onTrack }: Omit<Props, 'view' | 'defaultCategory'> & { category: DiscoverSection }) {
  const [status, setStatus] = useState(defaultStatus ?? '')
  const [scope, setScope] = useState(everything)
  const [genre, setGenre] = useState('')
  const [year, setYear] = useState('')
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [defaultSort] = useState(readDefaultSort)
  const [sort, setSort] = useState<SortKey>(defaultSort)
  const [bookType, setBookType] = useState<BookType>()
  const [filtering, setFiltering] = useState(false)
  const [order, setOrder] = useState(() => readWatchlistOrder()[category])
  const filterButton = useRef<HTMLButtonElement>(null)
  const filterDialog = useModal(filtering, filterButton, 'select')
  const animate = useMotionEnabled()
  const desktop = useDesktop()
  // Defaults (all statuses, genres and years; recent activity) count as no filter.
  const row = rows.find(({ section }) => section === category)
  const label = row?.label ?? category
  const done = row ? row.verb[0].toUpperCase() + row.verb.slice(1) : 'Completed'
  const activeFilters = [
    bookType ? { id: 'bookType', label: bookTypeLabels[bookType], clear: () => setBookType(undefined) } : null,
    status ? { id: 'status', label: status === 'Completed' ? done : status, clear: () => setStatus('') } : null,
    genre ? { id: 'genre', label: genre, clear: () => setGenre('') } : null,
    year ? { id: 'year', label: year, clear: () => setYear('') } : null,
    sort !== defaultSort ? { id: 'sort', label: `Sort: ${sorts[sort].label}`, clear: () => setSort(defaultSort) } : null,
  ].filter((item) => item !== null)
  const active = activeFilters.length
  const filterLabel = active ? `Filter, ${active} active` : 'Filter'
  const allEntries = [...entries.values()].filter(({ media }) => inCategory(media, category))
  const kinds = scopes[category]?.filter(({ matches }) => allEntries.some(matches)) ?? []
  const kind = kinds.length > 1 ? kinds.find((item) => item.label === scope) : undefined
  const categoryEntries = kind ? allEntries.filter(kind.matches) : allEntries
  const genres = [...new Set(categoryEntries.flatMap(({ media }) => media.genres))].sort()
  const years = [...new Set(categoryEntries.flatMap(({ media }) => media.year ?? []))].sort((a, b) => b - a)
  const sorted = categoryEntries.filter((entry) => (
    matchesQuery(entry.media, query) &&
    (!bookType || (entry.media.format === 'BOOK' && entry.media.bookType === bookType)) &&
    (!status || (status === 'Watchlist' ? isWatchlisted(entry) : entry.status === status)) &&
    (!genre || entry.media.genres.includes(genre)) &&
    (!year || String(entry.media.year) === year)
  )).sort(sorts[sort].compare)
  const queue = (items: readonly LibraryEntry[]) => inOrder(items, order, ({ media }) => media.id)
  const ownOrder = status === 'Watchlist' && sort === defaultSort
  const visible = ownOrder ? queue(sorted) : sorted
  const overview = !active && !query
  const onlyStatus = active === 1 && !query && categoryEntries.length ? status : ''
  const list = status === 'In progress' || status === 'Watchlist' ? status : undefined
  // Any other filter hides titles, and moving a row past ones you can't see would be a guess.
  const movable = ownOrder && active === 1 && !query && !kind && visible.length > 1
  const [shown, more] = usePaged(visible, [status, genre, year, bookType, sort, query, scope].join('|'))

  function reorder(ids: readonly string[]) {
    const next = [...ids, ...visible.slice(shown.length).map(({ media }) => media.id)]
    setOrder(next)
    saveWatchlistOrder(category, next)
  }

  function show(next: StatusView | '') {
    setStatus(next)
  }

  function resetFilters() {
    setStatus('')
    setGenre('')
    setYear('')
    setSort(defaultSort)
    setBookType(undefined)
  }

  function clearFilters() {
    resetFilters()
    setQuery('')
  }

  const grid = (items: readonly LibraryEntry[], shelf: string) =>
    <PosterGrid items={items.map(({ media }) => media)} entries={entries} shelf={shelf} highlightId={highlightId} showStatus={false} />

  const groups = ([
    ['In progress', sorted.filter((entry) => entry.status === 'In progress')],
    ['Watchlist', queue(sorted.filter((entry) => isWatchlisted(entry) && entry.status !== 'In progress' && entry.status !== 'Completed'))],
    ['Completed', sorted.filter((entry) => entry.status === 'Completed')],
    ['Dropped', sorted.filter((entry) => entry.status === 'Dropped')],
  ] as const).filter(([, items]) => items.length)
  const loose = sorted.filter((entry) => !entry.status && !isWatchlisted(entry))

  return (
    <>
      <header className="section-header">
        <Link className="text-action back-link" to="/library"><ArrowLeftIcon size={iconSize.sm} aria-hidden="true" /> Library</Link>
        <div className="section-bar" data-searching={searching || undefined}>
          <div className="section-title">
            <h1 tabIndex={-1} aria-label={label}><DecodeText text={label} /></h1>
            <p>
              <span role="status">{visible.length} {visible.length === 1 ? 'title' : 'titles'}</span>
              {allEntries.length ? <Link className="section-stats" to={`/library?${new URLSearchParams({ view: 'stats', category })}`}><ChartBarHorizontalIcon size={iconSize.sm} aria-hidden="true" /> Stats</Link> : null}
            </p>
          </div>
          <div className="section-actions">
            <ExpandingSearch label="Search library" placeholder={`Search ${label.toLowerCase()}`} value={query} open={searching} onOpen={setSearching} onChange={setQuery} />
            <button
              type="button" className="icon-button filter-button" ref={filterButton} onClick={() => setFiltering(true)}
              aria-label={filterLabel} title="Filter and sort"
            >
              <FunnelSimpleIcon size={iconSize.md} aria-hidden="true" />
              {/* Desktop spells the count out in the button; phones get a badge. */}
              {desktop ? <span>{filterLabel}</span> : null}
              <AnimatePresence initial={false}>
                {active > 0 && !desktop && <motion.span key={active} className="filter-count" aria-hidden="true" variants={crossfade}
                  initial={animate ? 'hidden' : false} animate="visible">{active}</motion.span>}
              </AnimatePresence>
            </button>
          </div>
        </div>
      </header>
      <dialog ref={filterDialog} className="sheet filter-sheet" aria-labelledby="filter-heading" onCancel={(event) => { event.preventDefault(); setFiltering(false) }}>
        <div className="sheet-body">
          <SheetHeader id="filter-heading" title="Filter and sort" closeLabel="Close filters" onClose={() => setFiltering(false)} />
          {category === 'Books' && <BookTypeFilter value={bookType} onChange={setBookType} />}
          <label className="field">Status
            <select className="control" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">All statuses</option>
              <option value="Watchlist">Watchlist</option>
              {statuses.map((item) => <option key={item} value={item}>{item === 'Completed' ? done : item}</option>)}
            </select>
          </label>
          {genres.length || genre ? (
            <label className="field">Genre
              <select className="control" value={genre} onChange={(event) => setGenre(event.target.value)}>
                <option value="">All genres</option>
                {genres.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
          ) : null}
          {years.length || year ? (
            <label className="field">Year
              <select className="control" value={year} onChange={(event) => setYear(event.target.value)}>
                <option value="">All years</option>
                {years.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
          ) : null}
          <label className="field">Sort by
            <select className="control" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
              {Object.entries(sorts).map(([key, { label: name }]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <p className="muted" role="status">{visible.length} {visible.length === 1 ? 'title' : 'titles'} shown</p>
          <div className="sheet-actions">
            <button type="button" className="button button-secondary" disabled={!active} onClick={resetFilters}>Reset</button>
            <button type="button" className="button button-primary" onClick={() => setFiltering(false)}>Done</button>
          </div>
        </div>
      </dialog>
      {allEntries.length ? (
        <>
          <StatusTiles entries={categoryEntries} done={done} value={status} onChange={show} />
          {kinds.length > 1 ? <CategoryPicker value={kind ? scope : everything} options={[everything, ...kinds.map((item) => item.label)]} onChange={setScope} label={`Kinds of ${label.toLowerCase()}`} /> : null}
        </>
      ) : null}
      <ArtworkNote progress={artwork} />
      <section aria-label="Saved titles" className="saved-titles">
        {/* On its own the status needs no chip: its count above is already pressed, and pressing it again clears it. */}
        {activeFilters.some(({ id }) => id !== 'status') ? (
          <ul className="active-filters" aria-label="Active filters">
            {activeFilters.map((filter) => (
              <li key={filter.id}>
                <button type="button" className="filter-chip" aria-label={`Remove ${filter.label} filter`} onClick={filter.clear}>
                  <span>{filter.label}</span>
                  <XIcon size={iconSize.compact} aria-hidden="true" />
                </button>
              </li>
            ))}
            {activeFilters.length > 1 ? (
              <li>
                <button type="button" className="text-action filter-clear-all" onClick={resetFilters}>Clear all</button>
              </li>
            ) : null}
          </ul>
        ) : null}
        {overview ? groups.map(([name, items]) => {
          const heading = name === 'Completed' ? done : name
          const id = `group-${name.toLowerCase().replace(' ', '-')}`
          return (
            <section key={name} className="shelf status-group" aria-labelledby={id}>
              <div className="shelf-heading">
                <h2 id={id}>{heading}</h2>
                {items.length > (name === 'In progress' ? 3 : previewSize) ? (
                  <button type="button" className="text-action" onClick={() => { show(name); window.scrollTo({ top: 0 }) }}>
                    See all {items.length} <span className="sr-only">{heading.toLowerCase()}</span><ArrowRightIcon size={iconSize.sm} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {name === 'In progress' ? <TitleRows entries={items.slice(0, 3)} label={heading} list="In progress" onTrack={onTrack} /> : grid(items.slice(0, previewSize), heading)}
            </section>
          )
        }) : null}
        {overview && loose.length ? (
          <section className="shelf status-group" aria-labelledby="group-other">
            <h2 id="group-other">Liked or rated only</h2>
            {grid(loose, 'Liked or rated only')}
          </section>
        ) : null}
        {!overview && list ? <TitleRows key={list} entries={shown} label="Library titles" list={list} onTrack={onTrack} onReorder={movable ? reorder : undefined} /> : null}
        {!overview && !list ? <PosterGrid items={shown.map(({ media }) => media)} entries={entries} shelf="Library titles" highlightId={highlightId} showStatus={!status} /> : null}
        {overview ? null : more}
        {!visible.length ? (
          <motion.div className="empty-state" variants={rise} initial={animate ? 'hidden' : false} animate="visible">
            <BooksIcon size={iconSize.display} weight="light" aria-hidden="true" />
            <h2>{onlyStatus ? emptyLists[onlyStatus] ?? `Nothing ${done.toLowerCase()} yet` : categoryEntries.length ? 'No matching titles' : `No ${label.toLowerCase()} yet`}</h2>
            <p>{onlyStatus ? `Your other ${label.toLowerCase()} are still here.` : categoryEntries.length ? 'Try adjusting your search or filters.' : 'Log a title to see it here.'}</p>
            {onlyStatus ? <button type="button" className="button button-secondary" onClick={() => setStatus('')}>Show all {label.toLowerCase()}</button> : categoryEntries.length
              ? <button type="button" className="button button-secondary" onClick={clearFilters}>Clear filters</button>
              : <Link className="button button-secondary" to="/search">Find a title</Link>}
          </motion.div>
        ) : null}
      </section>
    </>
  )
}

/** Renders long lists a page at a time as you near the end; hundreds of animated posters at once stall a phone. */
function usePaged<T>(items: readonly T[], view: string) {
  const [state, setState] = useState({ view, count: pageSize })
  const count = state.view === view ? state.count : pageSize
  const end = useRef<HTMLButtonElement>(null)
  const remaining = items.length - count
  const hasMore = remaining > 0

  useEffect(() => {
    const element = end.current
    if (!element) return
    const observer = new IntersectionObserver((entries) => {
      // A busy browser can report leaving and entering view in one call.
      if (entries.some((entry) => entry.isIntersecting)) setState({ view, count: count + pageSize })
    }, { rootMargin: '600px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [view, count, hasMore])

  const more = remaining > 0
    ? <button ref={end} type="button" className="button button-secondary show-more" onClick={() => setState({ view, count: count + pageSize })}>Show {Math.min(pageSize, remaining)} more</button>
    : null
  return [items.slice(0, count), more] as const
}
