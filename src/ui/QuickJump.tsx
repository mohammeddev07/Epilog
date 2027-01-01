import {
  BooksIcon, ChartBarIcon, FilmSlateIcon, GameControllerIcon, GearSixIcon, HouseIcon, LightningIcon, MagnifyingGlassIcon,
  ShootingStarIcon, TelevisionIcon, XIcon,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Link, matchPath, useLocation, useNavigate } from 'react-router'
import { queryLimit } from '../domain/catalog'
import type { DiscoverSection } from '../domain/catalog'
import { formatLabel } from '../domain/media'
import type { LibraryEntry } from '../domain/media'
import { quickJump } from '../domain/quick-jump'
import type { JumpGroup, JumpPage } from '../domain/quick-jump'
import { titlePath, useOpenDetail } from './detail-navigation'
import { Poster } from './MediaCards'
import { iconSize } from './tokens'
import { useDesktop } from './useDesktop'
import { useModal } from './useModal'

const apple = /Mac|iPhone|iPad/.test(navigator.userAgent)

const pageIcons: Record<JumpPage['to'], Icon> = {
  '/': HouseIcon, '/library': BooksIcon, '/search': MagnifyingGlassIcon, '/settings': GearSixIcon, '/library?view=stats': ChartBarIcon,
}
const sectionIcons: Record<DiscoverSection, Icon> = {
  Movies: FilmSlateIcon, 'TV Shows': TelevisionIcon, Books: BooksIcon, Anime: ShootingStarIcon, Games: GameControllerIcon,
}

interface Option { key: string; content: ReactNode; open: () => void }

/** Desktop command palette for pages, Library sections and saved titles. Searches only this device's library. */
export function QuickJump({ entries }: { entries: ReadonlyMap<string, LibraryEntry> }) {
  return useDesktop() ? <Palette entries={entries} /> : null
}

function Palette({ entries }: { entries: ReadonlyMap<string, LibraryEntry> }) {
  const { key: page } = useLocation()
  const [openOn, setOpenOn] = useState<string>()
  const button = useRef<HTMLButtonElement>(null)
  const returnTo = useRef<HTMLElement>(null)
  // Browser Back and Forward close it too.
  if (openOn !== undefined && openOn !== page) setOpenOn(undefined)
  const open = openOn === page
  const dialog = useModal(open, returnTo, 'input')
  const id = useId()
  const close = () => setOpenOn(undefined)

  function show() {
    // The shortcut can be pressed anywhere; focus goes back to where it was.
    const focused = document.activeElement
    returnTo.current = focused instanceof HTMLElement && focused !== document.body ? focused : button.current
    setOpenOn(page)
  }

  const onShortcut = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key.toLowerCase() !== 'k' || event.metaKey === event.ctrlKey || event.altKey || event.shiftKey) return
    if (!open && document.querySelector('dialog:modal')) return
    event.preventDefault()
    if (event.repeat) return
    if (open) close()
    else show()
  })
  useEffect(() => {
    const listen = (event: globalThis.KeyboardEvent) => onShortcut(event)
    document.addEventListener('keydown', listen)
    return () => document.removeEventListener('keydown', listen)
  }, [])

  return (
    <>
      <button ref={button} id={`${id}-trigger`} type="button" className="quick-jump-button" title="Quick Jump"
        aria-haspopup="dialog" aria-keyshortcuts={apple ? 'Meta+K' : 'Control+K'} onClick={show}>
        <LightningIcon size={iconSize.md} aria-hidden="true" />
        <span className="quick-jump-label">Quick Jump</span>
        <kbd aria-hidden="true">{apple ? '⌘ K' : 'Ctrl K'}</kbd>
      </button>
      <dialog ref={dialog} className="quick-jump" aria-label="Quick Jump"
        onCancel={(event) => { event.preventDefault(); close() }}
        // The browser reports a close late; by then it may have been opened again.
        onClose={(event) => { if (!event.currentTarget.open) close() }}
        onClick={(event) => { if (event.target === event.currentTarget) close() }}>
        {open ? <Results entries={entries} triggerId={`${id}-trigger`} onClose={close} /> : null}
      </dialog>
    </>
  )
}

function Results({ entries, triggerId, onClose }: {
  entries: ReadonlyMap<string, LibraryEntry>
  triggerId: string
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const location = useLocation()
  const navigate = useNavigate()
  const openDetail = useOpenDetail()
  const current = location.pathname + location.search

  function go(to: string) {
    onClose()
    void navigate(to, { replace: to === current })
  }

  function openTitle(titleId: string) {
    const to = titlePath(titleId)
    onClose()
    // From one title to another, keep the first one's origin: the page to return to is still that one.
    if (matchPath('/title/:id', location.pathname)) void navigate(to, { state: location.state, replace: to === current })
    else openDetail(titleId, triggerId)
  }

  function describe(group: JumpGroup): { label: string; options: Option[] } {
    switch (group.kind) {
      case 'pages': return { label: 'Pages', options: group.items.map(({ label, to }) => ({
        key: to, content: <LinkContent Icon={pageIcons[to]} label={label} />, open: () => go(to),
      })) }
      case 'sections': return { label: 'Library sections', options: group.items.map((section) => ({
        key: section, content: <LinkContent Icon={sectionIcons[section]} label={section} />,
        open: () => go(`/library?${new URLSearchParams({ category: section })}`),
      })) }
      case 'titles': return { label: query.trim() ? 'Your titles' : 'Recently updated', options: group.items.map(({ media }) => ({
        key: media.id, open: () => openTitle(media.id),
        content: <>
          <Poster media={media} />
          <span className="quick-jump-title">{media.title}</span>{' '}
          <span className="quick-jump-meta">{formatLabel(media)}{media.year ? ` · ${media.year}` : ''}</span>
        </>,
      })) }
    }
  }

  const described = quickJump(entries.values(), query).map((group) => ({ kind: group.kind, ...describe(group) }))
  const options = described.flatMap((group) => group.options)
  const count = options.length
  const groups = described.map((group, index) => ({
    ...group, start: described.slice(0, index).reduce((total, { options }) => total + options.length, 0),
  }))
  // A sync can shorten the list while it is open.
  const selected = Math.min(active, count - 1)
  const optionId = (index: number) => `${id}-option-${index}`

  function move(index: number) {
    const next = (index + count) % count
    setActive(next)
    // The first option brings its group heading back into view with it.
    if (next === 0) list.current?.scrollTo(0, 0)
    else document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' })
  }

  function onKeyDown(event: KeyboardEvent) {
    // Enter and arrows belong to the input method while it is composing.
    if (!count || event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    const actions: Partial<Record<string, () => void>> = {
      ArrowDown: () => move(selected + 1),
      ArrowUp: () => move(selected - 1),
      Home: () => move(0),
      End: () => move(count - 1),
      Enter: () => options[selected].open(),
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  return (
    <div className="quick-jump-body">
      <div className="quick-jump-field">
        <MagnifyingGlassIcon size={iconSize.md} aria-hidden="true" />
        <input type="text" role="combobox" aria-label="Go to a page, section or saved title" placeholder="Go to a page, section or saved title"
          aria-expanded={count > 0} aria-controls={count ? `${id}-list` : undefined} aria-autocomplete="list" aria-haspopup="listbox"
          aria-activedescendant={count ? optionId(selected) : undefined}
          autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={queryLimit}
          value={query} onKeyDown={onKeyDown} onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
            list.current?.scrollTo(0, 0)
          }} />
        <button type="button" className="icon-button" aria-label="Close Quick Jump" onClick={onClose}>
          <XIcon size={iconSize.sm} aria-hidden="true" />
        </button>
      </div>
      <div className="sr-only" role="status">{count ? `${count} ${count === 1 ? 'result' : 'results'}` : 'No matches'}</div>
      {count ? (
        <div ref={list} id={`${id}-list`} role="listbox" aria-label="Quick Jump results" tabIndex={-1} className="quick-jump-list">
          {groups.map(({ kind, label, options, start }) => (
            <div key={kind} role="group" aria-labelledby={`${id}-${kind}`}>
              <div id={`${id}-${kind}`} role="presentation" className="quick-jump-group">{label}</div>
              {options.map((option, offset) => {
                const index = start + offset
                return (
                  <div key={option.key} id={optionId(index)} role="option" aria-selected={index === selected} className="quick-jump-option"
                    // Keeps focus, and so the keyboard, in the field.
                    onMouseDown={(event) => event.preventDefault()}
                    onPointerMove={() => setActive(index)} onClick={option.open}>
                    {option.content}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      ) : (
        <div className="quick-jump-empty">
          <p>No page, section or saved title matches “{query.trim()}”.</p>
          <Link to="/search" className="button button-secondary" onClick={onClose}>Go to Search</Link>
        </div>
      )}
    </div>
  )
}

function LinkContent({ Icon, label }: { Icon: Icon; label: string }) {
  return <><span className="quick-jump-icon"><Icon size={iconSize.md} aria-hidden="true" /></span><span className="quick-jump-title">{label}</span></>
}
