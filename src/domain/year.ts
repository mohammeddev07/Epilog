// Year in Review, computed from dated completions only. Hours, episodes and pages have no dates, so a year can't count them.
import { discoverSections } from './catalog'
import type { DiscoverSection } from './catalog'
import { primaryCategory } from './media'
import type { LibraryEntry } from './media'
import { longestRun, rank, week } from './stats'

/** Last year during January, when people look back on it; otherwise this year so far. `today` is YYYY-MM-DD. */
export function reviewYear(today: string) {
  const [year, month] = today.split('-').map(Number)
  return month === 1 ? year - 1 : year
}

/** December and January, when the Dashboard links to the review. */
export const isReviewSeason = (today: string) => ['12', '01'].includes(today.slice(5, 7))

export interface Finish { entry: LibraryEntry; date: string }

export function yearInReview(entries: readonly LibraryEntry[], year: number) {
  const inYear = (date: string) => date.startsWith(`${year}-`)
  const finished = entries.filter(({ completions }) => completions.some(({ date }) => inYear(date)))
  const finishes: Finish[] = finished.flatMap((entry) => entry.completions.filter(({ date }) => inYear(date)).map(({ date }) => ({ entry, date })))
    .toSorted((a, b) => a.date.localeCompare(b.date))
  const dates = finishes.map(({ date }) => date)
  // Later finishes overwrite earlier ones, which leaves each title's latest.
  const latest = new Map(finishes.map(({ entry, date }) => [entry, date]))
  const categories = discoverSections.map((section) => [section, finished.filter(({ media }) => primaryCategory(media) === section).length] as const)
  return {
    year,
    finished: finished.length,
    categories: categories.filter(([, count]) => count > 0),
    busiestMonth: rank(dates.map((date) => date.slice(0, 7)), 1).at(0),
    longestStreakWeeks: longestRun(new Set(dates.map(week))),
    topGenre: rank(finished.flatMap(({ media }) => media.genres), 1).at(0)?.[0],
    // Finished before, this year or earlier. One completed again in a later year doesn't count towards this one.
    rewatched: finished.filter(({ completions }) => completions.filter(({ date }) => inYear(date) || date < `${year}`).length > 1).length,
    first: finishes.at(0),
    last: finishes.length > 1 ? finishes.at(-1) : undefined,
    picks: finished.filter(({ rating, liked }) => liked || (rating ?? 0) >= 4)
      .toSorted((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || Number(b.liked ?? false) - Number(a.liked ?? false) || latest.get(b)!.localeCompare(latest.get(a)!)),
  }
}
export type YearReview = ReturnType<typeof yearInReview>

const nouns: Record<DiscoverSection, readonly [one: string, many: string]> = {
  Movies: ['movie', 'movies'], 'TV Shows': ['TV show', 'TV shows'], Books: ['book', 'books'], Anime: ['anime', 'anime'], Games: ['game', 'games'],
}

export function categoryText({ categories }: YearReview, locale?: string) {
  const count = new Intl.NumberFormat(locale)
  return categories.map(([section, value]) => `${count.format(value)} ${nouns[section][value === 1 ? 0 : 1]}`).join(', ')
}

/** Value and label pairs worth showing: a month or streak of one, or none of something, says nothing. */
export function yearFigures(review: YearReview, locale?: string): (readonly [value: string, label: string])[] {
  const { busiestMonth, topGenre, longestStreakWeeks, rewatched } = review
  const figures: (readonly [string, string] | null)[] = [
    busiestMonth && busiestMonth[1] > 1 ? [new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(new Date(`${busiestMonth[0]}-01T00:00:00Z`)), 'Busiest month'] : null,
    topGenre ? [topGenre, 'Top genre'] : null,
    longestStreakWeeks > 1 ? [`${longestStreakWeeks} weeks`, 'Longest weekly streak'] : null,
    rewatched ? [new Intl.NumberFormat(locale).format(rewatched), 'Finished again'] : null,
  ]
  return figures.filter((figure) => figure !== null)
}

const cardPicks = 5

/** Everything the saved image says. Text only: catalog artwork must not be turned into new images. */
export function yearCard(review: YearReview, locale?: string) {
  return {
    year: String(review.year),
    finished: new Intl.NumberFormat(locale).format(review.finished),
    finishedLabel: review.finished === 1 ? 'title finished' : 'titles finished',
    categories: categoryText(review, locale),
    figures: yearFigures(review, locale),
    picks: review.picks.slice(0, cardPicks).map(({ media }) => media.title),
  }
}
export type YearCard = ReturnType<typeof yearCard>
