import { statusCounts } from '../domain/stats'
import type { StatusView } from '../domain/stats'
import type { LibraryEntry } from '../domain/media'
import { Odometer } from './Odometer'

/** Where a section's titles stand. Each count is also the button that shows just those titles; pressing it again shows everything. */
export function StatusTiles({ entries, done, value, onChange }: {
  entries: readonly LibraryEntry[]; done: string; value: string; onChange: (status: StatusView | '') => void
}) {
  const counts = statusCounts(entries)
  return (
    <div className="status-tiles" role="group" aria-label="Show by status">
      {(Object.keys(counts) as StatusView[]).map((status) => (
        <button key={status} type="button" aria-pressed={value === status} onClick={() => onChange(value === status ? '' : status)}>
          <strong><Odometer value={counts[status]} /></strong>{' '}
          <span>{status === 'Completed' ? done : status}</span>
        </button>
      ))}
    </div>
  )
}
