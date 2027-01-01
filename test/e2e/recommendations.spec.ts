import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

test.use({ baseURL: 'http://127.0.0.1:4178', reducedMotion: 'reduce' })

const film = (number: number, title: string) => ({ id: `tmdb:movie:${number}`, identity: { provider: 'tmdb', entity: 'movie', id: String(number) },
  format: 'MOVIE', anime: false, title, description: '', genres: [], year: 2020, catalogedAt: Date.now() })
const game = { id: 'igdb:game:7', identity: { provider: 'igdb', entity: 'game', id: '7' }, format: 'GAME', title: 'Star Courier', description: '', genres: [], year: 2020, catalogedAt: Date.now() }
const series = (number: number, title: string, anime: boolean) => ({ ...film(number, title), id: `tmdb:tv:${number}`, identity: { provider: 'tmdb', entity: 'tv', id: String(number) }, format: 'SERIES', anime })
const book = (number: number, title: string) => ({ ...film(number, title), id: `openlibrary:work:OL${number}W`, identity: { provider: 'openlibrary', entity: 'work', id: `OL${number}W` }, format: 'BOOK', bookType: 'Novel', anime: undefined })
const saved = [film(1, 'Moon Lantern'), game, film(2, 'Sun Harbor'), series(5, 'Soul Blade', true), series(6, 'Harbor Watch', false), book(8, 'Paper Crown')]

/** Answers every catalog route; `similar` maps a seed's catalog ID to its suggestions. Records what recommendation requests carried. */
async function catalog(page: Page, similar: Record<string, unknown[]>) {
  const asked: string[] = []
  await page.route((url) => url.pathname.startsWith('/api/catalog/'), (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const [action, id = ''] = decodeURIComponent(url.pathname.replace('/api/catalog/', '')).split('/')
    if (action === 'recommendations') {
      expect([request.method(), url.search, request.postData()]).toEqual(['GET', '', null])
      asked.push(id)
      return route.fulfill({ json: { items: similar[id] ?? [] } })
    }
    if (action === 'search') {
      const { query } = request.postDataJSON() as { query: string }
      return route.fulfill({ json: { items: saved.filter(({ title, identity }) => title === query && identity.provider === id) } })
    }
    if (action === 'detail') return route.fulfill({ json: { items: saved.filter((item) => item.id === id) } })
    return route.fulfill({ json: { items: [], hasMore: false } })
  })
  return asked
}

async function like(page: Page, { id, title }: { id: string; title: string }) {
  await page.goto('/search')
  await page.getByRole('searchbox').fill(title)
  await page.getByRole('link', { name: new RegExp(title) }).click()
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(id)))
  await page.getByRole('button', { name: 'Like', exact: true }).click()
  await expect(page.getByText(`${title} liked.`).first()).toBeAttached()
}

const shelf = (page: Page) => page.getByRole('region', { name: /^Because you liked/ })

for (const { colorScheme, width } of [{ colorScheme: 'light', width: 1280 }, { colorScheme: 'dark', width: 375 }] as const) {
  test(`suggests titles like one you liked, without ones you have, in ${colorScheme} at ${width}px`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.emulateMedia({ colorScheme })
    const asked = await catalog(page, { 'tmdb:movie:1': [film(2, 'Sun Harbor'), film(3, 'Tide Letters'), film(4, 'Glass Kites')] })
    await like(page, saved[2])
    await like(page, saved[0])
    await page.goto('/')
    await expect(shelf(page).getByRole('heading', { name: 'Because you liked Moon Lantern' })).toBeVisible()
    await expect(shelf(page).getByRole('link')).toHaveText([/Tide Letters/, /Glass Kites/])
    await page.reload()
    await expect(shelf(page).getByRole('link')).toHaveCount(2)
    expect(asked).toEqual(['tmdb:movie:1']) // kept on this device, like the other shelves
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect((await new AxeBuilder({ page }).include('.page').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([])

    await context.setOffline(true)
    await expect(shelf(page)).toHaveCount(0)
    await context.setOffline(false)
    await shelf(page).getByRole('button', { name: 'Mark Tide Letters watched' }).click()
    await expect(shelf(page).getByRole('link')).toHaveText([/Glass Kites/])
  })
}

test('falls back to an earlier title, and stays hidden when none has suggestions', async ({ page }) => {
  const asked = await catalog(page, {})
  await like(page, saved[2])
  await like(page, saved[0])
  await page.goto('/')
  await expect.poll(() => asked).toEqual(['tmdb:movie:1', 'tmdb:movie:2']) // newest first, each once
  await expect(shelf(page)).toHaveCount(0)
})

const choose = (page: Page, category: string) => page.getByRole('group', { name: 'Popular This Week categories' }).getByRole('button', { name: category, exact: true }).click()

test('names a liked title from the chosen category', async ({ page }) => {
  await catalog(page, {
    'tmdb:movie:1': [film(3, 'Tide Letters')], 'tmdb:tv:6': [series(11, 'Dock Nine', false)], 'openlibrary:work:OL8W': [book(12, 'Ink Throne')],
    'tmdb:tv:5': [series(13, 'Live Action', false), series(14, 'Spirit Edge', true)], 'igdb:game:7': [{ ...game, id: 'igdb:game:15', identity: { ...game.identity, id: '15' }, title: 'Void Runner' }],
  })
  for (const item of [saved[0], saved[4], saved[5], game, saved[3]]) await like(page, item)
  await page.goto('/')
  for (const [category, seed, suggestion] of [['Movies', 'Moon Lantern', 'Tide Letters'], ['TV Shows', 'Harbor Watch', 'Dock Nine'], ['Books', 'Paper Crown', 'Ink Throne'],
    ['Anime', 'Soul Blade', 'Spirit Edge'], ['Games', 'Star Courier', 'Void Runner']]) {
    await choose(page, category)
    await expect(shelf(page).getByRole('heading', { name: `Because you liked ${seed}` })).toBeVisible()
    await expect(shelf(page).getByRole('link')).toHaveText([new RegExp(suggestion)])
  }
})

test('uses a recently watched title when nothing in the category is liked', async ({ page }) => {
  await catalog(page, { 'tmdb:movie:1': [film(3, 'Tide Letters')], 'tmdb:tv:5': [series(14, 'Spirit Edge', true)] })
  await like(page, saved[3])
  await page.goto('/search')
  await page.getByRole('searchbox').fill('Moon Lantern')
  await page.getByRole('button', { name: 'Mark Moon Lantern watched' }).click()
  await expect(page.getByRole('button', { name: 'Open saved entry for Moon Lantern' })).toBeVisible()
  await page.goto('/')
  await expect(shelf(page).getByRole('heading', { name: 'Because you liked Moon Lantern' })).toBeVisible()
})
