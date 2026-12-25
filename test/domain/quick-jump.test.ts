import { describe, expect, it } from 'vitest'
import { discoverSections } from '../../src/domain/catalog'
import type { LibraryEntry } from '../../src/domain/media'
import { jumpPages, jumpTitleLimit, quickJump, recentTitleLimit } from '../../src/domain/quick-jump'

const saved = (title: string, updatedAt = 0, extra: { year?: number; aliases?: string[] } = {}): LibraryEntry => ({
  media: { id: title, title, format: 'MOVIE', anime: false, genres: [], description: '', ...extra },
  status: 'Completed', completions: [], watched: [], unwatched: [], updatedAt,
})
const titles = (entries: LibraryEntry[], query: string) =>
  quickJump(entries, query).flatMap((group) => group.kind === 'titles' ? group.items.map(({ media }) => media.title) : [])
const kinds = (entries: LibraryEntry[], query: string) => quickJump(entries, query).map(({ kind }) => kind)

describe('quick jump', () => {
  it('offers pages, sections and the most recently updated titles before anything is typed', () => {
    const entries = Array.from({ length: 9 }, (_, index) => saved(`Film ${index}`, index))
    const groups = quickJump(entries, '  ')
    expect(groups.map(({ kind }) => kind)).toEqual(['pages', 'sections', 'titles'])
    expect(groups[0].items).toEqual(jumpPages)
    expect(groups[1].items).toEqual(discoverSections)
    expect(titles(entries, '')).toEqual(['Film 8', 'Film 7', 'Film 6', 'Film 5'].slice(0, recentTitleLimit))
  })

  it('leaves out the titles group when nothing is saved', () => {
    expect(kinds([], '')).toEqual(['pages', 'sections'])
  })

  it('ranks a prefix above a word start above a substring, then the most recent', () => {
    const entries = [saved('Restart', 9), saved('A Star Is Born', 8), saved('Star Wars', 1), saved('Stardust', 2)]
    expect(titles(entries, 'star')).toEqual(['Stardust', 'Star Wars', 'A Star Is Born', 'Restart'])
  })

  it('finds titles by alias, year, accents, punctuation and scattered words', () => {
    const entries = [saved('Spirited Away', 0, { year: 2001, aliases: ['Sen to Chihiro'] }), saved('Amélie', 0), saved('Spider-Man', 0)]
    expect(titles(entries, 'chihiro')).toEqual(['Spirited Away'])
    expect(titles(entries, 'away 2001')).toEqual(['Spirited Away'])
    expect(titles(entries, 'amelie')).toEqual(['Amélie'])
    expect(titles(entries, 'spider man')).toEqual(['Spider-Man'])
  })

  it('caps matching titles', () => {
    expect(titles(Array.from({ length: 20 }, (_, index) => saved(`Film ${index}`)), 'film')).toHaveLength(jumpTitleLimit)
  })

  it('puts the group with the best match first', () => {
    const entries = [saved('Star Wars')]
    expect(kinds(entries, 'sta')).toEqual(['titles', 'pages'])
    expect(kinds([saved('The Library')], 'lib')).toEqual(['pages', 'titles'])
    expect(quickJump(entries, 'anime')).toEqual([{ kind: 'sections', items: ['Anime'] }])
  })

  it('returns nothing when nothing matches', () => {
    expect(quickJump([saved('Heat')], 'zzz')).toEqual([])
    expect(quickJump([saved('Heat')], '!!!')).toEqual([])
  })
})
