import { gunzipToText, importExpandedSizeLimit, isGzipBytes, isZipBytes } from './archive'
import { clampLabel } from './import'
import type { ImportSkippedItem, ParsedImport } from './import'
import type { BackupEntry, EpisodeActivity } from './backup'
import { isCalendarDate } from './media'
import type { Completion, Rating, Status } from './media'

const maxEpisodeRowsPerAnime = 5000

const namedEntities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    return namedEntities[entity] ?? match
  })
}

function extractTagValue(block: string, tag: string): string | undefined {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i')
  const match = block.match(pattern)
  if (!match) return undefined
  const raw = match[1].trim()
  const cdata = raw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/)
  if (cdata) return cdata[1].trim()
  return decodeXmlEntities(raw).trim()
}

function mapMalStatus(raw: string | undefined): { status?: Status; watchlisted?: boolean } {
  switch ((raw ?? '').trim().toLowerCase()) {
    case 'completed':
      return { status: 'Completed' }
    case 'watching':
    case 'on-hold':
      return { status: 'In progress' }
    case 'dropped':
      return { status: 'Dropped' }
    case 'plan to watch':
      return { status: 'Planned', watchlisted: true }
    default:
      return {}
  }
}

function mapMalScore(raw: string | undefined): Rating | undefined {
  if (!raw) return undefined
  const score = Number.parseInt(raw, 10)
  if (!Number.isSafeInteger(score) || score <= 0) return undefined
  if (score > 10) return undefined
  return Math.ceil(score / 2) as Rating
}

function parsePositiveInt(raw: string | undefined): number | undefined {
  if (!raw) return undefined
  const n = Number.parseInt(raw, 10)
  return Number.isSafeInteger(n) && n >= 0 ? n : undefined
}

function parseDateTimestamp(date: string | undefined): number | undefined {
  if (!date || date === '0000-00-00' || !isCalendarDate(date)) return undefined
  const ms = Date.parse(`${date}T00:00:00Z`)
  return Number.isFinite(ms) && ms >= 0 ? ms : undefined
}

export async function parseMyAnimeListFile(input: Uint8Array | ArrayBuffer, now = Date.now()): Promise<ParsedImport> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)

  if (isZipBytes(bytes)) {
    throw new Error('This looks like a .zip archive (such as a Letterboxd export). MyAnimeList imports require a .xml.gz archive or .xml export file.')
  }

  let xml: string
  if (isGzipBytes(bytes)) {
    xml = await gunzipToText(bytes)
  } else {
    if (bytes.byteLength > importExpandedSizeLimit) {
      throw new Error('This XML file exceeds the 50 MB safety limit.')
    }
    xml = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  }

  const trimmed = xml.replace(/^\uFEFF/, '').trim()
  if (!trimmed.startsWith('<')) {
    throw new Error('This file is not a valid MyAnimeList .xml or .xml.gz export.')
  }

  // Strip XML comments before structural checks
  const withoutComments = trimmed.replace(/<!--[\s\S]*?-->/g, '')
  if (!/<myanimelist(?:\s[^>]*)?>/i.test(withoutComments) || !/<\/myanimelist>/i.test(withoutComments)) {
    throw new Error('This XML file is not a valid MyAnimeList export (missing <myanimelist> root element).')
  }

  const animeBlocks = [...withoutComments.matchAll(/<anime(?:\s[^>]*)?>([\s\S]*?)<\/anime>/gi)]
  if (animeBlocks.length === 0) {
    if (/<manga(?:\s[^>]*)?>/i.test(withoutComments)) {
      throw new Error('This looks like a MyAnimeList manga export. Only MyAnimeList anime exports are supported.')
    }
    return { source: 'mal', entries: [], skipped: [] }
  }

  const entriesById = new Map<string, BackupEntry>()
  const skipped: ImportSkippedItem[] = []

  animeBlocks.forEach((match, index) => {
    const block = match[1]
    const location = `anime #${index + 1}`
    const rawId = extractTagValue(block, 'series_animedb_id')
    const rawTitle = extractTagValue(block, 'series_title')

    if (!rawId || !/^[1-9]\d{0,15}$/.test(rawId)) {
      skipped.push({ title: rawTitle ? clampLabel(rawTitle) : undefined, reason: 'Missing or invalid MyAnimeList anime ID.', location })
      return
    }

    const label = rawTitle ? clampLabel(rawTitle) : ''
    if (!label) {
      skipped.push({ reason: `Missing title for MAL ID ${rawId}.`, location })
      return
    }

    const id = `mal-${rawId}`
    const seriesType = (extractTagValue(block, 'series_type') ?? '').trim().toLowerCase()
    const format = seriesType === 'movie' ? 'MOVIE' : 'SERIES'
    const rawStatus = extractTagValue(block, 'my_status')
    const { status, watchlisted } = mapMalStatus(rawStatus)
    const rawScore = extractTagValue(block, 'my_score')
    const rating = mapMalScore(rawScore)
    if (rawScore && rawScore !== '0' && rating === undefined) {
      skipped.push({ title: label, reason: `Ignored invalid score "${rawScore}".`, location })
    }

    const startDate = extractTagValue(block, 'my_start_date')
    const finishDate = extractTagValue(block, 'my_finish_date')
    const startTs = parseDateTimestamp(startDate)
    const finishTs = parseDateTimestamp(finishDate)

    const createdAt = Math.min(startTs ?? finishTs ?? now, now)
    const updatedAt = Math.max(createdAt, Math.min(finishTs ?? startTs ?? now, now))

    const completions: Completion[] = []
    if (finishDate && finishDate !== '0000-00-00') {
      if (isCalendarDate(finishDate)) {
        completions.push({ id: `${id}-finish-${finishDate}`, date: finishDate })
      } else {
        skipped.push({ title: label, reason: `Ignored invalid finish date "${finishDate}".`, location })
      }
    }

    const episodes: EpisodeActivity[] = []
    if (format === 'SERIES' && status !== 'Completed') {
      const watchedCount = parsePositiveInt(extractTagValue(block, 'my_watched_episodes')) ?? 0
      const capped = Math.min(watchedCount, maxEpisodeRowsPerAnime)
      for (let ep = 1; ep <= capped; ep++) {
        episodes.push({ season: 1, number: ep, watched: true, updatedAt })
      }
    }

    if (!status && rating === undefined && !watchlisted && !completions.length && !episodes.length) {
      skipped.push({ title: label, reason: `Unsupported or missing status "${rawStatus ?? ''}".`, location })
      return
    }

    entriesById.set(id, {
      media: {
        id,
        format,
        anime: true,
        label,
      },
      status,
      rating,
      watchlisted,
      createdAt,
      updatedAt,
      completions,
      episodes,
    })
  })

  return {
    source: 'mal',
    entries: [...entriesById.values()],
    skipped,
  }
}
