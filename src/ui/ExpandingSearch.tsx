import { MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react'
import { useRef } from 'react'
import { iconSize } from './tokens'
import { useDesktop } from './useDesktop'

/** A search icon that unrolls into a field while the heading beside it slides away (see `.section-bar` in styles.css). Desktop has room, so there the field is always open. */
export function ExpandingSearch({ label, placeholder, value, open, onOpen, onChange }: {
  label: string; placeholder: string; value: string; open: boolean; onOpen: (open: boolean) => void; onChange: (value: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const desktop = useDesktop()
  const shown = open || desktop

  function close() {
    onChange('')
    onOpen(false)
    if (!desktop) button.current?.focus({ preventScroll: true })
  }

  return (
    <div className="expanding-search" data-open={shown || undefined}>
      <button ref={button} type="button" className="icon-button" aria-label={label} aria-expanded={shown} title={label}
        onClick={() => {
          onOpen(true)
          // The field is inert until this render commits.
          requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
        }}>
        <MagnifyingGlassIcon size={iconSize.md} aria-hidden="true" />
      </button>
      <div className="expanding-search-field" inert={!shown}>
        <input ref={input} type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(event) => { onChange(event.target.value); onOpen(true) /* stays open if a desktop window narrows */ }}
          onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); close() } }} />
        {desktop && !value ? null : <button type="button" className="icon-button search-clear" aria-label={value ? 'Clear search' : 'Close search'} onClick={() => {
          if (!value) return close()
          onChange('')
          input.current?.focus({ preventScroll: true })
        }}>
          <XIcon size={iconSize.sm} aria-hidden="true" />
        </button>}
      </div>
    </div>
  )
}
