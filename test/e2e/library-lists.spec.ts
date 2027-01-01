import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

test.use({ viewport: { width: 375, height: 812 } })

const film = (id: string, status: string, updatedAt: number, anime = false) => ({
  media: { id: `lb-${id.replaceAll(' ', '-')}`, format: 'MOVIE', anime, label: id }, status, completions: [], episodes: [], createdAt: updatedAt, updatedAt,
})
const films = [
  film('Heat', 'In progress', 9), film('Alien', 'Planned', 8), film('Brazil', 'Planned', 7), film('Contact', 'Planned', 6),
  film('Dune', 'Completed', 5), film('Akira', 'Completed', 4, true), film('Eragon', 'Dropped', 3),
]

async function openMovies(page: Page, entries: unknown[] = films) {
  await page.goto('/settings')
  await page.getByLabel('Epilog backup file').setInputFiles({
    name: 'library.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'epilog-library', version: 2, entries })),
  })
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
  await expect(page.getByText('Backup restored.', { exact: true }).first()).toBeAttached()
  await page.goto('/library?category=Movies')
}

const tile = (page: Page, name: RegExp) => page.getByRole('group', { name: 'Show by status' }).getByRole('button', { name })
const titles = (page: Page) => page.getByRole('list', { name: 'Library titles' }).getByRole('link')

/** Rows slide into place after a change; a position read before they stop is already wrong by the time the mouse gets there. */
async function rowsSettled(page: Page) {
  await expect.poll(() => page.locator('.title-row').evaluateAll((rows) => rows.every((row) => {
    const [first, item] = [rows[0], row] as HTMLElement[]
    const drawn = item.getBoundingClientRect().top - first.getBoundingClientRect().top
    return Math.abs(drawn - (item.offsetTop - first.offsetTop)) < 1
  }))).toBe(true)
}

async function expectAccessible(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([])
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`a section opens with its counts and groups, in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await openMovies(page)
    await expect(page.getByRole('group', { name: 'Show by status' }).getByRole('button')).toHaveText([/^1 In progress/, /^3 Watchlist/, /^2 Watched/, /^1 Dropped/])
    await expect(page.getByRole('list', { name: 'In progress' }).getByRole('link')).toHaveText([/Heat/])
    await expect(page.getByRole('list', { name: 'Watchlist' }).getByRole('link')).toHaveCount(3)
    await expectAccessible(page)

    await tile(page, /Watchlist/).click()
    await expect(tile(page, /Watchlist/)).toHaveAttribute('aria-pressed', 'true')
    await expect(titles(page)).toHaveText([/Alien/, /Brazil/, /Contact/])
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Actions for Alien' }).click()
    await expectAccessible(page)
    await page.keyboard.press('Escape')
    await tile(page, /Watchlist/).click()
    await expect(page.getByRole('heading', { name: 'Dropped' })).toBeVisible()

    // Anime films stay in Movies, one tap from being the only thing shown.
    await page.getByRole('button', { name: 'Anime films' }).click()
    await expect(page.getByRole('region', { name: 'Saved titles' }).getByRole('link')).toHaveText([/Akira/])

    await page.getByRole('link', { name: 'Stats', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Movie stats' })).toBeFocused()
    await expect(tile(page, /Dropped/)).toHaveText(/^1/)
    await expectAccessible(page)
    await page.setViewportSize({ width: 320, height: 640 })
    for (const path of ['/library', '/library?category=Movies', '/library?category=Movies&status=Watchlist', '/library?view=stats&category=Movies']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(320)
    }
  })
}

test('a row’s menu changes its status, and the toast undoes it', async ({ page }) => {
  await openMovies(page)
  await tile(page, /Watchlist/).click()
  const trigger = page.getByRole('button', { name: 'Actions for Brazil' })
  await trigger.click()
  const menu = page.getByRole('menu', { name: 'Actions for Brazil' })
  await expect(menu.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitem', { name: 'Mark watched' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(trigger).toBeFocused()

  await trigger.click()
  await menu.getByRole('menuitem', { name: 'Start watching' }).click()
  await expect(titles(page)).toHaveText([/Alien/, /Contact/])
  await expect(tile(page, /In progress/)).toHaveText(/^2/)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(titles(page)).toHaveText([/Brazil/, /Alien/, /Contact/]) // restored, and the latest activity
  await expect(tile(page, /In progress/)).toHaveText(/^1/)
})

test('swiping a row finishes or removes it, and a short swipe springs back without opening it', async ({ page }) => {
  await openMovies(page)
  await tile(page, /Watchlist/).click()
  async function swipe(name: string, distance: number) {
    await rowsSettled(page)
    const box = (await page.getByRole('list', { name: 'Library titles' }).getByRole('link', { name }).boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + distance / 2, y, { steps: 6 })
    await page.mouse.move(x + distance, y, { steps: 6 })
    await page.waitForTimeout(120) // settle, so distance decides rather than speed
    await page.mouse.up()
  }
  await swipe('Alien', 60)
  await expect(page).toHaveURL(/category=Movies/)
  await expect(titles(page)).toHaveCount(3)
  await swipe('Alien', 170)
  await expect(titles(page)).toHaveText([/Brazil/, /Contact/])
  await expect(tile(page, /Watched/)).toHaveText(/^3/)
  await swipe('Contact', -170)
  await expect(titles(page)).toHaveText([/Brazil/])
  await expect(tile(page, /Dropped/)).toHaveText(/^1/) // off the Watchlist, not dropped
  await expect(page.locator('.toast-message')).toHaveText(['Alien marked watched.', 'Contact removed from Watchlist.'])
})

test('Watchlist order is set by handle or arrow keys and survives a reload', async ({ page }) => {
  await openMovies(page)
  await tile(page, /Watchlist/).click()
  await page.getByRole('button', { name: /^Move Contact, 3 of 3/ }).focus()
  await page.keyboard.press('ArrowUp')
  await expect(titles(page)).toHaveText([/Alien/, /Contact/, /Brazil/])
  await expect(page.getByRole('button', { name: /^Move Contact, 2 of 3/ })).toBeFocused()

  await rowsSettled(page)
  const handle = (await page.getByRole('button', { name: /^Move Brazil/ }).boundingBox())!
  const first = (await page.getByRole('button', { name: /^Move Alien/ }).boundingBox())!
  const x = handle.x + handle.width / 2
  await page.mouse.move(x, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, handle.y - 10, { steps: 8 })
  await expect(page.locator('.title-row[data-lifted]')).toHaveCount(1)
  await page.mouse.move(x, first.y - 10, { steps: 16 })
  await page.mouse.up()
  await expect(titles(page)).toHaveText([/Brazil/, /Alien/, /Contact/])
  await page.goto('/library?category=Movies&status=Watchlist')
  await expect(titles(page)).toHaveText([/Brazil/, /Alien/, /Contact/])
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Brazil/ }).first()).toBeVisible()
})

test('a long list loads as you reach its end', async ({ page }) => {
  await openMovies(page, Array.from({ length: 130 }, (_, index) => film(`Film ${index + 1}`, 'Completed', 1000 - index)))
  await tile(page, /Watched/).click()
  await expect(titles(page)).toHaveCount(48)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(titles(page)).toHaveCount(96)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(titles(page)).toHaveCount(130)
})

test('a long list keeps loading when a busy browser reports several scroll changes at once', async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.IntersectionObserver
    window.IntersectionObserver = class extends Native {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        let pending: IntersectionObserverEntry[] = []
        super((entries, observer) => {
          if (!pending.length) setTimeout(() => {
            const batch = pending
            pending = []
            callback(batch, observer)
          }, 300)
          pending.push(...entries)
        }, options)
      }
    }
  })
  await openMovies(page, Array.from({ length: 130 }, (_, index) => film(`Film ${index + 1}`, 'Completed', 1000 - index)))
  await tile(page, /Watched/).click()
  for (const count of [48, 96]) {
    await expect(titles(page)).toHaveCount(count)
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  }
  await expect(titles(page)).toHaveCount(130)
})

test('the appearance button switches theme and keeps it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/library')
  await page.getByRole('button', { name: 'Switch to dark appearance' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Switch to light appearance' })).toBeVisible()
})
