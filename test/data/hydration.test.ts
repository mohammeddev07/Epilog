import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotHydration, lookupTurn } from '../../src/data/hydration'
import type { TitleDetails } from '../../src/data/catalog-client'
import { createLibrary } from '../../src/data/library'
import type { LibraryStore } from '../../src/data/library'
import type { Media } from '../../src/domain/media'
import type { SyncChange } from '../../src/domain/sync'

const ref = (number: number) => `tmdb:movie:${number}`
const film = (id: string): Media => ({ id, identity: { provider: 'tmdb', entity: 'movie', id: id.split(':')[2] }, format: 'MOVIE', anime: false,
  title: `Film ${id.split(':')[2]}`, description: '', genres: [], catalogedAt: Date.now() })
const found = (ids: readonly string[]): TitleDetails => ({ items: ids.map(film), missing: [] })
const noTurn = async () => {}
const signal = new AbortController().signal

let store: LibraryStore
beforeEach(() => { store = createLibrary(crypto.randomUUID()) })
afterEach(() => store.deleteDatabase())

/** Entries 1…count as sync delivers them: a catalog ID and no details. Higher numbers are more recent. */
async function receive(count: number) {
  await store.applyRemote(Array.from({ length: count }, (_, index): SyncChange => ({
    kind: 'entry', id: `m${index + 1}`, at: index + 1, data: { format: 'MOVIE', anime: false, catalogRef: ref(index + 1), createdAt: 1,
      groups: { progress: { status: 'Completed', at: index + 1 }, liked: { at: 0 }, rating: { at: 0 }, watchlisted: { at: 0 }, label: { at: 0 } } },
  })), {})
}
const recency = (mediaId: string) => Number(mediaId.slice(1))

describe('looking up details for synced titles', () => {
  it('fills in every title, 20 to a request, most recent first', async () => {
    await receive(45)
    const lookup = vi.fn(async (ids: readonly string[]) => found(ids))
    await createSnapshotHydration(store, lookup, noTurn).run(recency, signal)
    expect(lookup.mock.calls.map(([ids]) => [ids.length, ids[0]])).toEqual([[20, ref(45)], [20, ref(25)], [5, ref(5)]])
    expect([...(await store.read()).values()].every(({ media }) => media.title === `Film ${media.identity?.id}`)).toBe(true)
  })

  it('never asks again about titles the catalog doesn’t have', async () => {
    await receive(2)
    const lookup = vi.fn(async (): Promise<TitleDetails> => ({ items: [film(ref(1))], missing: [ref(2)] }))
    const hydration = createSnapshotHydration(store, lookup, noTurn)
    await hydration.run(recency, signal)
    hydration.retry()
    await hydration.run(recency, signal)
    expect(lookup).toHaveBeenCalledTimes(1)
  })

  it('carries on past titles that couldn’t be checked, and asks for them again after reconnecting', async () => {
    await receive(25)
    let broken = true
    const lookup = vi.fn(async (ids: readonly string[]) => found(ids.filter((id) => !broken || id !== ref(25))))
    const hydration = createSnapshotHydration(store, lookup, noTurn)
    await hydration.run(recency, signal)
    expect((await store.missingSnapshots()).map(({ catalogRef }) => catalogRef)).toEqual([ref(25)])
    await hydration.run(recency, signal) // the library re-rendered, with the same title still missing
    expect(lookup).toHaveBeenCalledTimes(2)
    broken = false
    hydration.retry()
    await hydration.run(recency, signal)
    expect(lookup.mock.calls[2][0]).toEqual([ref(25)])
    expect(await store.missingSnapshots()).toEqual([])
  })

  it('stops at a failed request until the missing titles change or the connection returns', async () => {
    await receive(25)
    const lookup = vi.fn(async (ids: readonly string[]) => found(ids)).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const hydration = createSnapshotHydration(store, lookup, noTurn)
    await hydration.run(recency, signal)
    await hydration.run(recency, signal)
    expect(lookup).toHaveBeenCalledTimes(1)
    await receive(26)
    await hydration.run(recency, signal)
    expect(await store.missingSnapshots()).toEqual([])
  })

  it('starts over after being interrupted', async () => {
    await receive(1)
    const controller = new AbortController()
    const lookup = vi.fn(async (ids: readonly string[]) => found(ids))
      .mockImplementationOnce(async () => { controller.abort(); throw controller.signal.reason })
    const hydration = createSnapshotHydration(store, lookup, noTurn)
    await hydration.run(recency, controller.signal)
    await hydration.run(recency, signal)
    expect(await store.missingSnapshots()).toEqual([])
  })
})

describe('lookup pacing', () => {
  afterEach(() => vi.useRealTimers())

  it('spaces batches a second apart and allows 40 lookups in any minute', async () => {
    vi.useFakeTimers({ now: 1_000_000_000 })
    const start = Date.now()
    const times: number[] = []
    const turns = (async () => {
      for (let index = 0; index < 41; index++) {
        await lookupTurn(signal, 1_000)
        times.push(Date.now() - start)
      }
    })()
    await vi.advanceTimersByTimeAsync(61_000)
    await turns
    expect(times.slice(0, 3)).toEqual([0, 1_000, 2_000])
    expect(times[39]).toBe(39_000)
    expect(times[40]).toBe(60_000)
  })
})
