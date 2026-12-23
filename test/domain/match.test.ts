import { expect, it } from 'vitest'
import { stableHash } from '../../src/domain/import'
import { importedYear, parseImportedTitle, searchVariants } from '../../src/domain/match'

it('recovers a Letterboxd year from the import id', () => {
  expect(importedYear(`lb-parasite-${stableHash('parasite|2019')}`, 'Parasite')).toBe(2019)
  expect(importedYear(`lb-${stableHash('寄生虫|2019')}`, '寄生虫')).toBe(2019)
  expect(importedYear(`lb-parasite-${stableHash('parasite')}`, 'Parasite')).toBeUndefined()
  expect(importedYear('mal-5114', 'Fullmetal Alchemist: Brotherhood')).toBeUndefined()
})

it('separates the name of an anime from its season and year', () => {
  expect(parseImportedTitle('Tensei shitara Slime Datta Ken 2nd Season Part 2')).toEqual({ base: 'Tensei shitara Slime Datta Ken', season: 2, year: undefined })
  expect(parseImportedTitle('Haikyuu!! Second Season')).toMatchObject({ base: 'Haikyuu!!', season: 2 })
  expect(parseImportedTitle('Hunter x Hunter (2011)')).toMatchObject({ base: 'Hunter x Hunter', year: 2011 })
  expect(parseImportedTitle('Vinland Saga Season 2')).toMatchObject({ base: 'Vinland Saga', season: 2 })
  expect(searchVariants('Bleach: Sennen Kessen-hen')).toEqual(['Bleach: Sennen Kessen-hen', 'Bleach'])
  expect(searchVariants('Overlord IV')).toEqual(['Overlord IV', 'Overlord'])
})
