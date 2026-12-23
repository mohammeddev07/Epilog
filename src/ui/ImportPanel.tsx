import { UploadSimpleIcon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useRef, useState } from 'react'
import { library } from '../data/library'
import { importArchiveSizeLimit, importExpandedSizeLimit } from '../domain/archive'
import type { ImportPreview, ImportSource, ImportSummary } from '../domain/import'
import { duration, rise, useMotionEnabled } from './motion'
import { ProgressButton } from './ProgressButton'
import { iconSize } from './tokens'

const sourceMeta: Record<ImportSource, {
  name: string
  formatBadge: string
  formatDescription: string
  exportHint: string
  buttonLabel: string
  inputLabel: string
  accept: string
}> = {
  letterboxd: {
    name: 'Letterboxd',
    formatBadge: '.zip archive',
    formatDescription: 'Upload the .zip archive exported from Letterboxd containing CSV files (watched, ratings, diary, reviews, watchlist, and liked films).',
    exportHint: 'In Letterboxd: Settings → Data → Export Your Data.',
    buttonLabel: 'Choose Letterboxd .zip',
    inputLabel: 'Letterboxd export .zip file',
    accept: '.zip,application/zip,application/x-zip-compressed',
  },
  mal: {
    name: 'MyAnimeList',
    formatBadge: '.xml.gz or .xml',
    formatDescription: 'Upload the .xml.gz archive (decompressed automatically) or an uncompressed .xml anime list export. Scores (1–10) map to 1–5 stars.',
    exportHint: 'In MyAnimeList: Profile menu → Export → Anime List.',
    buttonLabel: 'Choose MyAnimeList file',
    inputLabel: 'MyAnimeList export .xml.gz or .xml file',
    accept: '.xml,.gz,.xml.gz,application/xml,text/xml,application/gzip,application/x-gzip',
  },
}

function formatSummaryLine(summary: ImportSummary): string {
  const name = sourceMeta[summary.source].name
  const details: string[] = []
  if (summary.unchanged > 0) details.push(`${summary.unchanged} already up to date`)
  if (summary.malformed > 0) details.push(`${summary.malformed} malformed`)
  const suffix = details.length ? ` (${details.join(', ')})` : ''
  return `${name} import complete: ${summary.imported} imported · ${summary.updated} updated · ${summary.skipped} skipped${suffix}.`
}

export function ImportPanel({ onImport }: { onImport: (summary: ImportSummary) => void }) {
  const [preview, setPreview] = useState<{ fileName: string; data: ImportPreview }>()
  const [summary, setSummary] = useState<ImportSummary>()
  const [preferIncoming, setPreferIncoming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [share, setShare] = useState<number>()
  const [error, setError] = useState('')
  const letterboxdPicker = useRef<HTMLInputElement>(null)
  const malPicker = useRef<HTMLInputElement>(null)
  const letterboxdButton = useRef<HTMLButtonElement>(null)
  const malButton = useRef<HTMLButtonElement>(null)
  const animate = useMotionEnabled()

  async function run(operation: () => Promise<void>, fallback: string) {
    setError('')
    setBusy(true)
    try {
      await operation()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : fallback)
    } finally {
      setBusy(false)
    }
  }

  function review(source: ImportSource, file: File | undefined) {
    if (!file) return
    setPreview(undefined)
    setSummary(undefined)
    setPreferIncoming(false)
    void run(async () => {
      const lowerName = file.name.toLowerCase()
      const maxSize = source === 'mal' && lowerName.endsWith('.xml') ? importExpandedSizeLimit : importArchiveSizeLimit
      if (file.size === 0) {
        throw new Error(`The selected ${sourceMeta[source].name} file is empty.`)
      }
      if (file.size > maxSize) {
        const mb = Math.round(maxSize / (1024 * 1024))
        throw new Error(`This file exceeds the ${mb} MB import limit.`)
      }
      const buffer = await file.arrayBuffer()
      const parsed = source === 'letterboxd'
        ? await (await import('../domain/import-letterboxd')).parseLetterboxdZip(buffer)
        : await (await import('../domain/import-mal')).parseMyAnimeListFile(buffer)

      if (parsed.entries.length === 0 && parsed.skipped.length === 0) {
        throw new Error(`No titles were found in this ${sourceMeta[source].name} export.`)
      }
      const nextPreview = await library.previewImport(parsed)
      setPreview({ fileName: file.name, data: nextPreview })
    }, `The ${sourceMeta[source].name} export could not be read. Check the file format and try again.`)
  }

  function confirmImport() {
    if (!preview) return
    const source = preview.data.parsed.source
    void run(async () => {
      let result: ImportSummary
      try {
        setShare(0)
        let painted = 0
        result = await library.applyImport(preview.data, preferIncoming, (value) => {
          // A render per title would slow a long import down.
          if (value - painted >= 0.02) { painted = value; setShare(value) }
        })
        if (animate) {
          setShare(1)
          await new Promise((resolve) => window.setTimeout(resolve, duration.slow * 2500)) // long enough to see the check drawn
        }
      } finally {
        setShare(undefined)
      }
      setPreview(undefined)
      setSummary(result)
      onImport(result)
      const targetButton = source === 'letterboxd' ? letterboxdButton.current : malButton.current
      requestAnimationFrame(() => targetButton?.focus())
    }, `The ${sourceMeta[source].name} import could not be applied. Try again.`)
  }

  function cancelReview() {
    const source = preview?.data.parsed.source
    setPreview(undefined)
    setError('')
    const targetButton = source === 'mal' ? malButton.current : letterboxdButton.current
    requestAnimationFrame(() => targetButton?.focus())
  }

  const sources: { key: ImportSource; picker: React.RefObject<HTMLInputElement | null>; button: React.RefObject<HTMLButtonElement | null> }[] = [
    { key: 'letterboxd', picker: letterboxdPicker, button: letterboxdButton },
    { key: 'mal', picker: malPicker, button: malButton },
  ]

  return (
    <section aria-labelledby="import-heading" className="settings-group import-panel" aria-busy={busy}>
      <h2 id="import-heading">Import from other apps</h2>
      <p className="muted">Bring in your watched history, ratings, and watchlists. Each platform uses a different export format — pick the matching option below.</p>

      <div className="import-sources">
        {sources.map(({ key, picker, button }) => {
          const meta = sourceMeta[key]
          return (
            <div key={key} className="import-source">
              <div className="import-source-header">
                <h3>{meta.name}</h3>
                <span className="import-format-badge">{meta.formatBadge}</span>
              </div>
              <p className="muted">{meta.formatDescription}</p>
              <p className="import-hint">{meta.exportHint}</p>
              <div className="action-row">
                <input
                  className="sr-only"
                  ref={picker}
                  type="file"
                  accept={meta.accept}
                  aria-label={meta.inputLabel}
                  tabIndex={-1}
                  onChange={(event) => {
                    review(key, event.currentTarget.files?.[0])
                    event.currentTarget.value = ''
                  }}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy}
                  ref={button}
                  onClick={() => picker.current?.click()}
                >
                  <UploadSimpleIcon size={iconSize.md} aria-hidden="true" /> {meta.buttonLabel}
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {error ? (
        <p className="form-error" role="alert">{error}</p>
      ) : null}

      {summary ? (
        <p className="import-summary" role="status">{formatSummaryLine(summary)}</p>
      ) : null}

      {preview ? (
        <motion.div className="backup-preview import-preview" variants={rise} initial={animate ? 'hidden' : false} animate="visible">
          <h3>Review {sourceMeta[preview.data.parsed.source].name} import</h3>
          <p>{preview.fileName}</p>
          <p role="status">
            {preview.data.newCount} new · {preview.data.updatedCount} to update · {preview.data.unchangedCount} already up to date
            {preview.data.skippedCount > 0 ? ` · ${preview.data.skippedCount} skipped` : ''}
          </p>
          {preview.data.parsed.filesRead?.length ? (
            <p>Files read: {preview.data.parsed.filesRead.join(', ')}</p>
          ) : null}
          {preview.data.skippedCount > 0 ? (
            <details className="import-skipped">
              <summary>View {preview.data.skippedCount} skipped {preview.data.skippedCount === 1 ? 'entry' : 'entries'}</summary>
              <ul className="backup-conflicts" aria-label="Skipped entries">
                {preview.data.parsed.skipped.slice(0, 20).map((item, index) => (
                  <li key={`${item.location ?? 'row'}-${index}`}>
                    <strong>{item.title ?? item.location ?? 'Skipped row'}</strong>
                    <span>{item.reason}{item.title && item.location ? ` (${item.location})` : ''}</span>
                  </li>
                ))}
              </ul>
              {preview.data.skippedCount > 20 ? <p className="muted">Showing the first 20 skipped entries.</p> : null}
            </details>
          ) : null}
          {preview.data.conflicts.length ? (
            <>
              <ul className="backup-conflicts" aria-label="Conflicting fields">
                {preview.data.conflicts.slice(0, 30).map(({ media, field, current, incoming }, index) => (
                  <li key={`${media.id}-${index}`}>
                    <strong>{media.label ?? media.id} · {field}</strong>
                    <span>Current: {current} · Imported: {incoming}</span>
                  </li>
                ))}
              </ul>
              {preview.data.conflicts.length > 30 ? <p className="muted">Showing the first 30 conflicting fields.</p> : null}
              <fieldset className="status-options" disabled={busy}>
                <legend>For conflicting fields</legend>
                <div>
                  <label><input type="radio" name="import-conflicts" checked={!preferIncoming} onChange={() => setPreferIncoming(false)} /> Keep current values</label>
                  <label><input type="radio" name="import-conflicts" checked={preferIncoming} onChange={() => setPreferIncoming(true)} /> Use imported values</label>
                </div>
              </fieldset>
            </>
          ) : null}
          <div className="action-row">
            <ProgressButton share={share} disabled={busy} label="Importing titles" doneLabel="Imported" onClick={confirmImport}>Confirm import</ProgressButton>
            <button type="button" className="button button-secondary" disabled={busy} onClick={cancelReview}>Cancel review</button>
          </div>
        </motion.div>
      ) : null}
    </section>
  )
}
