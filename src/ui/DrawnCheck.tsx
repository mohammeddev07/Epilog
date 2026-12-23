/** The circle closes, then the tick draws itself. */
export function DrawnCheck({ size }: { size: number }) {
  return (
    <svg className="drawn-check" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" pathLength="1" />
      <path d="M7.5 12.5l3 3 6-6.5" pathLength="1" />
    </svg>
  )
}
