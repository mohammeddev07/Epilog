import type { CSSProperties, ReactNode } from 'react'
import { DrawnCheck } from './DrawnCheck'
import { iconSize } from './tokens'

/** The button itself becomes the progress bar, fills blue, and opens back up with a drawn check. `share` runs 0 to 1; undefined is idle. */
export function ProgressButton({ share, disabled, label, doneLabel, onClick, children }: {
  share?: number; disabled?: boolean; label: string; doneLabel: string; onClick: () => void; children: ReactNode
}) {
  const phase = share === undefined ? 'idle' : share < 1 ? 'working' : 'done'
  return (
    <span className="progress-button" data-phase={phase} style={{ '--progress-share': share ?? 0 } as CSSProperties}>
      <button type="button" className="button button-primary" disabled={disabled || phase !== 'idle'} onClick={onClick}>
        <span className="progress-button-label">{phase === 'done' ? <><DrawnCheck size={iconSize.md} /> {doneLabel}</> : children}</span>
      </button>
      {phase === 'working' ? <span className="sr-only" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((share ?? 0) * 100)} /> : null}
    </span>
  )
}
