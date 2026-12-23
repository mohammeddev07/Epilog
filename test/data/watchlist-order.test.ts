import { beforeEach, expect, it, vi } from 'vitest'
import { clearWatchlistOrder, inOrder, readWatchlistOrder, saveWatchlistOrder } from '../../src/data/watchlist-order'

beforeEach(() => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  })
})

it('keeps one order per section and drops anything unreadable', () => {
  saveWatchlistOrder('Movies', ['b', 'a'])
  saveWatchlistOrder('Games', ['z'])
  expect(readWatchlistOrder()).toEqual({ Movies: ['b', 'a'], Games: ['z'] })
  clearWatchlistOrder()
  expect(readWatchlistOrder()).toEqual({})
  localStorage.setItem('epilog:watchlist-order:v1', '{"Movies":[1],"Games":["z"]}')
  expect(readWatchlistOrder()).toEqual({ Games: ['z'] })
  localStorage.setItem('epilog:watchlist-order:v1', '{')
  expect(readWatchlistOrder()).toEqual({})
})

it('puts placed titles first and leaves the rest as they were', () => {
  expect(inOrder(['a', 'b', 'c', 'd'], ['c', 'gone', 'a'], (id) => id)).toEqual(['c', 'a', 'b', 'd'])
  expect(inOrder(['a', 'b'], undefined, (id) => id)).toEqual(['a', 'b'])
})
