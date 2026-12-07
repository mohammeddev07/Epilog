import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { sampleLetterboxdZip, sampleMyAnimeListGz } from '../support/import-fixtures'

test.use({ reducedMotion: 'reduce' })

test('imports Letterboxd .zip and MyAnimeList .xml.gz exports with format guidance, validation, and re-import deduplication', async ({ page }) => {
  const lbPayload = {
    name: 'letterboxd-sample-export.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(sampleLetterboxdZip()),
  }
  const malPayload = {
    name: 'animelist_sample.xml.gz',
    mimeType: 'application/gzip',
    buffer: Buffer.from(sampleMyAnimeListGz()),
  }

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

  // Import Letterboxd .zip fixture
  await lbInput.setInputFiles(lbPayload)
  await expect(page.getByRole('heading', { name: 'Review Letterboxd import' })).toBeVisible()
  await expect(page.getByText(/Files read:.*watched\.csv/)).toBeVisible()

  // Accessibility check on Settings with import review open
  const violations = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.violations).toEqual([])

  await page.getByRole('button', { name: 'Confirm import' }).click()
  await expect(page.getByText(/Letterboxd import complete: 6 imported · 0 updated · 0 skipped/)).toBeVisible()

  // Re-importing the same Letterboxd .zip reports 0 new and skips unchanged entries
  await lbInput.setInputFiles(lbPayload)
  await expect(page.getByText(/0 new · 0 to update · 6 already up to date/)).toBeVisible()
  await page.getByRole('button', { name: 'Confirm import' }).click()
  await expect(page.getByText(/Letterboxd import complete: 0 imported · 0 updated · 6 skipped/)).toBeVisible()

  // Import MyAnimeList .xml.gz fixture
  await malInput.setInputFiles(malPayload)
  await expect(page.getByRole('heading', { name: 'Review MyAnimeList import' })).toBeVisible()
  await expect(page.getByText(/5 new · 0 to update · 0 already up to date/)).toBeVisible()
  await page.getByRole('button', { name: 'Confirm import' }).click()
  await expect(page.getByText(/MyAnimeList import complete: 5 imported · 0 updated · 0 skipped/)).toBeVisible()

  // Verify imported items appear in Library sections (6 Letterboxd movies + 1 MAL anime movie = 7 Movies; 5 MAL Anime)
  await page.getByRole('link', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('navigation', { name: 'Library sections' }).getByRole('link', { name: /^Movies/ })).toContainText('7')
  await expect(page.getByRole('navigation', { name: 'Library sections' }).getByRole('link', { name: /^Anime/ })).toContainText('5')
})
