import type { YearCard } from '../domain/year'
import { downloadFile } from './download'

const width = 1080
const height = 1350
const margin = 88
const inner = width - margin * 2
const family = "'Schibsted Grotesk Variable', system-ui, sans-serif"

/** A theme color as the page shows it now, since a canvas can't read CSS variables. */
function themeColors<const T extends readonly string[]>(names: T) {
  const probe = document.createElement('span')
  document.body.append(probe)
  const colors = names.map((name) => {
    probe.style.color = `var(${name})`
    return getComputedStyle(probe).color
  })
  probe.remove()
  return colors as { [K in keyof T]: string }
}

/** Draws the card on this device, in the current appearance. */
export async function drawYearCard(card: YearCard): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser can’t draw images.')
  const draw = context
  await document.fonts.load(`700 40px ${family}`).catch(() => undefined) // falls back to the system font
  const [background, text, panel, panelText, muted] = themeColors(['--accent-container', '--on-accent-container', '--surface', '--text', '--muted'])

  /** One line, shrunk to `minimum` and then cut short to fit. */
  function line(value: string, x: number, y: number, { size, weight = 600, color = text, max = inner, minimum = size }: {
    size: number; weight?: number; color?: string; max?: number; minimum?: number
  }) {
    const font = (pixels: number) => { draw.font = `${weight} ${pixels}px ${family}` }
    font(size)
    while (size > minimum && draw.measureText(value).width > max) font(--size)
    let shown = value
    if (draw.measureText(shown).width > max) {
      const characters = [...value]
      while (characters.length && draw.measureText(shown = `${characters.join('').trimEnd()}…`).width > max) characters.pop()
    }
    draw.fillStyle = color
    draw.fillText(shown, x, y)
  }

  draw.fillStyle = background
  draw.fillRect(0, 0, width, height)
  line('Epilog', margin, 128, { size: 40, weight: 720 })
  line(`${card.year} in review`, margin, 236, { size: 84, weight: 760 })
  line(card.finished, margin - 6, 462, { size: 232, weight: 800, minimum: 120 })
  line(card.finishedLabel, margin, 526, { size: 44, weight: 680 })
  line(card.categories, margin, 580, { size: 32, weight: 500, minimum: 24 })

  const gap = 20
  const cell = (inner - gap) / 2
  card.figures.forEach(([value, label], index) => {
    const x = margin + (index % 2) * (cell + gap)
    const y = 632 + Math.floor(index / 2) * (132 + gap)
    draw.fillStyle = panel
    draw.beginPath()
    draw.roundRect(x, y, cell, 132, 28)
    draw.fill()
    line(value, x + 28, y + 62, { size: 42, weight: 720, color: panelText, max: cell - 56, minimum: 28 })
    line(label, x + 28, y + 102, { size: 26, weight: 500, color: muted, max: cell - 56 })
  })

  if (card.picks.length) {
    const top = 632 + Math.ceil(card.figures.length / 2) * (132 + gap) + 48
    line('Top picks', margin, top, { size: 32, weight: 720 })
    card.picks.forEach((title, index) => line(title, margin, top + 56 + index * 52, { size: 36, weight: 600 }))
  }

  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The image could not be made.')), 'image/png'))
}

/** Opens the share sheet where it takes files, and downloads otherwise. Resolves to what happened. */
export async function saveYearCard(card: YearCard): Promise<'shared' | 'cancelled' | 'downloaded'> {
  const file = new File([await drawYearCard(card)], `epilog-${card.year}-in-review.png`, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return 'cancelled'
    }
  }
  downloadFile(file, file.name)
  return 'downloaded'
}
