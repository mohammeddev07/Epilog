import { StarIcon } from '@phosphor-icons/react'
import type { RefObject } from 'react'
import { ratings } from '../domain/media'
import type { Rating } from '../domain/media'
import { SheetHeader } from './Sheet'
import { iconSize } from './tokens'
import { useModal } from './useModal'

interface Props {
  title: string
  rating?: Rating
  open: boolean
  busy: boolean
  error: string
  trigger: RefObject<HTMLElement | null>
  onClose: () => void
  onRate: (value: Rating | null) => void
}

export function RatingSheet({ title, rating, open, busy, error, trigger, onClose, onRate }: Props) {
  const dialog = useModal(open, trigger, '[data-rating-focus]')

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby="rating-heading" onCancel={(event) => { event.preventDefault(); onClose() }}>
      <div className="sheet-body" aria-busy={busy}>
        <SheetHeader id="rating-heading" title={`Rate ${title}`} closeLabel="Close rating" onClose={onClose} disabled={busy} />
        <div className="rating-options" role="group" aria-label="Stars">
          {ratings.map((value) => (
            <button
              key={value} type="button" className="icon-button" disabled={busy}
              aria-label={value === 1 ? '1 star' : `${value} stars`} aria-pressed={value === rating}
              data-rating-focus={value === (rating ?? ratings[0]) || undefined}
              onClick={() => onRate(value)}
            >
              <StarIcon size={iconSize.xl} weight={rating && value <= rating ? 'fill' : 'regular'} aria-hidden="true" />
            </button>
          ))}
        </div>
        {rating ? <button type="button" className="text-action rating-clear" onClick={() => onRate(null)} disabled={busy}>Clear rating</button> : null}
        {error && open ? <p className="form-error" role="alert">{error}</p> : null}
      </div>
    </dialog>
  )
}
