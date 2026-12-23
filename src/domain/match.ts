import { normalizeTitleKey, stableHash } from './import'

/** Most titles one lookup request may carry: each costs up to four provider calls, and a Worker request allows 50. */
export const matchBatchLimit = 12

export interface MatchRequest {
  id: string
  title: string
  format: 'MOVIE' | 'SERIES'
  anime: boolean
  year?: number
}

/** Titles that came from a Letterboxd or MyAnimeList import: they have a name but no catalog ID. */
export const isImportedId = (id: string) => /^(lb|mal)-/.test(id)

/**
 * Letterboxd entries keep no year, but their id ends in a hash of "title|year". Trying each year recovers it,
 * which tells remakes and same-named films apart without importing again.
 */
export function importedYear(id: string, label: string, lastYear = new Date().getFullYear() + 5) {
  const hash = /^lb-(?:.*-)?([0-9a-f]{16})$/.exec(id)?.[1]
  if (!hash) return
  const title = normalizeTitleKey(label)
  for (let year = lastYear; year >= 1870; year--) if (stableHash(`${title}|${year}`) === hash) return year
}

const ordinalSeason = /\b(\d+)(?:st|nd|rd|th) season\b/i
const ordinals = ['first', 'second', 'third', 'fourth', 'fifth']
const namedSeason = /\b(first|second|third|fourth|fifth) season\b/i
const numberedSeason = /\bseason (\d+)\b/i

/** Splits "Show 2nd Season Part 2 (2019)" into the name to search for, the season, and the year. */
export function parseImportedTitle(title: string) {
  const season = Number(ordinalSeason.exec(title)?.[1] ?? numberedSeason.exec(title)?.[1] ??
    ordinals.indexOf(namedSeason.exec(title)?.[1].toLowerCase() ?? '') + 1) || undefined
  const year = Number(/\((\d{4})\)\s*$/.exec(title)?.[1] ?? 0) || undefined
  const base = title.replace(/\s*\(\d{4}\)\s*$/, '')
    .replace(ordinalSeason, '').replace(numberedSeason, '').replace(namedSeason, '').replace(/\b(?:final season|(?:part|cour) \d+)\b/gi, '')
    .replace(/\s+/g, ' ').replace(/[\s:,-]+$/, '').trim() || title
  return { base, season, year }
}

/** Searches to try in order, from most to least specific. */
export function searchVariants(title: string) {
  const { base } = parseImportedTitle(title)
  const sequel = base.replace(/\s+(?:II|III|IV|V|R2|[2-9]|Ni!?)$/, '')
  const unnumbered = base.replace(/\b(?:the )?movie(?: \d+)?\s*[:-]\s*/i, '').trim()
  const beforeColon = base.split(/:\s|\s-\s/)[0].trim()
  return [...new Set([base, sequel, unnumbered, beforeColon].filter((value) => value.length > 1))]
}

export const comparableTitle = (title: string) => normalizeTitleKey(title).replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '')
