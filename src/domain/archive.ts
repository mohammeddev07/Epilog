const decoder = new TextDecoder('utf-8', { fatal: false })

export const importArchiveSizeLimit = 25 * 1024 * 1024 // 25 MB compressed input
export const importExpandedSizeLimit = 50 * 1024 * 1024 // 50 MB decompressed output
const maxZipEntries = 500

const zipEocdSignature = 0x06054b50
const zipCentralSignature = 0x02014b50
const zipLocalSignature = 0x04034b50

export function isZipBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 &&
    bytes[0] === 0x50 && bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
}

export function isGzipBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
}

async function decompressStream(bytes: Uint8Array, format: 'gzip' | 'deflate-raw', maxBytes: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot decompress archive files.')
  }
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream(format))
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw new Error('The decompressed file exceeds the 50 MB safety limit.')
      }
      chunks.push(value)
    }
  } catch (cause) {
    if (cause instanceof Error && cause.message.includes('safety limit')) throw cause
    throw new Error(format === 'gzip'
      ? 'This .gz archive is corrupted or incomplete and could not be decompressed.'
      : 'This .zip archive contains corrupted compressed data.', { cause })
  } finally {
    reader.releaseLock()
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

export async function gunzipToText(bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > importArchiveSizeLimit) {
    throw new Error('This file exceeds the 25 MB import limit.')
  }
  if (!isGzipBytes(bytes)) {
    throw new Error('This file is not a valid .gz archive.')
  }
  const inflated = await decompressStream(bytes, 'gzip', importExpandedSizeLimit)
  return decoder.decode(inflated)
}

function findEocdOffset(view: DataView): number {
  const minOffset = Math.max(0, view.byteLength - 65_557)
  for (let offset = view.byteLength - 22; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === zipEocdSignature) {
      const commentLength = view.getUint16(offset + 20, true)
      if (offset + 22 + commentLength === view.byteLength) return offset
    }
  }
  return -1
}

function normalizeZipPath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '')
}

/**
 * Extracts text files from a standard ZIP archive (STORE and DEFLATE).
 * Strips a shared single top-level directory if every file lives inside it (e.g. `letterboxd-user/...`).
 */
export async function extractZipTextFiles(bytes: Uint8Array, shouldRead: (path: string) => boolean): Promise<Map<string, string>> {
  if (bytes.byteLength > importArchiveSizeLimit) {
    throw new Error('This .zip archive exceeds the 25 MB import limit.')
  }
  if (bytes.byteLength < 22 || !isZipBytes(bytes)) {
    throw new Error('This file is not a valid .zip archive.')
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocdOffset = findEocdOffset(view)
  if (eocdOffset < 0) {
    throw new Error('This .zip archive is corrupted or truncated.')
  }

  const entryCount = view.getUint16(eocdOffset + 10, true)
  const centralSize = view.getUint32(eocdOffset + 12, true)
  const centralOffset = view.getUint32(eocdOffset + 16, true)

  if (entryCount > maxZipEntries) {
    throw new Error('This .zip archive contains too many files to import safely.')
  }
  if (centralOffset + centralSize > bytes.byteLength) {
    throw new Error('This .zip archive is corrupted or truncated.')
  }

  interface ZipEntryHeader {
    path: string
    method: number
    compressedSize: number
    uncompressedSize: number
    localHeaderOffset: number
  }

  const rawEntries: ZipEntryHeader[] = []
  let cursor = centralOffset
  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== zipCentralSignature) {
      throw new Error('This .zip archive has an invalid directory entry.')
    }
    const method = view.getUint16(cursor + 10, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const uncompressedSize = view.getUint32(cursor + 24, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const localHeaderOffset = view.getUint32(cursor + 42, true)
    const nameStart = cursor + 46
    const nameEnd = nameStart + nameLength
    if (nameEnd + extraLength + commentLength > bytes.byteLength) {
      throw new Error('This .zip archive is corrupted or truncated.')
    }
    const path = normalizeZipPath(decoder.decode(bytes.subarray(nameStart, nameEnd)))
    cursor = nameEnd + extraLength + commentLength
    if (!path || path.endsWith('/') || path.startsWith('__MACOSX/') || path.split('/').some((part) => part === '..' || part === '.DS_Store')) {
      continue
    }
    rawEntries.push({ path, method, compressedSize, uncompressedSize, localHeaderOffset })
  }

  // If all files share a single top-level folder (e.g. letterboxd-user-2026-12-07/watched.csv), strip that prefix.
  const firstSegments = new Set(rawEntries.map((entry) => {
    const slash = entry.path.indexOf('/')
    return slash > 0 ? entry.path.slice(0, slash) : ''
  }))
  const sharedRoot = rawEntries.length > 0 && firstSegments.size === 1 ? [...firstSegments][0] : ''
  const stripPrefix = sharedRoot && !['likes', 'lists', 'deleted', 'orphaned'].includes(sharedRoot.toLowerCase())
    ? `${sharedRoot}/`
    : ''

  const files = new Map<string, string>()
  let totalUncompressed = 0

  for (const entry of rawEntries) {
    const normalizedPath = stripPrefix && entry.path.startsWith(stripPrefix)
      ? entry.path.slice(stripPrefix.length)
      : entry.path
    if (!shouldRead(normalizedPath)) continue

    if (entry.localHeaderOffset + 30 > bytes.byteLength || view.getUint32(entry.localHeaderOffset, true) !== zipLocalSignature) {
      throw new Error('This .zip archive has a corrupted file header.')
    }
    const localNameLength = view.getUint16(entry.localHeaderOffset + 26, true)
    const localExtraLength = view.getUint16(entry.localHeaderOffset + 28, true)
    const dataStart = entry.localHeaderOffset + 30 + localNameLength + localExtraLength
    const dataEnd = dataStart + entry.compressedSize
    if (dataEnd > bytes.byteLength) {
      throw new Error('This .zip archive is corrupted or truncated.')
    }
    if (totalUncompressed + entry.uncompressedSize > importExpandedSizeLimit) {
      throw new Error('The decompressed archive exceeds the 50 MB safety limit.')
    }

    const slice = bytes.subarray(dataStart, dataEnd)
    let contentBytes: Uint8Array
    if (entry.method === 0) {
      contentBytes = slice
    } else if (entry.method === 8) {
      contentBytes = await decompressStream(slice, 'deflate-raw', importExpandedSizeLimit - totalUncompressed)
    } else {
      throw new Error(`This .zip archive uses an unsupported compression method (${entry.method}).`)
    }
    totalUncompressed += contentBytes.byteLength
    if (totalUncompressed > importExpandedSizeLimit) {
      throw new Error('The decompressed archive exceeds the 50 MB safety limit.')
    }
    files.set(normalizedPath.toLowerCase(), decoder.decode(contentBytes))
  }

  return files
}
