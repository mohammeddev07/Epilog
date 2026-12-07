import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const letterboxdFixture = 'docs/export/Letterbxd/letterboxd-inquisitivenerd-2026-12-07-14-55-utc.zip'
const malFixture = 'docs/export/MyAnimeList/animelist_1796655770_-_7295521.xml.gz'

test.use({ reducedMotion: 'reduce' })

test('imports Letterboxd .zip and MyAnimeList .xml.gz exports with format guidance, validation, and re-import deduplication', async ({ page }) => {
  await page.goto('/settings')

  // Format guidance is clearly communicated upfront for both platforms
  await expect(page.getByRole('heading', { name: 'Import from other apps' })).toBeVisible()
  await expect(page.getByText('.zip archive', { exact: true })).toBeVisible()
  await expect(page.getByText('.xml.gz or .xml', { exact: true })).toBeVisible()

  const lbInput = page.getByLabel('Letterboxd export .zip file')
  const malInput = page.getByLabel('MyAnimeList export .xml.gz or .xml file')

  // Rejects mismatched / corrupted files with clear error messages
  await lbInput.setInputFiles({ name: 'watched.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Name,Year,Letterboxd URI\n2025-11-22,Test,2020,https://boxd.it/1\n') })
  await expect(page.getByRole('alert')).toContainText('.zip archive')

  await malInput.setInputFiles({ name: 'bad.xml', mimeType: 'application/xml', buffer: Buffer.from('not xml at all') })
  await expect(page.getByRole('alert')).toContainText('not a valid MyAnimeList')

  // Import real Letterboxd .zip fixture
  await lbInput.setInputFiles(letterboxdFixture)
  await expect(page.getByRole('heading', { name: 'Review Letterboxd import' })).toBeVisible()
  await expect(page.getByText(/Files read:.*watched\.csv/)).toBeVisible()

  // Accessibility check on Settings with import review open
  const violations = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.violations).toEqual([])

  await page.getByRole('button', { name: 'Confirm import' }).click()
  await expect(page.getByText(/Letterboxd import complete: \d+ imported · 0 updated · 0 skipped/)).toBeVisible()

  // Re-importing the same Letterboxd .zip reports 0 new and skips unchanged entries
  await lbInput.setInputFiles(letterboxdFixture)
  await expect(page.getByText(/0 new · 0 to update · \d+ already up to date/)).toBeVisible()
  await page.getByRole('button', { name: 'Confirm import' }).click()
  await expect(page.getByText(/Letterboxd import complete: 0 imported · 0 updated · \d+ skipped/)).toBeVisible()

  // Import real MyAnimeList .xml.gz fixture
  await malInput.setInputFiles(malFixture)
  await expect(page.getByRole('heading', { name: 'Review MyAnimeList import' })).toBeVisible()
  await expect(page.getByText(/315 new · 0 to update · 0 already up to date/)).toBeVisible()
  await page.getByRole('button', { name: 'Confirm import' }).click()
  await expect(page.getByText(/MyAnimeList import complete: 315 imported · 0 updated · 0 skipped/)).toBeVisible()

  // Verify imported items appear in Library sections
  await page.getByRole('link', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('navigation', { name: 'Library sections' }).getByRole('link', { name: /^Movies/ })).toContainText(/\d+/)
  await expect(page.getByRole('navigation', { name: 'Library sections' }).getByRole('link', { name: /^Anime/ })).toContainText('315')
})
