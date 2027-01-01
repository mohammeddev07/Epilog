import { describe, expect, it } from 'vitest'
import type { LibraryEntry, Media } from '../../src/domain/media'
import { likedSeeds, notInLibrary } from '../../src/domain/recommend'

const film = (number: number, title = `Film ${number}`, fields: Partial<Media> = {}) => ({ id: `tmdb:movie:${number}`, title, format: 'MOVIE', anime: false, genres: [],
  description: '', identity: { provider: 'tmdb', entity: 'movie', id: String(number) }, ...fields }) as Media
const entry = (media: Media, extra: Partial<LibraryEntry> = {}): LibraryEntry => ({ media, completions: [], watched: [], unwatched: [], updatedAt: 1, ...extra })
const ids = (items: readonly Media[]) => items.map(({ id }) => id)

describe('likedSeeds', () => {
  it('takes the three most recent titles that are liked or rated 4 or 5', () => {
    expect(ids(likedSeeds([
      entry(film(1), { rating: 4, updatedAt: 1 }), entry(film(2), { liked: true, updatedAt: 5 }), entry(film(3), { rating: 3, updatedAt: 9 }),
      entry(film(4), { rating: 5, updatedAt: 3 }), entry(film(5), { liked: false, updatedAt: 8 }), entry(film(6), { rating: 4, updatedAt: 4 }),
    ]))).toEqual(['tmdb:movie:2', 'tmdb:movie:6', 'tmdb:movie:4'])
  })

  it('leaves out books and titles without a catalog ID', () => {
    expect(likedSeeds([
      entry(film(1, 'Book', { format: 'BOOK', identity: { provider: 'openlibrary', entity: 'work', id: 'OL1W' } } as Partial<Media>), { liked: true }),
      entry(film(2, 'Imported', { identity: undefined }), { liked: true }),
    ])).toEqual([])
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
