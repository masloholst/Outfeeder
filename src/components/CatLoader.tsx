import './CatLoader.css'

const OUTLINE = '#3f3a37'
const FUR = '#fffaf3'
const PATCH = '#f3c89b'
const PINK = '#f7b7b7'

function Arm({ side }: { side: 'left' | 'right' }) {
  const arm = 'M41 98 C22 92 13 70 21 42'
  return (
    <g transform={side === 'right' ? 'translate(120 0) scale(-1 1)' : undefined}>
      <g className="cat-arm">
        <path d={arm} stroke={OUTLINE} strokeWidth="17" />
        <path d={arm} stroke={side === 'left' ? PATCH : FUR} strokeWidth="12.5" />
        <path d="M18 40v-3.5M23.5 40.5v-3.5" stroke={OUTLINE} strokeWidth="1.6" />
      </g>
    </g>
  )
}

function Ear({ side }: { side: 'left' | 'right' }) {
  return (
    <g transform={side === 'right' ? 'translate(120 0) scale(-1 1)' : undefined}>
      <g className="cat-ear">
        <path d="M31 54 C27 40 27 28 31 20 C40 23 49 30 56 40Z" fill={side === 'left' ? PATCH : FUR} stroke={OUTLINE} strokeWidth="2.4" />
        <path d="M35 42 C33 36 33 31 34.5 27 C39 29 43 33 46 37Z" fill={PINK} />
      </g>
    </g>
  )
}

/** A cat tapping its ears with its paws. Appears after a short delay, so quick loads don't flash. */
export default function CatLoader({ size = 120, label = 'Loading', showLabel = false, className = '' }: {
  size?: number
  label?: string
  showLabel?: boolean
  className?: string
}) {
  return (
    <div role="status" aria-label={label} className={`cat-loader flex flex-col items-center ${className}`}>
      <svg width={size} height={size} viewBox="0 0 120 126" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path className="cat-tail" d="M80 115 C104 118 111 103 103 93" stroke={OUTLINE} strokeWidth="10" />
        <path className="cat-tail" d="M80 115 C104 118 111 103 103 93" stroke={PATCH} strokeWidth="5.5" />
        <path d="M60 78 C40 78 33 100 35 114 C36 121 43 122 60 122 C77 122 84 121 85 114 C87 100 80 78 60 78Z" fill={FUR} stroke={OUTLINE} strokeWidth="2.4" />
        <path d="M49 121.5v-6M71 121.5v-6" stroke={OUTLINE} strokeWidth="2" />
        <g className="cat-head">
          <Ear side="left" />
          <Ear side="right" />
          <path d="M60 33 C38 33 26 46 26 62 C26 79 40 88 60 88 C80 88 94 79 94 62 C94 46 82 33 60 33Z" fill={FUR} stroke={OUTLINE} strokeWidth="2.4" />
          <path d="M54 34.5 C38 36 28 46 27.3 60 C40 61 52 52 54 34.5Z" fill={PATCH} />
          <path d="M40 63 q5 -6 10 0 M70 63 q5 -6 10 0" stroke={OUTLINE} strokeWidth="2.8" />
          <ellipse cx="39" cy="71" rx="5" ry="3" fill={PINK} opacity=".7" />
          <ellipse cx="81" cy="71" rx="5" ry="3" fill={PINK} opacity=".7" />
          <path d="M57.5 67.5h5L60 70.5Z" fill={PINK} stroke={OUTLINE} strokeWidth="1.5" />
          <path d="M60 71 q-1 5 -6 4 M60 71 q1 5 6 4" stroke={OUTLINE} strokeWidth="2" />
        </g>
        <Arm side="left" />
        <Arm side="right" />
      </svg>
      {showLabel && <span className="mt-2 text-sm text-neutral-600">{label}…</span>}
    </div>
  )
}
