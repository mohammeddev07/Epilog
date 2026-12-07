import 'fake-indexeddb/auto'
import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it } from 'vitest'
import { createLibrary } from '../../src/data/library'
import type { LibraryStore } from '../../src/data/library'
import { parseBackup } from '../../src/domain/backup-file'
import { parseLetterboxdZip } from '../../src/domain/import-letterboxd'
import { parseMyAnimeListFile } from '../../src/domain/import-mal'
import type { ParsedImport } from '../../src/domain/import'

const databases: LibraryStore[] = []

function open(clock?: () => number) {
  const store = createLibrary(crypto.randomUUID(), clock)
  databases.push(store)
  return store
}

afterEach(async () => {
  await Promise.all(databases.splice(0).map((store) => store.deleteDatabase()))
})

describe('Library import integration', () => {
  it('imports Letterboxd .zip and MyAnimeList .xml.gz fixtures, deduplicates re-imports, and exports valid backups', async () => {
    const store = open(() => Date.UTC(2026, 11, 7))
    const lbZip = await readFile('docs/export/Letterbxd/letterboxd-inquisitivenerd-2026-12-07-14-55-utc.zip')
    const malGz = await readFile('docs/export/MyAnimeList/animelist_1796655770_-_7295521.xml.gz')

    const parsedLb = await parseLetterboxdZip(lbZip, Date.UTC(2026, 11, 7))
    const lbPreview = await store.previewImport(parsedLb)
    expect(lbPreview.newCount).toBe(parsedLb.entries.length)
    expect(lbPreview.updatedCount).toBe(0)
    expect(lbPreview.conflicts).toEqual([])

    const lbSummary = await store.applyImport(lbPreview, false)
    expect(lbSummary).toMatchObject({ source: 'letterboxd', imported: parsedLb.entries.length, updated: 0, skipped: 0 })

    // Re-importing the same Letterboxd archive is completely idempotent
    const lbRepeatPreview = await store.previewImport(parsedLb)
    expect(lbRepeatPreview.newCount).toBe(0)
    expect(lbRepeatPreview.updatedCount).toBe(0)
    expect(lbRepeatPreview.unchangedCount).toBe(parsedLb.entries.length)
    const lbRepeatSummary = await store.applyImport(lbRepeatPreview, false)
    expect(lbRepeatSummary).toMatchObject({ imported: 0, updated: 0, unchanged: parsedLb.entries.length, skipped: parsedLb.entries.length })

    // Import MyAnimeList .xml.gz into the same library
    const parsedMal = await parseMyAnimeListFile(malGz, Date.UTC(2026, 11, 7))
    const malPreview = await store.previewImport(parsedMal)
    expect(malPreview.newCount).toBe(315)
    const malSummary = await store.applyImport(malPreview, false)
    expect(malSummary).toMatchObject({ source: 'mal', imported: 315, updated: 0, skipped: 0 })

    // Exported backup containing both imports must round-trip cleanly through parseBackup
    const backup = await store.exportBackup()
    const reparsed = parseBackup(JSON.stringify(backup))
    expect(reparsed.entries).toHaveLength(parsedLb.entries.length + 315)
  })

  it('fills empty fields additively, surfaces conflicts, respects preferIncoming, and queues sync outbox', async () => {
    const store = open(() => Date.UTC(2026, 11, 7))
    await store.setAccount({ sub: 'user-1', email: 'u@example.test', name: 'User' })

    const initial: ParsedImport = {
      source: 'mal',
      skipped: [],
      entries: [{
        media: { id: 'mal-100', format: 'SERIES', anime: true, label: 'Test Anime' },
        status: 'In progress',
        createdAt: 1000,
        updatedAt: 2000,
        completions: [],
        episodes: [{ season: 1, number: 1, watched: true, updatedAt: 2000 }],
      }],
    }
    const first = await store.applyImport(await store.previewImport(initial), false)
    expect(first).toMatchObject({ imported: 1, updated: 0, skipped: 0 })
    expect(await store.hasUnsyncedChanges()).toBe(true)

    // Second import fills rating (additive) AND conflicts on status (Completed vs In progress)
    const second: ParsedImport = {
      source: 'mal',
      skipped: [{ title: 'Bad Row', reason: 'Missing ID' }],
      entries: [{
        media: { id: 'mal-100', format: 'SERIES', anime: true, label: 'Test Anime' },
        status: 'Completed',
        rating: 5,
        createdAt: 1000,
        updatedAt: 3000,
        completions: [{ id: 'mal-100-finish-2026-01-01', date: '2026-01-01' }],
        episodes: [{ season: 1, number: 1, watched: true, updatedAt: 2000 }],
      }],
    }

    const preview = await store.previewImport(second)
    expect(preview.newCount).toBe(0)
    expect(preview.updatedCount).toBe(1)
    expect(preview.skippedCount).toBe(1)
    expect(preview.conflicts).toHaveLength(1)
    expect(preview.conflicts[0]).toMatchObject({ field: 'Status', current: 'In progress', incoming: 'Completed' })

    // Keep current values: rating & completion are still added, status stays In progress
    const kept = await store.applyImport(preview, false)
    expect(kept).toMatchObject({ imported: 0, updated: 1, malformed: 1, skipped: 1 })
    const afterKeep = (await store.read()).get('mal-100')
    expect(afterKeep).toMatchObject({ status: 'In progress', rating: 5, completions: [{ date: '2026-01-01' }] })

    // Re-preview and choose imported values: status updates to Completed
    const secondPreview = await store.previewImport(second)
    await store.applyImport(secondPreview, true)
    expect((await store.read()).get('mal-100')?.status).toBe('Completed')
  })
})
