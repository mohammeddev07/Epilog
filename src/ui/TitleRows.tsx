import { ArrowLineUpIcon, BookmarkSimpleIcon, CheckIcon, DotsSixVerticalIcon, MinusCircleIcon, PlayIcon, ProhibitIcon } from '@phosphor-icons/react'
import { animate as animateValue, AnimatePresence, motion, Reorder, useDragControls, useMotionValue, useSpring, useTransform, useVelocity } from 'motion/react'
import { useRef, useState } from 'react'
import { finishedVerb, formatLabel, isWatchlisted, progressText } from '../domain/media'
import type { LibraryEntry, TrackingChange } from '../domain/media'
import { DetailLink, Poster } from './MediaCards'
import { duration, easeOut, layoutSpring, useMotionEnabled } from './motion'
import { OriginMenu } from './OriginMenu'
import type { MenuItem } from './OriginMenu'
import { iconSize } from './tokens'

export type Track = (entry: LibraryEntry, change: TrackingChange) => Promise<void>

interface Props {
  entries: readonly LibraryEntry[]
  label: string
  /** The list these rows are in decides what a left swipe does: leave the Watchlist, or drop the title. */
  list: 'In progress' | 'Watchlist'
  onTrack: Track
  /** Given only when the rows are in your own order and may be moved. */
  onReorder?: (ids: string[]) => void
}

export function TitleRows({ entries, label, list, onTrack, onReorder }: Props) {
  const ids = entries.map(({ media }) => media.id)

  function move(id: string, to: number) {
    if (!onReorder || to < 0 || to >= ids.length) return
    const next = ids.filter((item) => item !== id)
    next.splice(to, 0, id)
    onReorder(next)
    // Moving the row's element can drop focus from its handle.
    requestAnimationFrame(() => document.getElementById(`move-${id}`)?.focus({ preventScroll: true }))
  }

  return (
    <Reorder.Group as="ul" axis="y" values={ids} onReorder={(next) => onReorder?.(next)} className="title-rows" data-list={list} aria-label={label}>
      <AnimatePresence initial={false}>
        {entries.map((entry, index) => (
          <TitleRow key={entry.media.id} entry={entry} list={list} onTrack={onTrack} position={index} count={entries.length}
            linkId={`${label}-${entry.media.id}`.replaceAll(' ', '-').toLowerCase()} onMove={onReorder ? (to) => move(entry.media.id, to) : undefined} />
        ))}
      </AnimatePresence>
    </Reorder.Group>
  )
}

const commitShare = 0.36

function TitleRow({ entry, list, onTrack, position, count, linkId, onMove }: {
  entry: LibraryEntry; list: Props['list']; onTrack: Track; position: number; count: number; linkId: string; onMove?: (to: number) => void
}) {
  const enabled = useMotionEnabled()
  const controls = useDragControls()
  const { media } = entry
  const row = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const swiped = useRef(false)
  const [lifted, setLifted] = useState(false)

  // Dragged by its handle, the card leans with how fast it's moving.
  const y = useMotionValue(0)
  const tilt = useSpring(useTransform(useVelocity(y), [-1400, 0, 1400], [-5, 0, 5], { clamp: true }), { stiffness: 320, damping: 26 })

  const x = useMotionValue(0)
  const finish = useTransform(x, (value) => Math.max(0, value))
  const leave = useTransform(x, (value) => Math.max(0, -value))
  const verb = finishedVerb(media)

  async function run(change: TrackingChange) {
    if (busy.current) return
    busy.current = true
    try {
      await onTrack(entry, change)
    } finally {
      busy.current = false
      // Still here if the save failed, or the title stays in this list.
      if (enabled) void animateValue(x, 0, layoutSpring)
      else x.set(0)
    }
  }

  function settle(offset: number, velocity: number) {
    const width = row.current?.clientWidth ?? 1
    const reach = offset + velocity * 0.12
    if (Math.abs(reach) < width * commitShare || Math.abs(offset) < 24) {
      void animateValue(x, 0, layoutSpring)
      return
    }
    void animateValue(x, Math.sign(reach) * width, { duration: enabled ? duration.fast : 0, ease: easeOut })
    void run(reach > 0 ? 'Completed' : list === 'Watchlist' ? 'unlisted' : 'Dropped')
  }

  const icon = { size: iconSize.md, 'aria-hidden': true } as const
  const start = media.format === 'BOOK' ? 'Start reading' : media.format === 'GAME' ? 'Start playing' : 'Start watching'
  const items: MenuItem[] = [
    ...(entry.status !== 'In progress' ? [{ id: 'start', label: start, icon: <PlayIcon {...icon} />, onSelect: () => void run('In progress') }] : []),
    { id: 'finish', label: `Mark ${verb}`, icon: <CheckIcon {...icon} />, onSelect: () => void run('Completed') },
    ...(onMove && position > 0 ? [{ id: 'top', label: 'Move to top', icon: <ArrowLineUpIcon {...icon} />, onSelect: () => onMove?.(0) }] : []),
    ...(!isWatchlisted(entry) ? [{ id: 'watchlist', label: 'Move to Watchlist', icon: <BookmarkSimpleIcon {...icon} />, onSelect: () => void run('Planned') }] : []),
    ...(isWatchlisted(entry) ? [{ id: 'unlist', label: 'Remove from Watchlist', icon: <MinusCircleIcon {...icon} />, onSelect: () => void run('unlisted') }] : []),
    { id: 'drop', label: 'Drop', icon: <ProhibitIcon {...icon} />, danger: true, onSelect: () => void run('Dropped') },
  ]
  const detail = progressText(entry)

  return (
    <Reorder.Item as="li" value={media.id} className="title-row" data-lifted={lifted || undefined} layout="position"
      dragListener={false} dragControls={controls} style={{ y, rotate: enabled ? tilt : 0 }}
      onDragStart={() => setLifted(true)} onDragEnd={() => setLifted(false)}
      initial={enabled ? { opacity: 0, height: 0 } : false} animate={{ opacity: 1, height: 'auto' }}
      exit={enabled ? { opacity: 0, height: 0, transition: { height: { duration: duration.base, ease: easeOut, delay: 0.06 }, opacity: { duration: duration.fast } } } : undefined}
      transition={enabled ? layoutSpring : { duration: 0 }}>
      <div className="title-row-clip">
        {/* Swipes repeat what the row's menu offers, so these stretching backdrops are decoration. */}
        <motion.span className="swipe-action swipe-finish" style={{ width: finish }} aria-hidden="true"><CheckIcon size={iconSize.lg} weight="bold" /><span>{verb}</span></motion.span>
        <motion.span className="swipe-action swipe-leave" style={{ width: leave }} aria-hidden="true">
          {list === 'Watchlist' ? <MinusCircleIcon size={iconSize.lg} /> : <ProhibitIcon size={iconSize.lg} />}<span>{list === 'Watchlist' ? 'Remove' : 'Drop'}</span>
        </motion.span>
        <motion.div ref={row} className="title-row-card" style={{ x }} drag="x" dragDirectionLock dragMomentum={false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.9}
          onDragStart={() => { swiped.current = true }}
          onDragEnd={(_, info) => { settle(info.offset.x, info.velocity.x); window.setTimeout(() => { swiped.current = false }) }}
          onClickCapture={(event) => { if (swiped.current) { event.preventDefault(); event.stopPropagation() } }}>
          {onMove ? (
            <button type="button" id={`move-${media.id}`} className="icon-button drag-handle" aria-label={`Move ${media.title}, ${position + 1} of ${count}. Use the up and down arrow keys.`}
              onPointerDown={(event) => { event.stopPropagation(); controls.start(event) }}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                event.preventDefault()
                onMove(position + (event.key === 'ArrowUp' ? -1 : 1))
              }}>
              <DotsSixVerticalIcon size={iconSize.md} weight="bold" aria-hidden="true" />
            </button>
          ) : null}
          <DetailLink media={media} id={linkId} className="title-row-link">
            <Poster media={media} sharedId={linkId} />
            <span className="title-row-text">
              <strong>{media.title}</strong>
              <span className="muted">{[formatLabel(media), media.year].filter(Boolean).join(' · ')}</span>
              {detail !== (entry.status ?? 'Saved') && !detail.startsWith('0 ') ? <span className="muted">{detail}</span> : null}
            </span>
          </DetailLink>
          <OriginMenu label={`Actions for ${media.title}`} items={items} />
        </motion.div>
      </div>
    </Reorder.Item>
  )
}
