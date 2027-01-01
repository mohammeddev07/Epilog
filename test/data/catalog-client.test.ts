import { afterEach, expect, it, vi } from 'vitest'
import { fetchCatalog, fetchDetails } from '../../src/data/catalog-client'

afterEach(() => vi.unstubAllGlobals())

const movie = { id: 'tmdb:movie:1', identity: { provider: 'tmdb', entity: 'movie', id: '1' }, format: 'MOVIE', anime: false,
  title: 'Shared', description: '', genres: [], catalogedAt: Date.now() }

it('shares one in-flight read between callers, and one caller leaving does not cancel the others', async () => {
  let respond!: (response: Response) => void
  const upstream = vi.fn(() => new Promise<Response>((resolve) => { respond = resolve }))
  vi.stubGlobal('fetch', upstream)
  const leaving = new AbortController()
  const first = fetchCatalog('popular/movies', 'tmdb', undefined, leaving.signal)
  const second = fetchCatalog('popular/movies', 'tmdb', undefined, new AbortController().signal)
  leaving.abort()
  respond(Response.json({ items: [movie] }))
  await expect(first).rejects.toBeDefined()
  await expect(second).resolves.toMatchObject({ items: [{ title: 'Shared' }] })
  expect(upstream).toHaveBeenCalledTimes(1)

  // Once settled, the next read goes to the network again; searches are never shared.
  upstream.mockImplementation(async () => Response.json({ items: [movie] }))
  await fetchCatalog('popular/movies', 'tmdb', undefined, new AbortController().signal)
  await Promise.all([1, 2].map(() => fetchCatalog('search/tmdb', 'tmdb', 'Shared', new AbortController().signal)))
  expect(upstream).toHaveBeenCalledTimes(4)
})

it('keeps only readable details for the titles it asked about', async () => {
  const upstream = vi.fn<typeof fetch>(async () => Response.json({
    items: [movie, { ...movie, id: 'tmdb:movie:9', identity: { ...movie.identity, id: '9' } }, { id: 'tmdb:movie:2', title: 'No identity' }],
    missing: ['tmdb:movie:3', 'tmdb:movie:8', 7],
  }))
  vi.stubGlobal('fetch', upstream)
  const ids = ['tmdb:movie:1', 'tmdb:movie:2', 'tmdb:movie:3']
  expect(await fetchDetails(ids, new AbortController().signal)).toEqual({ items: [movie], missing: ['tmdb:movie:3'] })
  expect([upstream.mock.calls[0][0], JSON.parse(String(upstream.mock.calls[0][1]?.body))]).toEqual(['/api/catalog/details', { ids }])
})

it('rejects failed and unreadable detail responses', async () => {
  const ask = () => fetchDetails(['tmdb:movie:1'], new AbortController().signal)
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'rate_limited' }, { status: 429 })))
  await expect(ask()).rejects.toMatchObject({ status: 429 })
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ items: [movie] })))
  await expect(ask()).rejects.toMatchObject({ status: 502 })
})
