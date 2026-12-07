import { deflateRawSync, gzipSync } from 'node:zlib'

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let i = 0; i < 8; i++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Builds a valid ZIP archive (DEFLATE by default, or STORE when compress=false). */
export function buildZip(entries: Record<string, string>, compress = true): Uint8Array {
  const encoder = new TextEncoder()
  const localChunks: Uint8Array[] = []
  const centralChunks: Uint8Array[] = []
  let offset = 0

  for (const [name, content] of Object.entries(entries)) {
    const nameBytes = encoder.encode(name)
    const raw = encoder.encode(content)
    const method = compress ? 8 : 0
    const body = compress ? new Uint8Array(deflateRawSync(raw)) : raw
    const checksum = crc32(raw)

    const local = new Uint8Array(30 + nameBytes.length + body.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true)
    lv.setUint16(8, method, true)
    lv.setUint32(14, checksum, true)
    lv.setUint32(18, body.length, true)
    lv.setUint32(22, raw.length, true)
    lv.setUint16(26, nameBytes.length, true)
    local.set(nameBytes, 30)
    local.set(body, 30 + nameBytes.length)
    localChunks.push(local)

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, method, true)
    cv.setUint32(16, checksum, true)
    cv.setUint32(20, body.length, true)
    cv.setUint32(24, raw.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)
    centralChunks.push(central)

    offset += local.length
  }

  const centralSize = centralChunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, centralChunks.length, true)
  ev.setUint16(10, centralChunks.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)

  const total = offset + centralSize + eocd.length
  const out = new Uint8Array(total)
  let pos = 0
  for (const chunk of [...localChunks, ...centralChunks, eocd]) {
    out.set(chunk, pos)
    pos += chunk.length
  }
  return out
}

/** Representative Letterboxd export .zip archive matching Letterboxd's real directory & CSV schema. */
export function sampleLetterboxdZip(): Uint8Array {
  return buildZip({
    'profile.csv': 'Date Joined,Username,Given Name,Family Name,Email Address,Location,Website,Bio,Pronoun,Favorite Films\r\n2025-11-22,SampleUser,,,,,,,They / their,\r\n',
    'watched.csv': [
      'Date,Name,Year,Letterboxd URI',
      '2025-11-22,Interstellar,2014,https://boxd.it/4VZ8',
      '2025-11-22,Parasite,2019,https://boxd.it/hTha',
      '2025-11-22,"The Good, the Bad and the Ugly",1966,https://boxd.it/2ape',
      '2025-11-22,The Green Mile,1999,https://boxd.it/2agG',
    ].join('\r\n') + '\r\n',
    'ratings.csv': [
      'Date,Name,Year,Letterboxd URI,Rating',
      '2025-11-22,Interstellar,2014,https://boxd.it/4VZ8,4.5',
      '2025-11-22,Parasite,2019,https://boxd.it/hTha,5',
    ].join('\r\n') + '\r\n',
    'diary.csv': [
      'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date',
      '2025-11-22,Interstellar,2014,https://boxd.it/diary1,4.5,,,2025-11-20',
    ].join('\r\n') + '\r\n',
    'reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\r\n',
    'watchlist.csv': [
      'Date,Name,Year,Letterboxd URI',
      '2025-11-22,The Substance,2024,https://boxd.it/zanS',
      '2025-11-22,Spirited Away,2001,https://boxd.it/2b4m',
    ].join('\r\n') + '\r\n',
    'likes/films.csv': [
      'Date,Name,Year,Letterboxd URI',
      '2025-11-22,The Green Mile,1999,https://boxd.it/2agG',
    ].join('\r\n') + '\r\n',
    'deleted/diary.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\r\n2025-11-01,Deleted Entry,2020,https://boxd.it/del,3,,,2025-11-01\r\n',
    'orphaned/reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\r\n',
  })
}

/** Representative MyAnimeList XML export matching MAL's official XML Export v1.1.0 schema. */
export const sampleMyAnimeListXml = `<?xml version="1.0" encoding="UTF-8" ?>
<!--
  Created by XML Export feature at MyAnimeList.net
  Version 1.1.0
-->
<myanimelist>
  <myinfo>
    <user_id>123456</user_id>
    <user_name>SampleUser</user_name>
    <user_export_type>1</user_export_type>
    <user_total_anime>5</user_total_anime>
    <user_total_watching>1</user_total_watching>
    <user_total_completed>2</user_total_completed>
    <user_total_onhold>0</user_total_onhold>
    <user_total_dropped>1</user_total_dropped>
    <user_total_plantowatch>1</user_total_plantowatch>
  </myinfo>

  <anime>
    <series_animedb_id>41457</series_animedb_id>
    <series_title><![CDATA[86]]></series_title>
    <series_type>TV</series_type>
    <series_episodes>11</series_episodes>
    <my_watched_episodes>0</my_watched_episodes>
    <my_start_date>0000-00-00</my_start_date>
    <my_finish_date>0000-00-00</my_finish_date>
    <my_score>0</my_score>
    <my_status>Plan to Watch</my_status>
  </anime>

  <anime>
    <series_animedb_id>22199</series_animedb_id>
    <series_title><![CDATA[Akame ga Kill!]]></series_title>
    <series_type>TV</series_type>
    <series_episodes>24</series_episodes>
    <my_watched_episodes>24</my_watched_episodes>
    <my_start_date>0000-00-00</my_start_date>
    <my_finish_date>2022-07-13</my_finish_date>
    <my_score>8</my_score>
    <my_status>Completed</my_status>
  </anime>

  <anime>
    <series_animedb_id>32281</series_animedb_id>
    <series_title><![CDATA[Kimi no Na wa.]]></series_title>
    <series_type>Movie</series_type>
    <series_episodes>1</series_episodes>
    <my_watched_episodes>1</my_watched_episodes>
    <my_start_date>2021-07-06</my_start_date>
    <my_finish_date>2021-07-06</my_finish_date>
    <my_score>10</my_score>
    <my_status>Completed</my_status>
  </anime>

  <anime>
    <series_animedb_id>52991</series_animedb_id>
    <series_title><![CDATA[Sousou no Frieren]]></series_title>
    <series_type>TV</series_type>
    <series_episodes>28</series_episodes>
    <my_watched_episodes>12</my_watched_episodes>
    <my_start_date>2024-01-10</my_start_date>
    <my_finish_date>0000-00-00</my_finish_date>
    <my_score>9</my_score>
    <my_status>Watching</my_status>
  </anime>

  <anime>
    <series_animedb_id>9989</series_animedb_id>
    <series_title><![CDATA[Ano Hi Mita Hana no Namae wo Bokutachi wa Mada Shiranai.]]></series_title>
    <series_type>TV</series_type>
    <series_episodes>11</series_episodes>
    <my_watched_episodes>3</my_watched_episodes>
    <my_start_date>0000-00-00</my_start_date>
    <my_finish_date>0000-00-00</my_finish_date>
    <my_score>5</my_score>
    <my_status>Dropped</my_status>
  </anime>
</myanimelist>
`

export function sampleMyAnimeListGz(): Uint8Array {
  return new Uint8Array(gzipSync(Buffer.from(sampleMyAnimeListXml, 'utf-8')))
}
