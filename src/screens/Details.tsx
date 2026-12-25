import { ArrowLeftIcon, BookmarkSimpleIcon, BookOpenIcon, EyeIcon, GameControllerIcon, HeartIcon, StarIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { displayDate, formatLabel, isWatchlisted, progressText, trackingAction } from '../domain/media'
import type { LibraryEntry, Media, PreferenceChange } from '../domain/media'
import { EpisodeTracker } from '../ui/EpisodeTracker'
import type { SetEpisode } from '../ui/EpisodeTracker'
import { Poster } from '../ui/MediaCards'
import type { OpenLog } from '../ui/MediaCards'
import { crossfade, rise, useMotionEnabled } from '../ui/motion'
import type { SavePreference } from '../ui/PopularActions'
import { RatingSheet } from '../ui/RatingSheet'
import { iconSize } from '../ui/tokens'

// Past this many characters the desktop heading steps down a size.
const longTitle = 48

interface Props {
  media: Media
  entry?: LibraryEntry
  back?: () => void
  triggerId?: string
  onLog: OpenLog
  onEpisode: SetEpisode
  onPreference: SavePreference
  onRemove: (media: Media) => Promise<void>
}

export function Details({ media, entry, back, triggerId, onLog, onEpisode, onPreference, onRemove }: Props) {
  const animate = useMotionEnabled()
  const episodes = media.format === 'SERIES' ? media.episodes : undefined
  const TrackingIcon = media.format === 'BOOK' ? BookOpenIcon : media.format === 'GAME' ? GameControllerIcon : EyeIcon
  const [ratingOpen, setRatingOpen] = useState(false)
  const [saving, setSaving] = useState<'like' | 'rating' | 'watchlist'>()
  const [prefError, setPrefError] = useState('')
  const pending = useRef(false)
  const rateButton = useRef<HTMLButtonElement>(null)
  const busy = saving !== undefined
  const liked = entry?.liked === true
  const rating = entry?.rating
  const watchlisted = isWatchlisted(entry)

  async function savePreference(change: PreferenceChange) {
    if (pending.current) return
    pending.current = true
    setSaving(change.kind)
    setPrefError('')
    try {
      await onPreference(media, change)
      if (change.kind === 'rating') setRatingOpen(false)
    } catch {
      setPrefError('Your change could not be saved. Try again.')
    } finally {
      pending.current = false
      setSaving(undefined)
    }
  }

  function closeRating() {
    if (pending.current) return
    setPrefError('')
    setRatingOpen(false)
  }

  return (
    <article className="title-detail">
      {back ? (
        <button type="button" className="text-action back-link" onClick={back}><ArrowLeftIcon size={iconSize.sm} aria-hidden="true" /> Back</button>
      ) : (
        <Link className="text-action back-link" to="/library"><ArrowLeftIcon size={iconSize.sm} aria-hidden="true" /> Library</Link>
      )}
      <div className="detail-header">
        <Poster media={media} sharedId={triggerId} eager />
        <div className="detail-copy">
          <p className="title-kicker">{formatLabel(media)}{media.year ? ` · ${media.year}` : ''}</p>
          <h1 tabIndex={-1} data-long={media.title.length > longTitle || undefined}>{media.title}</h1>
          {media.description ? <p>{media.description}</p> : null}
          {media.genres.length ? <ul className="genres" aria-label="Genres">{media.genres.map((genre) => <li key={genre}>{genre}</li>)}</ul> : null}
          {entry && (entry.status || progressText(entry) !== 'Saved') ? (
            <div className="detail-status">
              <AnimatePresence initial={false}>
                {entry.status ? <motion.span key={entry.status} className="status-label" data-status={entry.status} initial={animate ? 'hidden' : false} animate="visible" variants={rise}>{entry.status}</motion.span> : null}
                {progressText(entry) !== (entry.status ?? 'Saved') ? (
                  <motion.span className="muted" key={'progress-' + progressText(entry)} initial={animate ? 'hidden' : false} animate="visible" variants={crossfade}>{progressText(entry)}</motion.span>
                ) : null}
              </AnimatePresence>
            </div>
          ) : null}
          <div className="detail-actions" role="group" aria-label="Title actions" aria-busy={busy}>
            <button type="button" className="button button-primary" onClick={(event) => onLog(media, event.currentTarget, entry?.status ?? (media.format === 'BOOK' ? 'In progress' : 'Completed'))}>
              <TrackingIcon size={iconSize.md} weight={entry?.status === 'Completed' ? 'fill' : 'regular'} aria-hidden="true" />
              {media.format === 'BOOK' ? (entry ? 'Edit reading progress' : 'Start reading') : trackingAction(media, entry)}
            </button>
            <button
              type="button" className="button button-secondary detail-toggle" aria-pressed={liked} aria-disabled={busy || undefined}
              onClick={() => void savePreference({ kind: 'like', value: !liked })}
            >
              <HeartIcon size={iconSize.md} weight={liked ? 'fill' : 'regular'} aria-hidden="true" />
              {saving === 'like' ? 'Saving…' : 'Like'}
            </button>
            <button
              ref={rateButton} type="button" className="button button-secondary detail-toggle" data-active={Boolean(rating) || undefined}
              aria-haspopup="dialog" aria-label={rating ? `Rate, ${rating}/5 stars` : undefined} aria-disabled={busy || undefined}
              onClick={() => { if (!pending.current) { setPrefError(''); setRatingOpen(true) } }}
            >
              <StarIcon size={iconSize.md} weight={rating ? 'fill' : 'regular'} aria-hidden="true" />
              {saving === 'rating' ? 'Saving…' : rating ? `${rating}/5` : 'Rate'}
            </button>
            <button
              type="button" className="button button-secondary detail-toggle" aria-pressed={watchlisted} aria-disabled={busy || undefined}
              onClick={() => void savePreference({ kind: 'watchlist', value: !watchlisted })}
            >
              <BookmarkSimpleIcon size={iconSize.md} weight={watchlisted ? 'fill' : 'regular'} aria-hidden="true" />
              {saving === 'watchlist' ? 'Saving…' : 'Watchlist'}
            </button>
          </div>
          {prefError && !ratingOpen ? <p role="alert" className="form-error">{prefError}</p> : null}
        </div>
      </div>
      <RatingSheet
        title={media.title}
        rating={rating}
        open={ratingOpen}
        busy={busy}
        error={prefError}
        trigger={rateButton}
        onClose={closeRating}
        onRate={(value) => void savePreference({ kind: 'rating', value })}
      />
      {entry && media.format === 'SERIES' ? <EpisodeTracker entry={entry} episodes={episodes} onEpisode={onEpisode} /> : null}
      {entry ? (
        <section className="shelf detail-section" aria-labelledby="history-heading">
          <h2 id="history-heading">Completion history</h2>
          {entry.completions.length ? (
            <ul className="history-list">
              <AnimatePresence initial={false}>
                {entry.completions.toSorted((a, b) => b.date.localeCompare(a.date)).map((completion) => (
                  <motion.li key={completion.id} variants={crossfade} initial={animate ? 'hidden' : false} animate="visible">
                    <time dateTime={completion.date}>{displayDate(completion.date)}</time>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          ) : (
            <p className="muted">No dated completions yet.</p>
          )}
        </section>
      ) : null}
      {entry ? <RemoveEntry onRemove={() => onRemove(media)} /> : null}
    </article>
  )
}

function RemoveEntry({ onRemove }: { onRemove: () => Promise<void> }) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const animate = useMotionEnabled()

  async function remove() {
    setBusy(true)
    setError('')
    try {
      await onRemove()
    } catch {
      setError('This entry could not be removed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="shelf detail-section" aria-busy={busy}>
      <button type="button" className="text-action danger-action" ref={trigger} aria-expanded={confirm} aria-controls="remove-entry" onClick={() => setConfirm(!confirm)} disabled={busy}>
        Remove from library
      </button>
      {confirm ? (
        <motion.div id="remove-entry" className="remove-entry" variants={rise} initial={animate ? 'hidden' : false} animate="visible">
          <p>Remove this entry and its tracking history from this browser?</p>
          <div className="action-row">
            <button type="button" className="button button-danger" onClick={() => void remove()} disabled={busy}>Remove entry</button>
            <button type="button" className="button button-secondary" onClick={() => { setConfirm(false); trigger.current?.focus() }} disabled={busy}>Keep entry</button>
          </div>
          {error ? <p role="alert" className="form-error">{error}</p> : null}
        </motion.div>
      ) : null}
    </section>
  )
}
