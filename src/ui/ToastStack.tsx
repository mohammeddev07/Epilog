import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useEffectEvent, useState } from 'react'
import { DrawnCheck } from './DrawnCheck'
import { duration, easeOut, layoutSpring, useMotionEnabled } from './motion'
import { iconSize } from './tokens'

export interface Toast { id: number; message: string; done?: boolean; undo?: () => void }

export const toastLimit = 3
const step = 60 // one toast plus its gap, in px

/** Newest in front, older ones pressed into a pile behind it. Hover, focus or a tap fans them out and stops the clock. */
export function ToastStack({ toasts, onDismiss }: { toasts: readonly Toast[]; onDismiss: (id: number) => void }) {
  const animate = useMotionEnabled()
  const [paused, setPaused] = useState(false)
  const expanded = paused && toasts.length > 1
  if (paused && !toasts.length) setPaused(false)

  return (
    <div className="save-announcement" onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <AnimatePresence>
        {toasts.map((toast, index) => {
          const depth = toasts.length - 1 - index
          const place = expanded ? { y: -depth * step, scale: 1 } : { y: -depth * 8, scale: 1 - depth * 0.05 }
          return (
            <motion.span key={toast.id} style={{ zIndex: index }} data-depth={depth}
              initial={animate ? { opacity: 0, y: 24, scale: 0.96 } : false}
              animate={{ opacity: 1, ...place }}
              exit={animate ? { opacity: 0, scale: 0.92, transition: { duration: duration.fast, ease: easeOut } } : undefined}
              transition={layoutSpring}>
              <ToastTimer paused={paused} length={toast.undo ? 6000 : 4000} onDone={() => onDismiss(toast.id)} />
              {toast.done ? <DrawnCheck size={iconSize.md} /> : null}
              <span className="toast-message" aria-hidden="true">{toast.message}</span>
              {toast.undo ? <button type="button" className="toast-action" onClick={() => { onDismiss(toast.id); toast.undo?.() }}>Undo</button> : null}
            </motion.span>
          )
        })}
      </AnimatePresence>
    </div>
  )
}

function ToastTimer({ paused, length, onDone }: { paused: boolean; length: number; onDone: () => void }) {
  const finish = useEffectEvent(onDone)
  useEffect(() => {
    if (paused) return
    const timer = window.setTimeout(() => finish(), length)
    return () => window.clearTimeout(timer)
  }, [paused, length])
  return null
}
