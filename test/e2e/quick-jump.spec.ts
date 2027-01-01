import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const shortcut = 'ControlOrMeta+k'
const palette = (page: Page) => page.getByRole('dialog', { name: 'Quick Jump' })
const field = (page: Page) => page.getByRole('combobox', { name: 'Go to a page, section or saved title' })
const trigger = (page: Page) => page.getByRole('button', { name: 'Quick Jump', exact: true })
const activeOption = (page: Page) => palette(page).getByRole('option', { selected: true })

async function openWithSavedTitle(page: Page) {
  await page.goto('/')
  await page.getByRole('list', { name: 'Popular This Week', exact: true }).getByRole('button', { name: 'Mark Paper Moons watched' }).click()
  await expect(page.getByText('Paper Moons marked watched.', { exact: true }).first()).toBeAttached()
}

test('the shortcut toggles it, and nothing is rendered while it is closed', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible()
  await expect(page.locator('.quick-jump *')).toHaveCount(0)
  await page.keyboard.press(shortcut)
  await expect(palette(page)).toBeVisible()
  await expect(field(page)).toBeFocused()
  await page.keyboard.press(shortcut)
  await expect(palette(page)).toBeHidden()
  await expect(page.locator('.quick-jump *')).toHaveCount(0)
})

test('typing and Enter opens a saved title, and Back returns', async ({ page }) => {
  await openWithSavedTitle(page)
  await page.keyboard.press(shortcut)
  await expect(palette(page).getByRole('group', { name: 'Recently updated' }).getByRole('option', { name: /Paper Moons/ })).toBeVisible()
  await field(page).fill('moons')
  await expect(activeOption(page)).toContainText('Paper Moons')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/title\//)
  await expect(palette(page)).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Paper Moons', level: 1 })).toBeFocused()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL('/')
  await expect(trigger(page)).toBeFocused()
})

test('jumps to a Library section from the keyboard and with the pointer', async ({ page }) => {
  await page.goto('/')
  await trigger(page).click()
  await field(page).fill('tv')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/library?category=TV+Shows')
  await expect(page.locator('.page:not([hidden]) h1')).toBeFocused()

  await page.keyboard.press(shortcut)
  await palette(page).getByRole('group', { name: 'Library sections' }).getByRole('option', { name: 'Games' }).click()
  await expect(page).toHaveURL('/library?category=Games')
  await expect(palette(page)).toBeHidden()
  await expect(page.locator('.page:not([hidden]) h1')).toBeFocused()
})

test('arrows, Home and End move the active option and wrap', async ({ page }) => {
  await page.goto('/')
  await trigger(page).click()
  await expect(activeOption(page)).toHaveText('Dashboard')
  await page.keyboard.press('ArrowDown')
  await expect(activeOption(page)).toHaveText('Library')
  await expect(field(page)).toHaveAttribute('aria-activedescendant', await activeOption(page).getAttribute('id') ?? '')
  await page.keyboard.press('End')
  await expect(activeOption(page)).toHaveText('Games')
  await expect(activeOption(page)).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('ArrowDown')
  await expect(activeOption(page)).toHaveText('Dashboard')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Home')
  await expect(activeOption(page)).toHaveText('Dashboard')
  await expect(field(page)).toBeFocused()
})

test('Escape and the backdrop close it and restore focus to the trigger', async ({ page }) => {
  await page.goto('/')
  await trigger(page).click()
  await field(page).fill('set')
  await page.keyboard.press('Escape')
  await expect(palette(page)).toBeHidden()
  await expect(trigger(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('')
  await page.mouse.click(5, 400)
  await expect(palette(page)).toBeHidden()
  await expect(trigger(page)).toBeFocused()
})

test('reopening before the browser reports the close keeps it open', async ({ page }) => {
  await page.goto('/')
  await trigger(page).click()
  await expect(field(page)).toBeFocused()
  await trigger(page).evaluate(async (button: HTMLButtonElement) => {
    const dialog = document.querySelector<HTMLDialogElement>('dialog.quick-jump')!
    const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }))
    dialog.querySelector<HTMLButtonElement>('[aria-label="Close Quick Jump"]')!.click()
    // React commits in microtasks; the dialog's close event is a later task.
    for (let i = 0; i < 20 && dialog.open; i += 1) await Promise.resolve()
    button.click()
    await closed
    await new Promise(requestAnimationFrame)
  })
  await expect(field(page)).toBeFocused()
})

test('says when nothing matches and links to Search', async ({ page }) => {
  await page.goto('/')
  await trigger(page).click()
  await field(page).fill('zzzz')
  await expect(palette(page).getByText('matches “zzzz”')).toBeVisible()
  await expect(palette(page).getByRole('listbox')).toHaveCount(0)
  await palette(page).getByRole('link', { name: 'Go to Search' }).click()
  await expect(page).toHaveURL('/search')
  await expect(palette(page)).toBeHidden()
  await expect(page.getByRole('searchbox', { name: 'Search catalog' })).toBeFocused()
})

test('the shortcut leaves another open dialog alone', async ({ page }) => {
  await page.goto('/title/paper-moons')
  await page.getByRole('heading', { name: 'Paper Moons', level: 1 }).waitFor()
  // Stands in for any of the app's own modals.
  await page.evaluate(() => {
    const other = document.body.appendChild(document.createElement('dialog'))
    other.textContent = 'Another dialog'
    other.showModal()
  })
  await page.keyboard.press(shortcut)
  await expect(palette(page)).toBeHidden()
  await expect(page.getByText('Another dialog')).toBeVisible()
})

test('is desktop only', async ({ page }) => {
  await page.goto('/')
  await expect(trigger(page)).toBeVisible()
  await page.keyboard.press(shortcut)
  await expect(palette(page)).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(palette(page)).toHaveCount(0)
  await page.keyboard.press(shortcut)
  await expect(palette(page)).toHaveCount(0)
  await expect(trigger(page)).toHaveCount(0)
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`is accessible with and without results, in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await openWithSavedTitle(page)
    await trigger(page).click()
    const scan = async () => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
    expect(await scan()).toEqual([])
    await field(page).fill('zzzz')
    await expect(palette(page).getByText('matches “zzzz”')).toBeVisible()
    expect(await scan()).toEqual([])
  })
}
