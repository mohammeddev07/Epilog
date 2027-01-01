import { describe, expect, it } from 'vitest'
import type { LibraryEntry, Media } from '../../src/domain/media'
import { notInLibrary, suggestionSeeds } from '../../src/domain/recommend'

const film = (number: number, title = `Film ${number}`, fields: Partial<Media> = {}) => ({ id: `tmdb:movie:${number}`, title, format: 'MOVIE', anime: false, genres: [],
  description: '', identity: { provider: 'tmdb', entity: 'movie', id: String(number) }, ...fields }) as Media
const entry = (media: Media, extra: Partial<LibraryEntry> = {}): LibraryEntry => ({ media, completions: [], watched: [], unwatched: [], updatedAt: 1, ...extra })
const ids = (items: readonly Media[]) => items.map(({ id }) => id)

describe('suggestionSeeds', () => {
  const show = (number: number, anime = false) => film(number, `Show ${number}`, { id: `tmdb:tv:${number}`, format: 'SERIES', anime, identity: { provider: 'tmdb', entity: 'tv', id: String(number) } } as Partial<Media>)
  const book = film(1, 'Book', { id: 'openlibrary:work:OL1W', format: 'BOOK', bookType: 'Novel', identity: { provider: 'openlibrary', entity: 'work', id: 'OL1W' } } as Partial<Media>)
  const game = film(1, 'Game', { id: 'igdb:game:1', format: 'GAME', identity: { provider: 'igdb', entity: 'game', id: '1' } } as Partial<Media>)

  it('takes the three most recent titles that are liked or rated 4 or 5', () => {
    expect(ids(suggestionSeeds([
      entry(film(1), { rating: 4, updatedAt: 1 }), entry(film(2), { liked: true, updatedAt: 5 }), entry(film(3), { rating: 3, updatedAt: 9 }),
      entry(film(4), { rating: 5, updatedAt: 3 }), entry(film(5), { liked: false, updatedAt: 8 }), entry(film(6), { rating: 4, updatedAt: 4 }),
    ], 'Movies', 0))).toEqual(['tmdb:movie:2', 'tmdb:movie:6', 'tmdb:movie:4'])
  })

  it('keeps each category to its own titles, with anime films under Anime', () => {
    const animeFilm = film(9, 'Anime film', { anime: true } as Partial<Media>)
    const library = [film(1), show(2), show(3, true), animeFilm, book, game].map((media, index) => entry(media, { liked: true, updatedAt: 10 - index }))
    const seeds = (category: Parameters<typeof suggestionSeeds>[1]) => ids(suggestionSeeds(library, category, 0))
    expect(seeds('Movies')).toEqual(['tmdb:movie:1'])
    expect(seeds('TV Shows')).toEqual(['tmdb:tv:2'])
    expect(seeds('Anime')).toEqual(['tmdb:tv:3', 'tmdb:movie:9'])
    expect(seeds('Books')).toEqual(['openlibrary:work:OL1W'])
    expect(seeds('Games')).toEqual(['igdb:game:1'])
  })

  it('leaves out titles without a catalog ID', () => {
    expect(suggestionSeeds([entry(film(2, 'Imported', { identity: undefined }), { liked: true, status: 'Completed' })], 'Movies', 0)).toEqual([])
  })

  it('draws on recently watched titles at random only when nothing in the category is liked', () => {
    const watched = Array.from({ length: 15 }, (_, index) => entry(film(index + 1), { status: 'Completed', updatedAt: index + 1 }))
    const recent = new Set(ids(watched.slice(5).map(({ media }) => media)))
    const first = new Set<string>()
    for (let step = 0; step < 50; step++) {
      const seeds = ids(suggestionSeeds(watched, 'Movies', step / 50))
      expect(seeds).toEqual(ids(suggestionSeeds(watched, 'Movies', step / 50))) // steady while the page is open
      expect(new Set(seeds).size).toBe(3)
      expect(seeds.every((id) => recent.has(id))).toBe(true)
      first.add(seeds[0])
    }
    expect(first.size).toBeGreaterThan(3)
    expect(ids(suggestionSeeds([...watched, entry(show(1), { liked: true })], 'Movies', 0))).toHaveLength(3)
    expect(ids(suggestionSeeds([...watched, entry(film(99), { liked: true, updatedAt: 0 })], 'Movies', 0))).toEqual(['tmdb:movie:99'])
  })

  it('never falls back to titles you only planned, dropped or rated low', () => {
    expect(suggestionSeeds([
      entry(film(1), { status: 'Planned' }), entry(film(2), { status: 'Dropped' }), entry(film(3), { status: 'Completed', rating: 2 }), entry(film(4), { watchlisted: true }),
      // Planned again or dropped after being watched: the history stays, but it isn't a recent watch.
      entry(film(6), { status: 'Planned', completions: [{ id: 'a', date: '2020-01-01' }] }), entry(film(7), { status: 'Planned', watched: [{ season: 1, number: 1, title: 'One' }] }),
      entry(film(8), { status: 'Dropped', completions: [{ id: 'b', date: '2020-01-01' }] }),
    ], 'Movies', 0)).toEqual([])
    expect(ids(suggestionSeeds([entry(film(5), { status: 'In progress' })], 'Movies', 0))).toEqual(['tmdb:movie:5'])
    expect(ids(suggestionSeeds([entry(film(9), { completions: [{ id: 'c', date: '2020-01-01' }] })], 'Movies', 0))).toEqual(['tmdb:movie:9']) // no status, but watched
  })
})

describe('notInLibrary', () => {
  it('removes titles already saved, by catalog ID whatever their local id', () => {
    const saved = entry({ ...film(1), id: 'a-local-id' })
    expect(ids(notInLibrary([film(1), film(2)], [saved]))).toEqual(['tmdb:movie:2'])
  })

  it('recognises imported titles by name, format and year', () => {
    const imported = entry(film(0, 'Spider-Man', { id: 'lb-spider', identity: undefined, year: 2002, aliases: ['El Hombre Araña'] }))
    expect(ids(notInLibrary([
      film(1, 'Spider-Man', { year: 2002 }), film(2, 'Spider-Man', { year: 1977 }), film(3, 'El hombre araña', { year: 2003 }),
      film(4, 'Spider-Man', { format: 'SERIES', year: 2002 } as Partial<Media>),
    ], [imported]))).toEqual(['tmdb:movie:2', 'tmdb:movie:4'])
    expect(notInLibrary([film(1, 'Heat', { year: 1995 })], [entry(film(0, 'Heat', { id: 'lb-heat', identity: undefined }))])).toEqual([]) // no year to tell them apart
  })
})
