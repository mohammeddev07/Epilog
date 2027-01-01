import { ArrowLeftIcon, DownloadSimpleIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { displayDate, localDate } from '../domain/media'
import type { LibraryEntry } from '../domain/media'
import { categoryText, reviewYear, yearCard, yearFigures, yearInReview } from '../domain/year'
import type { Finish } from '../domain/year'
import { DetailLink, Poster, PosterGrid } from '../ui/MediaCards'
import { iconSize } from '../ui/tokens'
import { saveYearCard } from '../ui/year-image'

const pickLimit = 12

export function YearInReview({ entries }: { entries: ReadonlyMap<string, LibraryEntry> }) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const today = localDate()
  const year = reviewYear(today)
  const review = yearInReview([...entries.values()], year)
  const soFar = today.startsWith(String(year))
  const figures = yearFigures(review)

  async function save() {
    setBusy(true)
    setMessage('')
    try {
      if (await saveYearCard(yearCard(review)) === 'downloaded') setMessage('Image saved to your downloads.')
    } catch {
      setMessage('The image could not be made. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className="page-intro stats-intro">
        <div>
          <Link className="text-action back-link" to="/library?view=stats"><ArrowLeftIcon size={iconSize.sm} aria-hidden="true" /> Stats</Link>
          <h1 tabIndex={-1}>{year} in review</h1>
          <p>{soFar ? 'Everything you’ve finished this year so far.' : `Everything you finished in ${year}.`}</p>
        </div>
      </header>
      {review.finished ? (
        <>
          <section className="year-lead" aria-label="Titles finished">
            <div>
              <p className="year-count"><strong>{review.finished.toLocaleString()}</strong> {review.finished === 1 ? 'title finished' : 'titles finished'}</p>
              <p>{categoryText(review)}</p>
            </div>
            <div className="year-save">
              <button type="button" className="button button-primary" disabled={busy} onClick={() => void save()}>
                <DownloadSimpleIcon size={iconSize.sm} aria-hidden="true" /> Save image
              </button>
              <p role="status">{message}</p>
            </div>
          </section>
          {figures.length ? <dl className="figures">{figures.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null}
          <ul className="year-finishes" aria-label="First and last finish">
            {review.first ? <FinishCard finish={review.first} label="First finish" /> : null}
            {review.last ? <FinishCard finish={review.last} label={soFar ? 'Latest finish' : 'Last finish'} /> : null}
          </ul>
          {review.picks.length ? (
            <section className="shelf saved-titles" aria-labelledby="year-picks">
              <h2 id="year-picks">Top picks</h2>
              <PosterGrid items={review.picks.slice(0, pickLimit).map(({ media }) => media)} entries={entries} shelf="Top picks" showStatus={false} />
            </section>
          ) : null}
        </>
      ) : (
        <div className="empty-state library-empty">
          <h2>Nothing finished in {year}{soFar ? ' yet' : ''}</h2>
          <p>Titles appear here once you log the date you finished them.</p>
          <Link className="button button-secondary" to="/search">Find a title</Link>
        </div>
      )}
    </>
  )
}

function FinishCard({ finish: { entry, date }, label }: { finish: Finish; label: string }) {
  const id = `year-${label.split(' ')[0].toLowerCase()}`
  return (
    <li>
      <DetailLink media={entry.media} id={id} className="progress-card">
        <Poster media={entry.media} sharedId={id} />
        <div>
          <span className="muted">{label}</span>
          <strong>{entry.media.title}</strong>
          <span className="muted">{displayDate(date)}</span>
        </div>
      </DetailLink>
    </li>
  )
}
