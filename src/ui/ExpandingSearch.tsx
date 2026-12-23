import { MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react'
import { useRef } from 'react'
import { iconSize } from './tokens'

/** A search icon that unrolls into a field while the heading beside it slides away (see `.section-bar` in styles.css). */
export function ExpandingSearch({ label, placeholder, value, open, onOpen, onChange }: {
  label: string; placeholder: string; value: string; open: boolean; onOpen: (open: boolean) => void; onChange: (value: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  function close() {
    onChange('')
    onOpen(false)
    button.current?.focus({ preventScroll: true })
  }

  return (
    <div className="expanding-search" data-open={open || undefined}>
      <button ref={button} type="button" className="icon-button" aria-label={label} aria-expanded={open} title={label}
        onClick={() => {
          onOpen(true)
          // The field is inert until this render commits.
          requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
        }}>
        <MagnifyingGlassIcon size={iconSize.md} aria-hidden="true" />
      </button>
      <div className="expanding-search-field" inert={!open}>
        <input ref={input} type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); close() } }} />
        <button type="button" className="icon-button search-clear" aria-label={value ? 'Clear search' : 'Close search'} onClick={() => {
          if (!value) return close()
          onChange('')
          input.current?.focus({ preventScroll: true })
        }}>
          <XIcon size={iconSize.sm} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
