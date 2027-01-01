import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const entry = (id: string, format: string, dates: string[], extra: Record<string, unknown> = {}) => ({
  media: { id, format, anime: id === 'paper-moons' }, status: 'Completed', createdAt: 1, updatedAt: 1, episodes: [],
  completions: dates.map((date) => ({ id: `${id}-${date}`, date })), ...extra,
})
const library = [
  entry('the-last-signal', 'MOVIE', ['2026-03-02', '2026-03-09'], { rating: 5 }),
  entry('paper-moons', 'MOVIE', ['2026-01-10'], { liked: true }),
  entry('glass-tide', 'MOVIE', ['2026-10-20'], { rating: 3 }),
  entry('starlight-courier', 'GAME', ['2025-06-01'], { rating: 5 }),
]

async function open(page: Page, today: string, entries: unknown[] = library) {
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`))
  await page.goto('/settings')
  await page.getByLabel('Epilog backup file').setInputFiles({
    name: 'library.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'epilog-library', version: 2, entries })),
  })
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
  await expect(page.getByText('Backup restored.', { exact: true }).first()).toBeAttached()
}

for (const { colorScheme, width } of [{ colorScheme: 'light', width: 1280 }, { colorScheme: 'dark', width: 375 }] as const) {
  test(`reviews last year in January and saves it as an image, in ${colorScheme} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await open(page, '2027-01-15')
    await page.goto('/')
    await page.getByRole('link', { name: '2026 in review' }).click()
    await expect(page).toHaveURL(/\/library\?view=year$/)
    await expect(page.getByRole('heading', { level: 1, name: '2026 in review' })).toBeFocused()
    await expect(page.getByRole('region', { name: 'Titles finished' })).toContainText('3 titles finished')
    await expect(page.getByRole('region', { name: 'Titles finished' })).toContainText('2 movies, 1 anime')
    await expect(page.locator('.figures > div')).toHaveText([/^Busiest month\s*March$/, /^Top genre\s*Drama$/, /^Longest weekly streak\s*2 weeks$/, /^Finished again\s*1$/])
    await expect(page.getByRole('list', { name: 'First and last finish' }).getByRole('link')).toHaveText([/First finish\s*Paper Moons/, /Last finish\s*Glass Tide/])
    await expect(page.getByRole('list', { name: 'Top picks' }).getByRole('link')).toHaveText([/The Last Signal/, /Paper Moons/])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([])

    await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }) })
    const downloading = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Save image' }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toBe('epilog-2026-in-review.png')
    const image = await readFile(await download.path())
    expect([image.toString('latin1', 1, 4), image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual(['PNG', 1080, 1350])
    await expect(page.getByText('Image saved to your downloads.')).toBeVisible()
  })
}

test('opens the share sheet where files can be shared, and cancelling it downloads nothing', async ({ page }) => {
  await open(page, '2026-06-15')
  await page.goto('/library?view=year')
  await page.evaluate(() => {
    const shared: string[] = []
    Object.assign(window, { shared })
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: (data: ShareData) => Boolean(data.files?.length) })
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: ShareData) => {
      shared.push(...data.files!.map(({ name, type }) => `${name} ${type}`))
      throw new DOMException('Closed', 'AbortError')
    } })
  })
  let downloads = 0
  page.on('download', () => { downloads++ })
  const save = page.getByRole('button', { name: 'Save image' })
  await save.click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: string[] }).shared)).toEqual(['epilog-2026-in-review.png image/png'])
  await expect(save).toBeEnabled()
  expect(downloads).toBe(0)
})

test('is linked from Stats all year but from the Dashboard only in December and January, and says when there is nothing', async ({ page }) => {
  await open(page, '2027-06-15')
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
  await expect(page.getByRole('link', { name: /in review/ })).toHaveCount(0)
  await page.goto('/library?view=stats')
  await page.getByRole('link', { name: '2027 in review' }).click()
  await expect(page.getByRole('heading', { name: 'Nothing finished in 2027 yet' })).toBeVisible()
  await page.getByRole('link', { name: 'Find a title' }).click()
  await expect(page).toHaveURL(/\/search$/)
})
