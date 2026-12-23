import { DotsThreeIcon } from '@phosphor-icons/react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { iconSize } from './tokens'

export interface MenuItem { id: string; label: string; icon: ReactNode; danger?: boolean; onSelect: () => void }

const gap = 8

/** A menu that grows out of the button that opened it, from whichever corner is nearest. */
export function OriginMenu({ label, items }: { label: string; items: readonly MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    const panel = menu.current
    const from = button.current?.getBoundingClientRect()
    if (!open || !panel || !from) return
    panel.showPopover()
    const { offsetWidth: width, offsetHeight: height } = panel
    const left = Math.max(gap, Math.min(from.right - width, innerWidth - width - gap))
    const below = from.bottom + gap + height <= innerHeight
    const top = below ? from.bottom + gap / 2 : Math.max(gap, from.top - height - gap / 2)
    panel.style.left = `${left}px`
    panel.style.top = `${top}px`
    panel.style.transformOrigin = `${from.left + from.width / 2 - left}px ${from.top + from.height / 2 - top}px`
    panel.querySelector('button')?.focus({ preventScroll: true })
    // Fixed in the top layer, it would drift off its button.
    const close = () => panel.hidePopover()
    window.addEventListener('scroll', close, { passive: true, once: true })
    return () => window.removeEventListener('scroll', close)
  }, [open])

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const options = [...event.currentTarget.querySelectorAll('button')]
    const at = options.indexOf(document.activeElement as HTMLButtonElement)
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key]
    if (event.key === 'Tab') menu.current?.hidePopover()
    if (next === undefined) return
    event.preventDefault()
    options[(next + options.length) % options.length].focus()
  }

  return (
    <>
      <button ref={button} type="button" className="icon-button row-menu" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen(true)}>
        <DotsThreeIcon size={iconSize.lg} weight="bold" aria-hidden="true" />
      </button>
      {open ? (
        <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} className="origin-menu" onKeyDown={move}
          onToggle={(event) => { if (event.newState === 'closed') setOpen(false) }}>
          {items.map((item) => (
            <button key={item.id} type="button" role="menuitem" tabIndex={-1} className={item.danger ? 'danger-action' : undefined}
              onClick={() => { menu.current?.hidePopover(); item.onSelect() }}>
              {item.icon}{item.label}
            </button>
          ))}
        </div>
      ) : null}
    </>
  )
}
