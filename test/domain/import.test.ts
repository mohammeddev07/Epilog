import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { backupFormat, backupVersion } from '../../src/domain/backup'
import { parseBackup } from '../../src/domain/backup-file'
import { parseCsv, parseLetterboxdZip } from '../../src/domain/import-letterboxd'
import { parseMyAnimeListFile } from '../../src/domain/import-mal'
import { buildZip, sampleLetterboxdZip, sampleMyAnimeListGz, sampleMyAnimeListXml } from '../support/import-fixtures'

describe('Letterboxd .zip parser', () => {
  it('parses RFC 4180 CSV with BOM, commas, quotes, and multiline fields', () => {
    const csv = '\uFEFFDate,Name,Year,Review\r\n2025-11-22,"The Good, the Bad and the Ugly",1966,"Line 1\n""Classic"" line 2"\r\n'
    expect(parseCsv(csv)).toEqual([
      { Date: '2025-11-22', Name: 'The Good, the Bad and the Ugly', Year: '1966', Review: 'Line 1\n"Classic" line 2' },
    ])
  })

  it('parses a representative DEFLATE Letterboxd .zip export into valid Epilog backup entries', async () => {
    const zipBytes = sampleLetterboxdZip()
    const parsed = await parseLetterboxdZip(zipBytes, Date.UTC(2026, 11, 7))

    expect(parsed.source).toBe('letterboxd')
    expect(parsed.skipped).toEqual([])
    expect(parsed.filesRead).toContain('watched.csv')
    expect(parsed.filesRead).toContain('watchlist.csv')
    expect(parsed.filesRead).toContain('likes/films.csv')
    expect(parsed.entries).toHaveLength(6)

    const interstellar = parsed.entries.find((e) => e.media.label === 'Interstellar')
    expect(interstellar).toMatchObject({
      status: 'Completed',
      rating: 5,
      media: { format: 'MOVIE', anime: false },
      completions: [{ date: '2025-11-20' }],
    })

    const greenMile = parsed.entries.find((e) => e.media.label === 'The Green Mile')
    expect(greenMile).toMatchObject({ status: 'Completed', liked: true })

    const substance = parsed.entries.find((e) => e.media.label === 'The Substance')
    expect(substance).toMatchObject({ status: 'Planned', watchlisted: true })

    // Deleted entries must never be imported
    expect(parsed.entries.find((e) => e.media.label === 'Deleted Entry')).toBeUndefined()

    // Every normalized entry must pass Epilog's strict backup schema validation
    const validated = parseBackup(JSON.stringify({ format: backupFormat, version: backupVersion, entries: parsed.entries }))
    expect(validated.entries).toHaveLength(parsed.entries.length)
  })

  it('merges watched, ratings, diary rewatches, reviews, watchlist, and likes while ignoring deleted/orphaned CSVs', async () => {
    const zip = buildZip({
      'letterboxd-user/watched.csv': 'Date,Name,Year,Letterboxd URI\n2025-01-10,Parasite,2019,https://boxd.it/hTha\n',
      'letterboxd-user/ratings.csv': 'Date,Name,Year,Letterboxd URI,Rating\n2025-01-11,Parasite,2019,https://boxd.it/hTha,4.5\n2025-01-11,Bad Rating Film,2020,https://boxd.it/xxxx,9.5\n',
      'letterboxd-user/diary.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2025-01-10,Parasite,2019,https://boxd.it/diary1,4.5,,favorite,2025-01-09\n2025-06-01,Parasite,2019,https://boxd.it/diary2,5,Yes,,2025-05-31\n2025-06-02,,2020,https://boxd.it/empty,3,,,2025-06-02\n',
      'letterboxd-user/likes/films.csv': 'Date,Name,Year,Letterboxd URI\n2025-01-10,Parasite,2019,https://boxd.it/hTha\n',
      'letterboxd-user/watchlist.csv': 'Date,Name,Year,Letterboxd URI\n2025-02-01,Dune,2021,https://boxd.it/dune\n',
      'letterboxd-user/deleted/diary.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2025-01-01,Deleted Film,2020,https://boxd.it/del,5,,,2025-01-01\n',
      'letterboxd-user/orphaned/reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2025-01-01,Orphaned Film,2020,https://boxd.it/orp,5,,text,,2025-01-01\n',
    }, false)

    const parsed = await parseLetterboxdZip(zip, Date.UTC(2026, 0, 1))
    expect(parsed.entries.map((e) => e.media.label)).toEqual(['Parasite', 'Dune'])

    const parasite = parsed.entries[0]
    expect(parasite.status).toBe('Completed')
    expect(parasite.rating).toBe(5)
    expect(parasite.liked).toBe(true)
    expect(parasite.completions.map((c) => c.date)).toEqual(['2025-01-09', '2025-05-31'])

    const dune = parsed.entries[1]
    expect(dune.status).toBe('Planned')
    expect(dune.watchlisted).toBe(true)

    expect(parsed.skipped).toHaveLength(2)
    expect(parsed.skipped[0].reason).toContain('Invalid rating')
    expect(parsed.skipped[1].reason).toContain('Missing film title')
  })

  it('rejects wrong file types, corrupted zips, and zips without Letterboxd CSVs', async () => {
    const encoder = new TextEncoder()
    await expect(parseLetterboxdZip(encoder.encode('Date,Name,Year,Letterboxd URI\n2025-01-01,Test,2020,https://boxd.it/a\n')))
      .rejects.toThrow('.zip archive')
    await expect(parseLetterboxdZip(gzipSync(Buffer.from('<myanimelist></myanimelist>'))))
      .rejects.toThrow('.zip archive')
    await expect(parseLetterboxdZip(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01])))
      .rejects.toThrow('not a valid .zip archive')
    await expect(parseLetterboxdZip(buildZip({ 'notes.txt': 'hello' })))
      .rejects.toThrow('No Letterboxd CSV files')
  })
})

describe('MyAnimeList .xml.gz / .xml parser', () => {
  it('parses both .xml.gz and .xml fixtures identically into valid Epilog entries', async () => {
    const gzBytes = sampleMyAnimeListGz()
    const xmlBytes = new TextEncoder().encode(sampleMyAnimeListXml)
    const now = Date.UTC(2026, 11, 7)
    const fromGz = await parseMyAnimeListFile(gzBytes, now)
    const fromXml = await parseMyAnimeListFile(xmlBytes, now)

    expect(fromGz).toEqual(fromXml)
    expect(fromGz.source).toBe('mal')
    expect(fromGz.entries).toHaveLength(5)
    expect(fromGz.skipped).toEqual([])

    const eightySix = fromGz.entries.find((e) => e.media.id === 'mal-41457')
    expect(eightySix).toMatchObject({
      media: { id: 'mal-41457', format: 'SERIES', anime: true, label: '86' },
      status: 'Planned',
      watchlisted: true,
      rating: undefined,
    })

    const akame = fromGz.entries.find((e) => e.media.id === 'mal-22199')
    expect(akame).toMatchObject({
      media: { id: 'mal-22199', format: 'SERIES', anime: true, label: 'Akame ga Kill!' },
      status: 'Completed',
      rating: 4, // MAL score 8 -> 4 stars
      completions: [{ id: 'mal-22199-finish-2022-07-13', date: '2022-07-13' }],
    })

    const movieEntry = fromGz.entries.find((e) => e.media.id === 'mal-32281')
    expect(movieEntry).toMatchObject({
      media: { id: 'mal-32281', format: 'MOVIE', anime: true, label: 'Kimi no Na wa.' },
      status: 'Completed',
      rating: 5,
    })

    const frieren = fromGz.entries.find((e) => e.media.id === 'mal-52991')
    expect(frieren?.status).toBe('In progress')
    expect(frieren?.episodes).toHaveLength(12)

    // Every normalized entry must pass Epilog's strict backup schema validation
    const validated = parseBackup(JSON.stringify({ format: backupFormat, version: backupVersion, entries: fromGz.entries }))
    expect(validated.entries).toHaveLength(5)
  })

  it('maps statuses, 1-10 scores, episode progress, CDATA/entities, and skips malformed entries safely', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <myanimelist>
      <anime>
        <series_animedb_id>1</series_animedb_id>
        <series_title><![CDATA[Cowboy Bebop]]></series_title>
        <series_type>TV</series_type>
        <my_watched_episodes>5</my_watched_episodes>
        <my_start_date>2024-03-01</my_start_date>
        <my_finish_date>0000-00-00</my_finish_date>
        <my_score>9</my_score>
        <my_status>Watching</my_status>
      </anime>
      <anime>
        <series_animedb_id>2</series_animedb_id>
        <series_title>Spirited Away &amp; Friends</series_title>
        <series_type>Movie</series_type>
        <my_watched_episodes>1</my_watched_episodes>
        <my_finish_date>2023-08-15</my_finish_date>
        <my_score>10</my_score>
        <my_status>Completed</my_status>
      </anime>
      <anime>
        <series_animedb_id>3</series_animedb_id>
        <series_title>On Hold Show</series_title>
        <series_type>OVA</series_type>
        <my_watched_episodes>2</my_watched_episodes>
        <my_score>3</my_score>
        <my_status>On-Hold</my_status>
      </anime>
      <anime>
        <series_animedb_id>bad-id</series_animedb_id>
        <series_title>Broken Entry</series_title>
        <series_type>TV</series_type>
        <my_status>Completed</my_status>
      </anime>
    </myanimelist>`

    const parsed = await parseMyAnimeListFile(gzipSync(Buffer.from(xml)), Date.UTC(2026, 0, 1))
    expect(parsed.entries).toHaveLength(3)
    expect(parsed.skipped).toHaveLength(1)
    expect(parsed.skipped[0].reason).toContain('invalid MyAnimeList anime ID')

    expect(parsed.entries[0]).toMatchObject({
      media: { id: 'mal-1', format: 'SERIES', anime: true, label: 'Cowboy Bebop' },
      status: 'In progress',
      rating: 5,
    })
    expect(parsed.entries[0].episodes.map((e) => e.number)).toEqual([1, 2, 3, 4, 5])

    expect(parsed.entries[1]).toMatchObject({
      media: { id: 'mal-2', format: 'MOVIE', anime: true, label: 'Spirited Away & Friends' },
      status: 'Completed',
      rating: 5,
      completions: [{ id: 'mal-2-finish-2023-08-15', date: '2023-08-15' }],
      episodes: [],
    })

    expect(parsed.entries[2]).toMatchObject({
      media: { id: 'mal-3', format: 'SERIES', anime: true, label: 'On Hold Show' },
      status: 'In progress',
      rating: 2,
    })
    expect(parsed.entries[2].episodes.map((e) => e.number)).toEqual([1, 2])
  })

  it('rejects zips, manga exports, invalid XML, and corrupted gzip archives', async () => {
    const encoder = new TextEncoder()
    await expect(parseMyAnimeListFile(buildZip({ 'watched.csv': 'Date,Name\n' })))
      .rejects.toThrow('.xml.gz archive or .xml')
    await expect(parseMyAnimeListFile(encoder.encode('<myanimelist><manga><manga_mangadb_id>1</manga_mangadb_id></manga></myanimelist>')))
      .rejects.toThrow('manga export')
    await expect(parseMyAnimeListFile(encoder.encode('{"not": "xml"}')))
      .rejects.toThrow('not a valid MyAnimeList')
    await expect(parseMyAnimeListFile(new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0xff, 0xff])))
      .rejects.toThrow('corrupted or incomplete')
  })
})
