import { useEffect, useState } from 'react'
import { useMotionEnabled } from './motion'

const glyphs = 'abcdefghkmnopqrstuvxyz'
const frame = 32
const framesPerLetter = 2

/** A headline whose letters scramble, then settle left to right. The real text is always there and holds the layout. */
export function DecodeText({ text }: { text: string }) {
  const animate = useMotionEnabled()
  const [step, setStep] = useState(0)
  const total = text.length * framesPerLetter + 6
  const running = animate && step < total

  useEffect(() => {
    if (!running) return
    const timer = window.setTimeout(() => setStep((value) => value + 1), frame)
    return () => window.clearTimeout(timer)
  }, [running, step])

  if (!running) return text
  const settled = Math.max(0, Math.floor((step - 6) / framesPerLetter) + 1)
  const scrambled = [...text].map((letter, index) => index < settled || /\s/.test(letter) ? letter : glyphs[(index * 7 + step * 5) % glyphs.length]).join('')
  return <span className="decode"><span className="decode-text">{text}</span><span className="decode-noise" aria-hidden="true" data-text={scrambled} /></span>
}
