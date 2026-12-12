// The real client sign-in and sync code against the real Worker and a node:sqlite D1, with a cookie jar standing in for
// the browser. Only Google is faked: its keys are a locally generated pair, so the Worker's verification really runs.
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAccountRoutes } from '../../worker/auth'
import { createCatalogWorker } from '../../worker/index'
import type { Media } from '../../src/domain/media'
import { clientId, intruder, jwks, start, token } from '../support/google'
import { createTestD1 } from '../support/test-d1'

const origin = 'https://epilog.test'
const cookieName = '__Host-epilog_session'
const movie = (id: string, title: string): Media => ({
  id: `tmdb:movie:${id}`, identity: { provider: 'tmdb', entity: 'movie', id }, format: 'MOVIE', anime: false,
  title, description: '', genres: [], catalogedAt: start,
})
const moon = movie('42', 'Moon')
const sun = movie('43', 'Sun')
const ada = { sub: 'sub-ada', email: 'ada@example.test', name: 'Ada' }
const grace = { sub: 'sub-grace', email: 'grace@example.test', name: 'Grace' }
const neverAsked = () => Promise.reject(new Error('The merge question should not be asked.'))

let db: ReturnType<typeof createTestD1>
let cookies: Map<string, string>
type Page = typeof import('../../src/data/account') & {
  library: typeof import('../../src/data/library').library
  sync: typeof import('../../src/data/sync').sync
}
let page: Page | undefined

/** What `fetch` does in a browser on this origin: sends the jar's cookies and `Origin`, and keeps or drops Set-Cookie. */
async function browserFetch(input: string | URL | Request, init: RequestInit = {}) {
  const worker = createCatalogWorker(fetch, createAccountRoutes({ keys: async () => jwks, now: () => start }))
  const headers = new Headers(init.headers)
  headers.set('Origin', origin)
  if (cookies.size) headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '))
  const response = await worker.fetch(new Request(new URL(String(input), origin), { ...init, headers }), { DB: db, GOOGLE_CLIENT_ID: clientId })
  const [pair, ...attributes] = (response.headers.get('set-cookie') ?? '').split(';').map((part) => part.trim())
  const [name, value] = pair.split('=')
  if (name) {
    if (!value || attributes.includes('Max-Age=0')) cookies.delete(name)
    else cookies.set(name, value)
  }
  return response
}

/** A page load: fresh module instances (as after a reload) over the same IndexedDB, closing the previous page's connection first. */
async function load(): Promise<Page> {
  page?.library.close()
  vi.resetModules()
  const [account, { library }, { sync }] = await Promise.all([
    import('../../src/data/account'), import('../../src/data/library'), import('../../src/data/sync'),
  ])
  return (page = { ...account, library, sync })
}

/** The server's rows for one Google account, as parsed JSON. */
function serverRecords(sub: string) {
  const user = db.dump('users').find((row) => row.google_sub === sub)
  return db.dump('records').filter((row) => user && row.user_id === user.id)
    .map((row) => ({ kind: String(row.kind), id: String(row.record_id), deleted: Boolean(row.deleted), data: row.data ? JSON.parse(String(row.data)) : null }))
}
// Local IDs are random per device and become the record IDs on the server, so they tell whose title is whose.
const liveEntries = (sub: string) => serverRecords(sub).filter((row) => row.kind === 'entry' && !row.deleted).map((row) => row.id).sort()
const localEntries = async () => [...(await page!.library.read()).keys()].sort()
async function log(media: Media) {
  const before = new Set(await localEntries())
  await page!.library.completeToday(media)
  return (await localEntries()).find((id) => !before.has(id))!
}

beforeEach(() => {
  db = createTestD1()
  cookies = new Map()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
  vi.stubGlobal('fetch', browserFetch)
})

afterEach(async () => {
  await page?.library.deleteDatabase()
  page = undefined
  vi.unstubAllGlobals()
})

describe('optional Google sign-in through the real Worker', () => {
  it('lets a guest use the library, and signing in creates a session that survives a reload', async () => {
    let app = await load()
    const moonId = await log(moon)
    expect(await app.library.account()).toBeUndefined()
    await app.sync.syncNow()
    expect(app.sync.state()).toEqual({ status: 'guest' })
    expect(cookies.size).toBe(0)

    await app.signIn(await token(ada), neverAsked)
    expect(cookies.has(cookieName)).toBe(true)
    expect(await app.library.account()).toMatchObject(ada)
    expect(liveEntries('sub-ada')).toEqual([moonId])

    // Reload: the account is still remembered, and the cookie alone authenticates the next sync.
    app = await load()
    expect(await app.library.account()).toMatchObject(ada)
    await app.library.savePreference(moon, { kind: 'like', value: true })
    await app.sync.syncNow()
    expect(app.sync.state()).toMatchObject({ status: 'idle' })
    expect(serverRecords('sub-ada').find((row) => row.kind === 'entry')?.data.groups.liked.value).toBe(true)

    // Without the cookie the device is told to sign in again, and still keeps its library.
    cookies.clear()
    await app.library.savePreference(moon, { kind: 'rating', value: 4 })
    await app.sync.syncNow()
    expect(app.sync.state()).toEqual({ status: 'signed-out' })
    expect(await localEntries()).toEqual([moonId])
  })

  it.each([
    ['another audience', () => token({ ...ada, aud: 'other-client' })],
    ['another issuer', () => token({ ...ada, iss: 'https://evil.test' })],
    ['an expired token', () => token({ ...ada, exp: 1 })],
    ['a token signed by another key', () => token(ada, intruder.privateKey)],
  ])('leaves the guest signed out when Google’s credential is rejected: %s', async (_, credential) => {
    let app = await load()
    const moonId = await log(moon)

    await expect(app.signIn(await credential(), neverAsked)).rejects.toThrow('Sign-in failed with 401')
    expect(cookies.size).toBe(0)
    expect(db.dump('users')).toEqual([])
    expect(await app.library.account()).toBeUndefined()
    expect(await app.library.hasUnsyncedChanges()).toBe(false)
    expect(await localEntries()).toEqual([moonId])
    await app.sync.syncNow()
    expect(app.sync.state()).toEqual({ status: 'guest' })

    app = await load()
    expect(await app.library.account()).toBeUndefined()
  })

  it.each(['replace', 'merge'] as const)('keeps libraries apart when another account signs in and the user chooses %s', async (choice) => {
    const app = await load()
    const moonId = await log(moon)
    await app.signIn(await token(ada), neverAsked)
    await app.signOut(true)
    expect(cookies.size).toBe(0)
    expect(await localEntries()).toEqual([moonId]) // kept as a guest's

    // Grace logs her own title on this device (the question is asked here too), then removes the device's copy.
    await app.signIn(await token(grace), async () => 'replace')
    const sunId = await log(sun)
    await app.sync.syncNow()
    expect(liveEntries('sub-grace')).toEqual([sunId])
    await app.signOut(false)
    expect(await localEntries()).toEqual([])

    // Ada's kept copy meets Grace: the question is asked and her choice is honoured.
    await app.signIn(await token(ada), neverAsked)
    expect(await localEntries()).toEqual([moonId])
    await app.signOut(true)
    const question = vi.fn().mockResolvedValue(choice)
    await app.signIn(await token(grace), question)
    expect(question).toHaveBeenCalledExactlyOnceWith('merge-or-replace')
    const expected = choice === 'replace' ? [sunId] : [moonId, sunId].sort()
    expect(await localEntries()).toEqual(expected)
    expect(liveEntries('sub-grace')).toEqual(expected)
    expect(liveEntries('sub-ada')).toEqual([moonId]) // never touched by Grace's sign-in
  })

  it('never sends one account’s queued changes to the next account that signs in', async () => {
    const app = await load()
    const moonId = await log(moon)
    await app.signIn(await token(ada), neverAsked)
    expect(liveEntries('sub-ada')).toEqual([moonId])

    // Ada's session ends. She removes her only title offline, so the removal is still queued and the library is empty.
    cookies.clear()
    await app.library.remove(moonId)
    expect(await app.library.hasUnsyncedChanges()).toBe(true)

    // Grace signs in on this device. Nothing is left to merge, so she is never asked, and Ada's queue is not hers.
    await app.signIn(await token(grace), neverAsked)
    expect(serverRecords('sub-grace')).toEqual([])
    expect(liveEntries('sub-ada')).toEqual([moonId])
  })
})
