import { episodeKey, titleLengthLimit } from './media'
import type { BackupConflict, BackupEntry } from './backup'

export type ImportSource = 'letterboxd' | 'mal'

export interface ImportSkippedItem {
  title?: string
  reason: string
  location?: string
}

export interface ParsedImport {
  source: ImportSource
  entries: BackupEntry[]
  skipped: ImportSkippedItem[]
  filesRead?: string[]
}

export interface ImportPreview {
  parsed: ParsedImport
  revision: string
  newCount: number
  updatedCount: number
  unchangedCount: number
  skippedCount: number
  conflicts: BackupConflict[]
}

export interface ImportSummary {
  source: ImportSource
  imported: number
  updated: number
  unchanged: number
  malformed: number
  skipped: number
}

export function normalizeTitleKey(title: string): string {
  return title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function clampLabel(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ')
  return trimmed.length <= titleLengthLimit ? trimmed : trimmed.slice(0, titleLengthLimit).trimEnd()
}

/** Deterministic 64-bit FNV-1a hex digest for stable, safeIdentifier-compliant IDs. */
export function stableHash(input: string): string {
  const hi = 0xcbf29ce4n
  const lo = 0x84222325n
  let hash = (hi << 32n) | lo
  const prime = 0x100000001b3n
  const mask = 0xffffffffffffffffn
  const bytes = new TextEncoder().encode(input)
  for (const byte of bytes) {
    hash ^= BigInt(byte)
    hash = (hash * prime) & mask
  }
  return hash.toString(16).padStart(16, '0')
}

export function slugify(input: string, maxLength = 32): string {
  return input
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '')
}

/**
 * Re-keys incoming entries that match an existing library entry by normalized title + format + anime
 * when their media IDs don't already match directly, preventing duplicate entries when a user
 * already logged a title manually or via catalog before importing.
 */
function alignToExisting(
  incoming: BackupEntry[],
  current: BackupEntry[],
  existingTitles: ReadonlyMap<string, string>,
): BackupEntry[] {
  const existingById = new Set(current.map((entry) => entry.media.id))
  const existingBySignature = new Map<string, BackupEntry>()
  for (const entry of current) {
    const title = existingTitles.get(entry.media.id) ?? entry.media.label
    if (!title) continue
    const sig = `${entry.media.format}|${entry.media.anime ? '1' : '0'}|${normalizeTitleKey(title)}`
    if (!existingBySignature.has(sig)) existingBySignature.set(sig, entry)
  }

  const usedIds = new Set<string>()
  return incoming.map((entry) => {
    if (existingById.has(entry.media.id)) {
      usedIds.add(entry.media.id)
      return entry
    }
    const label = entry.media.label
    if (!label) return entry
    const sig = `${entry.media.format}|${entry.media.anime ? '1' : '0'}|${normalizeTitleKey(label)}`
    const match = existingBySignature.get(sig)
    if (!match || usedIds.has(match.media.id)) return entry
    usedIds.add(match.media.id)
    return {
      ...entry,
      media: {
        ...entry.media,
        id: match.media.id,
        catalogRef: match.media.catalogRef,
        label: match.media.catalogRef ? match.media.label : (match.media.label ?? entry.media.label),
      },
    }
  })
}

/**
 * Plans an import against the current library:
 * - New titles are added.
 * - Existing titles fill empty fields additively and merge new completions/episodes.
 * - Differing non-empty fields are surfaced as conflicts and resolved via `preferIncoming`.
 */
export function planImport(
  parsed: ParsedImport,
  current: BackupEntry[],
  preferIncoming = false,
  existingTitles: ReadonlyMap<string, string> = new Map(),
) {
  const aligned = alignToExisting(parsed.entries, current, existingTitles)
  const byId = new Map(current.map((entry) => [entry.media.id, entry]))
  const completionOwners = new Map(current.flatMap((entry) => entry.completions.map(({ id }) => [id, entry.media.id])))

  const conflicts: BackupConflict[] = []
  const writes: BackupEntry[] = []
  let newCount = 0
  let updatedCount = 0
  let unchangedCount = 0

  for (const incoming of aligned) {
    const saved = byId.get(incoming.media.id)
    for (const { id } of incoming.completions) {
      const owner = completionOwners.get(id)
      if (owner && owner !== incoming.media.id) {
        throw new Error('An imported completion conflicts with a different title in this library.')
      }
    }

    if (!saved) {
      newCount++
      writes.push(incoming)
      continue
    }

    if (saved.media.format !== incoming.media.format || saved.media.anime !== incoming.media.anime) {
      unchangedCount++
      continue
    }

    let changed = false
    const displayOwned = {
      ...saved.media,
      label: existingTitles.get(saved.media.id) ?? saved.media.label ?? incoming.media.label,
    }

    function mergeField<T extends string | number | boolean | undefined>(field: string, here: T, there: T): T {
      if (there === undefined || here === there) return here
      if (here === undefined) {
        changed = true
        return there
      }
      conflicts.push({
        media: displayOwned,
        field,
        current: String(here),
        incoming: String(there),
      })
      if (preferIncoming) {
        changed = true
        return there
      }
      return here
    }

    const status = mergeField('Status', saved.status, incoming.status)
    const liked = mergeField('Like', saved.liked, incoming.liked)
    const rating = mergeField('Rating', saved.rating, incoming.rating)
    const watchlisted = mergeField('Watchlist', saved.watchlisted, incoming.watchlisted)

    const completions = new Map(saved.completions.map((item) => [item.id, item]))
    const savedDates = new Set(saved.completions.map((item) => item.date))
    for (const item of incoming.completions) {
      const match = completions.get(item.id)
      if (match) {
        const date = mergeField('Completion date', match.date, item.date)
        completions.set(item.id, { ...item, date })
      } else if (!savedDates.has(item.date)) {
        changed = true
        completions.set(item.id, item)
        savedDates.add(item.date)
      }
    }

    const episodes = new Map(saved.episodes.map((item) => [episodeKey(item), item]))
    if (saved.media.format === 'SERIES') {
      for (const item of incoming.episodes) {
        const key = episodeKey(item)
        const match = episodes.get(key)
        if (!match) {
          changed = true
          episodes.set(key, item)
        } else if (match.watched !== item.watched) {
          const watched = mergeField(`Season ${item.season}, episode ${item.number} watched`, match.watched, item.watched)
          if (watched !== match.watched) episodes.set(key, item)
        }
      }
    }

    if (!changed) {
      unchangedCount++
      continue
    }

    updatedCount++
    writes.push({
      ...saved,
      status,
      liked,
      rating,
      watchlisted,
      updatedAt: Math.max(saved.updatedAt, incoming.updatedAt),
      completions: [...completions.values()],
      episodes: [...episodes.values()],
    })
  }

  return {
    writes,
    newCount,
    updatedCount,
    unchangedCount,
    duplicateCount: updatedCount + unchangedCount,
    conflicts,
  }
}
