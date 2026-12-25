import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { useMotionEnabled } from './motion'
import { iconSize } from './tokens'

/** Previous and next buttons for the poster row inside `shelf`. Renders nothing while every poster fits. */
export function ShelfArrows({ shelf, label }: { shelf: RefObject<HTMLElement | null>; label: string }) {
  const animate = useMotionEnabled()
  const [back, setBack] = useState(false)
  const [forward, setForward] = useState(false)

  useEffect(() => {
    const list = shelf.current?.querySelector('.poster-grid')
    if (!list) return
    // 2px of slack: fractional card widths can stop a scroll just short of the end.
    const measure = () => {
      setBack(list.scrollLeft > 2)
      setForward(list.scrollLeft + list.clientWidth < list.scrollWidth - 2)
    }
    measure()
    list.addEventListener('scroll', measure, { passive: true })
    const resize = new ResizeObserver(measure)
    resize.observe(list)
    // Cards come and go without resizing the row itself.
    const cards = new MutationObserver(measure)
    cards.observe(list, { childList: true })
    return () => {
      list.removeEventListener('scroll', measure)
      resize.disconnect()
      cards.disconnect()
    }
  }, [shelf])

  function scroll(direction: 1 | -1) {
    const list = shelf.current?.querySelector('.poster-grid')
    list?.scrollBy({ left: direction * list.clientWidth, behavior: animate ? 'smooth' : 'auto' })
  }

  if (!back && !forward) return null
  // aria-disabled keeps focus on the button when a keyboard user reaches the end.
  return (
    <div className="shelf-arrows">
      <button type="button" className="icon-button" aria-label={`Scroll ${label} back`} aria-disabled={!back || undefined} onClick={() => scroll(-1)}>
        <CaretLeftIcon size={iconSize.md} aria-hidden="true" />
      </button>
      <button type="button" className="icon-button" aria-label={`Scroll ${label} forward`} aria-disabled={!forward || undefined} onClick={() => scroll(1)}>
        <CaretRightIcon size={iconSize.md} aria-hidden="true" />
      </button>
    </div>
  )
}
