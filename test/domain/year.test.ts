import { describe, expect, it } from 'vitest'
import type { LibraryEntry, Media } from '../../src/domain/media'
import { isReviewSeason, reviewYear, yearCard, yearInReview } from '../../src/domain/year'

const media = (title: string, fields: Partial<Media> = {}) => ({ id: title, title, format: 'MOVIE', anime: false, genres: [], description: '', ...fields }) as Media
const entry = (title: string, dates: string[], extra: Partial<LibraryEntry> = {}, fields: Partial<Media> = {}): LibraryEntry => ({
  media: media(title, fields), status: 'Completed', watched: [], unwatched: [], updatedAt: 1, ...extra,
  completions: dates.map((date, index) => ({ id: `${title}-${index}`, date })),
})
const titles = (entries: readonly LibraryEntry[]) => entries.map((item) => item.media.title)

describe('which year to review', () => {
  it('is last year during January, and this year so far otherwise', () => {
    expect(['2027-01-01', '2027-01-31', '2027-02-01', '2026-12-31'].map(reviewYear)).toEqual([2026, 2026, 2027, 2026])
  })

  it('is in season in December and January only', () => {
    expect(['2026-11-30', '2026-12-01', '2027-01-31', '2027-02-01'].map(isReviewSeason)).toEqual([false, true, true, false])
  })
})

describe('yearInReview', () => {
  it('counts only titles with a completion dated that year, once each, by category', () => {
    const review = yearInReview([
      entry('Twice', ['2026-03-01', '2026-09-01']),
      entry('Anime film', ['2026-01-01'], {}, { anime: true }),
      entry('Show', ['2026-12-31'], {}, { format: 'SERIES' }),
      entry('Novel', ['2026-05-05'], {}, { format: 'BOOK', bookType: 'Novel' } as Partial<Media>),
      entry('Last year', ['2025-12-31']),
      entry('Next year', ['2027-01-01']),
      entry('Undated', []),
      entry('Episodes only', [], { status: 'In progress', watched: [{ season: 1, number: 1, title: 'E1' }] }, { format: 'SERIES' }),
    ], 2026)
    expect(review.finished).toBe(4)
    expect(review.categories).toEqual([['Movies', 1], ['TV Shows', 1], ['Books', 1], ['Anime', 1]]) // no games, so no games row
  })

  it('counts a title finished again, whether both times were this year or the first was earlier', () => {
    const review = yearInReview([
      entry('Both this year', ['2026-03-01', '2026-09-01']),
      entry('First in 2020', ['2020-01-01', '2026-09-01']),
      entry('Again next year', ['2026-09-01', '2027-02-01']),
      entry('Only before', ['2019-01-01', '2020-01-01']),
    ], 2026)
    expect([review.finished, review.rewatched]).toEqual([3, 2])
  })

  it('finds the busiest month, longest weekly streak and top genre from that year alone', () => {
    const review = yearInReview([
      entry('A', ['2026-02-02', '2026-02-09'], {}, { genres: ['Drama'] }),
      entry('B', ['2026-02-16'], {}, { genres: ['Drama', 'Crime'] }),
      entry('C', ['2026-07-01', '2025-07-01', '2025-07-02', '2025-07-03', '2025-07-04'], {}, { genres: ['Crime', 'Drama'] }),
      entry('D', ['2025-07-08', '2025-07-15', '2025-07-22'], {}, { genres: ['Horror'] }),
    ], 2026)
    expect(review.busiestMonth).toEqual(['2026-02', 3])
    expect(review.longestStreakWeeks).toBe(3)
    expect(review.topGenre).toBe('Drama')
  })

  it('names the first and last finish, and only the first when there was just one', () => {
    const entries = [entry('Middle', ['2026-06-01']), entry('Late', ['2026-11-01']), entry('Early', ['2025-01-01', '2026-02-01'])]
    const review = yearInReview(entries, 2026)
    expect([review.first?.entry.media.title, review.first?.date]).toEqual(['Early', '2026-02-01'])
    expect([review.last?.entry.media.title, review.last?.date]).toEqual(['Late', '2026-11-01'])
    const one = yearInReview(entries.slice(0, 1), 2026)
    expect([one.first?.entry.media.title, one.last]).toEqual(['Middle', undefined])
  })

  it('picks titles finished that year that are rated 4 or 5 or liked, best first', () => {
    const review = yearInReview([
      entry('Three', ['2026-01-01'], { rating: 3 }), entry('Four', ['2026-01-02'], { rating: 4 }), entry('Liked', ['2026-01-03'], { liked: true }),
      entry('Five', ['2026-01-04'], { rating: 5 }), entry('Five and liked', ['2026-01-01'], { rating: 5, liked: true }), entry('Newer four', ['2026-02-02'], { rating: 4 }),
      entry('Old five', ['2024-01-01'], { rating: 5 }), entry('Plain', ['2026-01-01']),
    ], 2026)
    expect(titles(review.picks)).toEqual(['Five and liked', 'Five', 'Newer four', 'Four', 'Liked'])
  })

  it('is empty without dated finishes', () => {
    expect(yearInReview([entry('Undated', [])], 2026)).toEqual({ year: 2026, finished: 0, categories: [], busiestMonth: undefined,
      longestStreakWeeks: 0, topGenre: undefined, rewatched: 0, first: undefined, last: undefined, picks: [] })
  })
})

describe('the text on the saved card', () => {
  it('has the headline figures and up to five picks, by title', () => {
    const entries = Array.from({ length: 7 }, (_, index) => entry(`Pick ${index + 1}`, [`2026-03-0${index + 1}`, ...(index ? [] : ['2026-03-20'])], { rating: 5 }, { genres: ['Drama'] }))
    const card = yearCard(yearInReview(entries, 2026), 'en-US')
    expect(card).toEqual({
      year: '2026', finished: '7', finishedLabel: 'titles finished', categories: '7 movies',
      figures: [['March', 'Busiest month'], ['Drama', 'Top genre'], ['2 weeks', 'Longest weekly streak'], ['1', 'Finished again']],
      picks: ['Pick 1', 'Pick 7', 'Pick 6', 'Pick 5', 'Pick 4'], // latest finish first
    })
  })

  it('leaves out figures with nothing to report', () => {
    const card = yearCard(yearInReview([entry('Only', ['2026-03-01']), entry('Game', ['2026-04-01'], {}, { format: 'GAME' })], 2026), 'en-US')
    expect(card).toMatchObject({ categories: '1 movie, 1 game', figures: [], picks: [] })
  })
})
