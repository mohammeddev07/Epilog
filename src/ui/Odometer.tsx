import type { CSSProperties } from 'react'

/** Rolls each digit into place. The digits are drawn by CSS, so the number itself stays plain text for everyone else. */
export function Odometer({ value }: { value: string | number }) {
  const text = String(value)
  return (
    <span className="odometer">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="odometer-face">
        {/* Keyed from the right, so 99 to 100 rolls the ones and tens instead of shifting them. */}
        {[...text].map((character, index) => /\d/.test(character)
          ? <span key={text.length - index} className="odometer-digit" style={{ '--digit': Number(character), '--place': text.length - index } as CSSProperties} />
          : <span key={text.length - index} className="odometer-mark" data-mark={character} />)}
      </span>
    </span>
  )
}
