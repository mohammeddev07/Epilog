import { detailBatchLimit } from '../domain/catalog'
import type { TitleDetails } from './catalog-client'
import type { LibraryStore } from './library'

const minute = 60_000
const lookupsPerMinute = 40 // the Worker allows 60; the rest is for interactive use
const batchSpacing = 1_000 // 20 titles a second at most: TMDB throttles at about 40 requests a second
const sent: number[] = []

export function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason)
      return
    }
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })
}

/** Waits until another background lookup may be sent, at least `spacing` after the last one. All background lookups share one allowance. */
export async function lookupTurn(signal: AbortSignal, spacing = 0) {
  for (;;) {
    const now = Date.now()
    while (sent.length && now - sent[0] >= minute) sent.shift()
    const ready = Math.max(sent.length >= lookupsPerMinute ? sent[0] + minute : 0, sent.length ? sent[sent.length - 1] + spacing : 0)
    if (ready <= now) break
    await wait(ready - now, signal)
  }
  sent.push(Date.now())
}

/**
 * Fills in the details of titles that have only a catalog ID, a batch at a time, most recently updated first. Each
 * batch is stored in one write, so the live library re-renders once. Titles the catalog doesn't have are skipped for
 * the session. Ones it couldn't check, and a request that fails outright (offline, timeout, 429, 5xx), are left until
 * the set of missing titles changes or `retry` is called.
 */
export function createSnapshotHydration(
  store: Pick<LibraryStore, 'missingSnapshots' | 'storeSnapshots'>,
  lookup: (ids: readonly string[], signal: AbortSignal) => Promise<TitleDetails>,
  turn: (signal: AbortSignal, spacing: number) => Promise<void> = lookupTurn,
) {
  const skipped = new Set<string>()
  let stoppedOn = ''

  /** Never rejects. */
  async function run(updatedAt: (mediaId: string) => number, signal: AbortSignal) {
    const tried = new Set<string>() // a title that can't be checked or stored must not be fetched again
    try {
      for (;;) {
        const missing = (await store.missingSnapshots()).filter(({ catalogRef }) => !skipped.has(catalogRef))
          .sort((a, b) => updatedAt(b.mediaId) - updatedAt(a.mediaId))
        const key = missing.map(({ catalogRef }) => catalogRef).sort().join(',')
        const batch = missing.filter(({ catalogRef }) => !tried.has(catalogRef)).slice(0, detailBatchLimit)
        if (!batch.length) stoppedOn = key
        if (key === stoppedOn) return
        await turn(signal, batchSpacing)
        const ids = batch.map(({ catalogRef }) => catalogRef)
        for (const id of ids) tried.add(id)
        let details: TitleDetails
        try {
          details = await lookup(ids, signal)
        } catch (cause) {
          if (!signal.aborted) stoppedOn = key
          throw cause
        }
        for (const id of details.missing) skipped.add(id)
        const found = new Map(details.items.map((media) => [media.id, media]))
        await store.storeSnapshots(batch.flatMap(({ mediaId, catalogRef }) => {
          const media = found.get(catalogRef)
          return media ? [{ mediaId, media }] : []
        }))
      }
    } catch {
      // Offline, throttled, or closed: retried when the missing set changes or the connection returns.
    }
  }

  return { run, retry: () => { stoppedOn = '' } }
}
