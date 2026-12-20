import './CatLoader.css'

/** A dancing kitten with a little bag. Appears after a short delay, so quick loads don't flash. */
export default function CatLoader({ size = 150, label = 'Loading', showLabel = false, className = '' }: {
  /** Height in pixels. */
  size?: number
  label?: string
  showLabel?: boolean
  className?: string
}) {
  return (
    <div role="status" aria-label={label} className={`cat-loader flex flex-col items-center ${className}`}>
      <div aria-hidden="true" className="cat-dance" style={{ height: size }} />
      {showLabel && <span className="mt-1 text-sm text-neutral-600">{label}…</span>}
    </div>
  )
}
