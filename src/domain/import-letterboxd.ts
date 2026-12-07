import { extractZipTextFiles, isGzipBytes, isZipBytes } from './archive'
import { clampLabel, normalizeTitleKey, slugify, stableHash } from './import'
import type { ImportSkippedItem, ParsedImport } from './import'
import type { BackupEntry } from './backup'
import { isCalendarDate } from './media'
import type { Completion, Rating } from './media'

const recognizedCsvPaths = new Set([
  'watched.csv',
  'ratings.csv',
  'diary.csv',
  'reviews.csv',
  'watchlist.csv',
  'likes/films.csv',
])

/**
 * RFC 4180 CSV parser supporting UTF-8 BOM, CRLF/LF line endings, quoted fields,
 * escaped double quotes (""), and embedded commas/newlines inside quoted cells.
 */
export function parseCsv(text: string): Record<string, string>[] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  if (rows.length === 0) return []
  const headers = rows[0].map((header) => header.trim())
  const records: Record<string, string>[] = []

  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i]
    if (cells.length === 1 && cells[0].trim() === '') continue
    const record: Record<string, string> = {}
    for (let col = 0; col < headers.length; col++) {
      const header = headers[col]
      if (header) record[header] = (cells[col] ?? '').trim()
    }
    records.push(record)
  }

  return records
}

function parseLetterboxdRating(raw: string | undefined): Rating | undefined {
  if (!raw) return undefined
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0.5 || value > 5) return undefined
  return Math.max(1, Math.min(5, Math.round(value))) as Rating
}

function parseDateTimestamp(date: string | undefined): number | undefined {
  if (!date || !isCalendarDate(date)) return undefined
  const ms = Date.parse(`${date}T00:00:00Z`)
  return Number.isFinite(ms) && ms >= 0 ? ms : undefined
}

function parseYear(raw: string | undefined): string {
  if (!raw) return ''
  const trimmed = raw.trim()
  return /^\d{4}$/.test(trimmed) ? trimmed : ''
}

function extractBoxdCode(uri: string | undefined): string | undefined {
  if (!uri) return undefined
  const match = uri.match(/boxd\.it\/([a-zA-Z0-9]+)/i)
  return match?.[1]?.toLowerCase()
}

interface FilmAccumulator {
  key: string
  id: string
  hash: string
  label: string
  watched: boolean
  watchlisted: boolean
  liked: boolean
  rating?: Rating
  ratingAt: number
  completionDates: string[]
  createdAt?: number
  updatedAt?: number
}

export async function parseLetterboxdZip(input: Uint8Array | ArrayBuffer, now = Date.now()): Promise<ParsedImport> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)

  if (!isZipBytes(bytes)) {
    if (isGzipBytes(bytes)) {
      throw new Error('This looks like a .gz archive (such as a MyAnimeList export). Letterboxd imports require the .zip archive exported from Letterboxd.')
    }
    const sample = new TextDecoder().decode(bytes.subarray(0, 256)).trimStart()
    if (sample.startsWith('<') || sample.startsWith('{') || /^Date,Name,Year/i.test(sample)) {
      throw new Error('Letterboxd imports require the .zip archive exported from Letterboxd (containing CSV files such as watched.csv, ratings.csv, diary.csv, or watchlist.csv).')
    }
    throw new Error('This file is not a valid Letterboxd .zip archive.')
  }

  const files = await extractZipTextFiles(bytes, (path) => recognizedCsvPaths.has(path.toLowerCase()))
  if (files.size === 0) {
    throw new Error('No Letterboxd CSV files were found in this .zip archive. Expected files such as watched.csv, ratings.csv, diary.csv, reviews.csv, watchlist.csv, or likes/films.csv.')
  }

  const films = new Map<string, FilmAccumulator>()
  const skipped: ImportSkippedItem[] = []
  const filesRead = [...files.keys()].sort()

  function getOrCreateFilm(
    row: Record<string, string>,
    location: string,
    useUriFallback: boolean,
  ): FilmAccumulator | undefined {
    const rawName = row.Name ?? row.Title ?? ''
    const label = clampLabel(rawName)
    if (!label) {
      skipped.push({ reason: 'Missing film title.', location })
      return undefined
    }
    const year = parseYear(row.Year)
    const normalized = normalizeTitleKey(label)
    const boxdCode = useUriFallback ? extractBoxdCode(row['Letterboxd URI']) : undefined
    const key = year ? `${normalized}|${year}` : boxdCode ? `${normalized}|boxd:${boxdCode}` : normalized

    let film = films.get(key)
    if (!film) {
      const hash = stableHash(key)
      const slug = slugify(label, 28)
      const id = slug ? `lb-${slug}-${hash}` : `lb-${hash}`
      film = {
        key,
        id,
        hash,
        label,
        watched: false,
        watchlisted: false,
        liked: false,
        ratingAt: -1,
        completionDates: [],
      }
      films.set(key, film)
    }

    const rowTime = parseDateTimestamp(row.Date)
    if (rowTime !== undefined) {
      film.createdAt = film.createdAt === undefined ? rowTime : Math.min(film.createdAt, rowTime)
      film.updatedAt = film.updatedAt === undefined ? rowTime : Math.max(film.updatedAt, rowTime)
    }
    return film
  }

  function processCsv(fileName: string, handler: (row: Record<string, string>, rowNumber: number) => void) {
    const text = files.get(fileName)
    if (!text) return
    const rows = parseCsv(text)
    rows.forEach((row, index) => handler(row, index + 2))
  }

  processCsv('watched.csv', (row, line) => {
    const film = getOrCreateFilm(row, `watched.csv:${line}`, true)
    if (!film) return
    film.watched = true
  })

  processCsv('ratings.csv', (row, line) => {
    const film = getOrCreateFilm(row, `ratings.csv:${line}`, true)
    if (!film) return
    const rating = parseLetterboxdRating(row.Rating)
    if (row.Rating && rating === undefined) {
      skipped.push({ title: film.label, reason: `Invalid rating "${row.Rating}".`, location: `ratings.csv:${line}` })
      return
    }
    if (rating !== undefined) {
      const at = parseDateTimestamp(row.Date) ?? now
      if (at >= film.ratingAt) {
        film.rating = rating
        film.ratingAt = at
      }
    }
  })

  processCsv('diary.csv', (row, line) => {
    const film = getOrCreateFilm(row, `diary.csv:${line}`, false)
    if (!film) return
    film.watched = true
    const watchDate = row['Watched Date'] || row.Date
    if (watchDate) {
      if (isCalendarDate(watchDate)) {
        film.completionDates.push(watchDate)
        const at = parseDateTimestamp(watchDate)
        if (at !== undefined) {
          film.createdAt = film.createdAt === undefined ? at : Math.min(film.createdAt, at)
          film.updatedAt = film.updatedAt === undefined ? at : Math.max(film.updatedAt, at)
        }
      } else {
        skipped.push({ title: film.label, reason: `Ignored invalid watch date "${watchDate}".`, location: `diary.csv:${line}` })
      }
    }
    const rating = parseLetterboxdRating(row.Rating)
    if (rating !== undefined) {
      const at = parseDateTimestamp(watchDate) ?? now
      if (at >= film.ratingAt) {
        film.rating = rating
        film.ratingAt = at
      }
    }
  })

  processCsv('reviews.csv', (row, line) => {
    const film = getOrCreateFilm(row, `reviews.csv:${line}`, false)
    if (!film) return
    film.watched = true
    const watchDate = row['Watched Date'] || row.Date
    if (watchDate && isCalendarDate(watchDate) && !film.completionDates.includes(watchDate)) {
      film.completionDates.push(watchDate)
    }
    const rating = parseLetterboxdRating(row.Rating)
    if (rating !== undefined) {
      const at = parseDateTimestamp(watchDate) ?? now
      if (at >= film.ratingAt) {
        film.rating = rating
        film.ratingAt = at
      }
    }
  })

  processCsv('watchlist.csv', (row, line) => {
    const film = getOrCreateFilm(row, `watchlist.csv:${line}`, true)
    if (!film) return
    film.watchlisted = true
  })

  processCsv('likes/films.csv', (row, line) => {
    const film = getOrCreateFilm(row, `likes/films.csv:${line}`, true)
    if (!film) return
    film.liked = true
  })

  const entries: BackupEntry[] = []
  for (const film of films.values()) {
    const status = film.watched ? 'Completed' : film.watchlisted ? 'Planned' : undefined
    if (!status && !film.liked && film.rating === undefined && !film.watchlisted && !film.completionDates.length) {
      continue
    }
    const createdAt = Math.min(film.createdAt ?? now, now)
    const updatedAt = Math.max(createdAt, Math.min(film.updatedAt ?? now, now))

    const dateCounts = new Map<string, number>()
    const completions: Completion[] = film.completionDates
      .toSorted((a, b) => a.localeCompare(b))
      .map((date) => {
        const count = (dateCounts.get(date) ?? 0) + 1
        dateCounts.set(date, count)
        return {
          id: `lb-${film.hash}-${date}-${count}`,
          date,
        }
      })

    entries.push({
      media: {
        id: film.id,
        format: 'MOVIE',
        anime: false,
        label: film.label,
      },
      status,
      liked: film.liked || undefined,
      rating: film.rating,
      watchlisted: film.watchlisted || undefined,
      createdAt,
      updatedAt,
      completions,
      episodes: [],
    })
  }

  return {
    source: 'letterboxd',
    entries,
    skipped,
    filesRead,
  }
}
