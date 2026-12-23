import { flushSync } from 'react-dom'
import { easeOut } from './motion'

export interface InkPoint { x: number; y: number }

const root = document.documentElement
const scheme = () => getComputedStyle(root).colorScheme.includes('light dark')
  ? window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  : getComputedStyle(root).colorScheme

/** Applies a theme change so the new colours spread from `from` like ink. Falls back to an instant change. */
export function spreadInk(from: InkPoint | undefined, apply: () => void) {
  const before = scheme()
  if (!from || !document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return apply()
  root.dataset.ink = ''
  const transition = document.startViewTransition(() => flushSync(apply))
  void transition.ready.then(() => {
    if (scheme() === before) return transition.skipTransition()
    const radius = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y))
    const at = `${from.x}px ${from.y}px`
    root.animate({ clipPath: [`circle(0 at ${at})`, `circle(${radius * 0.18}px at ${at})`, `circle(${radius}px at ${at})`] },
      { duration: 620, easing: `cubic-bezier(${easeOut.join(', ')})`, pseudoElement: '::view-transition-new(root)' })
  }).catch(() => undefined)
  void transition.finished.finally(() => { delete root.dataset.ink })
}

/** The middle of the control that was used, which also works for keyboard activation. */
export function centerOf(element: Element): InkPoint {
  const { left, top, width, height } = element.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}
