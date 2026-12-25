import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const films = Array.from({ length: 12 }, (_, index) => ({
  id: `tmdb:movie:${index + 1}`,
  identity: { provider: 'tmdb', entity: 'movie', id: String(index + 1) },
  format: 'MOVIE', anime: false, title: `Weekly film ${index + 1}`, description: 'A film.', genres: [], year: 2025,
}))

const featured = (page: Page) => page.locator('.featured-title').getByRole('link', { name: /^View / })

test('leads with the most popular title and opens it in the carousel', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'The Last Signal' })).toBeVisible()
  const poster = page.getByRole('list', { name: 'Popular This Week' }).getByRole('link', { name: /The Last Signal/ })
  await expect(featured(page)).toHaveAttribute('href', (await poster.getAttribute('href'))!)
  await page.getByRole('group', { name: 'Popular This Week categories' }).getByRole('button', { name: 'Games' }).click()
  await expect(featured(page)).toHaveAccessibleName('View Starlight Courier')
  await featured(page).click()
  await expect(page).toHaveURL(/category=Games&title=starlight-courier/)
  await expect(page.getByRole('heading', { name: 'Starlight Courier' })).toBeVisible()
})

test('shows the lead and titles in progress together, without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.getByRole('list', { name: 'Popular This Week' }).getByRole('button', { name: 'Mark Paper Moons watched' }).press('Shift+Enter')
  await page.getByRole('radio', { name: 'In progress' }).check()
  await page.getByRole('button', { name: 'Save to library' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(featured(page)).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('list', { name: 'In progress' }).getByRole('link')).toBeInViewport({ ratio: 1 })
})

test('leaves the phone layout without shelf arrows while showing the featured title', async ({ page }) => {
  await page.setViewportSize({ width: 896, height: 900 })
  await page.goto('/')
  await expect(page.getByRole('list', { name: 'Popular This Week' }).getByRole('link').first()).toBeVisible()
  await expect(page.locator('.featured-title')).toHaveCount(1)
  await expect(page.locator('.shelf-arrows')).toHaveCount(0)
})

test.describe('with a full catalog feed', () => {
  test.use({ baseURL: 'http://127.0.0.1:4178', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })

  test('pages a shelf with its arrows and requests the popular feed once', async ({ page }) => {
    const requested: string[] = []
    const answer = Promise.withResolvers<void>()
    await page.route((url) => url.pathname.startsWith('/api/catalog/'), async (route) => {
      const { pathname } = new URL(route.request().url())
      requested.push(pathname)
      await answer.promise
      await route.fulfill({ json: { items: films.map((film) => ({ ...film, catalogedAt: Date.now() })), hasMore: false } })
    })
    await page.goto('/')
    const panel = page.locator('.featured-title')
    await expect(panel).toHaveAttribute('data-loading')
    const reserved = await panel.boundingBox()
    answer.resolve()
    await expect(featured(page)).toHaveAccessibleName('View Weekly film 1')
    expect(await panel.boundingBox()).toEqual(reserved)
    expect(requested.filter((path) => path.endsWith('/popular/movies'))).toHaveLength(1)

    const shelf = page.getByRole('list', { name: 'Popular This Week', exact: true })
    const back = page.getByRole('button', { name: 'Scroll Popular This Week back' })
    const forward = page.getByRole('button', { name: 'Scroll Popular This Week forward' })
    await shelf.scrollIntoViewIfNeeded()
    await expect(back).toHaveAttribute('aria-disabled', 'true')
    await forward.focus()
    await forward.press('Enter')
    await expect(shelf.getByRole('link', { name: /Weekly film 12/ })).toBeInViewport({ ratio: 0.9 })
    await expect(forward).toHaveAttribute('aria-disabled', 'true')
    await expect(forward).toBeFocused()
    await back.click()
    await expect(back).toHaveAttribute('aria-disabled', 'true')
    await expect(shelf.getByRole('link', { name: /Weekly film 1 / })).toBeInViewport({ ratio: 0.9 })
    const { violations } = await new AxeBuilder({ page }).include('.page').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(violations).toEqual([])
  })

  test('drops the panel when the catalog is unavailable', async ({ page }) => {
    await page.route((url) => url.pathname.startsWith('/api/catalog/'), (route) => route.fulfill({ status: 503, json: { error: 'provider_unavailable' } }))
    await page.goto('/')
    await expect(page.getByText('Movies catalog is unavailable. Try again.').first()).toBeVisible()
    await expect(page.locator('.featured-title')).toHaveCount(0)
  })
})
