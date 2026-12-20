import './CatLoader.css'

const OUTLINE = '#3f3a37'
const FUR = '#fffaf3'
const PATCH = '#f3c89b'
const PINK = '#f7b7b7'
const DRESS = '#e5677f'
const BOOT = '#8a5638'
const BAG = '#047857'

function Ear({ side }: { side: 'left' | 'right' }) {
  return (
    <g transform={side === 'right' ? 'translate(120 0) scale(-1 1)' : undefined}>
      <path d="M31 54 C27 40 27 28 31 20 C40 23 49 30 56 40Z" fill={side === 'left' ? PATCH : FUR} stroke={OUTLINE} strokeWidth="2.6" />
      <path d="M35 42 C33 36 33 31 34.5 27 C39 29 43 33 46 37Z" fill={PINK} />
    </g>
  )
}

/** A leg in a high boot. Both legs hang from the same hips and swing in opposite directions. */
function Leg({ side }: { side: 'far' | 'near' }) {
  return (
    <g className={`cat-leg cat-leg-${side}`}>
      <path d="M72 102V122" stroke={OUTLINE} strokeWidth="11" />
      <path d="M72 102V122" stroke={FUR} strokeWidth="6.5" />
      <path d="M65 117h14v15c5 .5 9 3 9 8.5H76l-1.5-2-1.5 2h-8Z" fill={BOOT} stroke={OUTLINE} strokeWidth="2.4" />
      <path d="M65.5 121.5h13" stroke={OUTLINE} strokeWidth="1.8" />
    </g>
  )
}

/** A stylish cat walking with a cup of coffee. Appears after a short delay, so quick loads don't flash. */
export default function CatLoader({ size = 140, label = 'Loading', showLabel = false, className = '' }: {
  size?: number
  label?: string
  showLabel?: boolean
  className?: string
}) {
  return (
    <div role="status" aria-label={label} className={`cat-loader flex flex-col items-center ${className}`}>
      <svg width={size} height={size} viewBox="0 0 150 150" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path className="cat-ground" d="M14 144.5H136" stroke={OUTLINE} strokeWidth="2" strokeDasharray="14 12" opacity=".35" />
        <Leg side="far" />
        <g className="cat-walker">
          <g className="cat-tail">
            <path d="M58 103 C34 112 14 100 20 80 C22 74 28 74 29 79" stroke={OUTLINE} strokeWidth="10" />
            <path d="M58 103 C34 112 14 100 20 80 C22 74 28 74 29 79" stroke={PATCH} strokeWidth="5.5" />
          </g>
        </g>
        <Leg side="near" />
        <g className="cat-walker">
          <path d="M60 70 C60 84 54 98 46 111 C62 119 84 119 99 111 C91 98 85 84 85 70Z" fill={DRESS} stroke={OUTLINE} strokeWidth="2.4" />
          <path d="M57 89 C67 93 79 93 88 89" stroke={OUTLINE} strokeWidth="3.4" />
          <g fill="#fff" opacity=".9">
            <circle cx="61" cy="101" r="1.9" /><circle cx="72" cy="105" r="1.9" /><circle cx="84" cy="101" r="1.9" />
            <circle cx="55" cy="109" r="1.9" /><circle cx="91" cy="109" r="1.9" /><circle cx="72" cy="83" r="1.9" />
          </g>
          <g className="cat-bag-arm">
            <path d="M40 91 C38 103 34 104 33 110 M40 91 C46 100 48 104 48 110" stroke={OUTLINE} strokeWidth="2.2" />
            <path d="M30 109h21l3 18H27Z" fill={BAG} stroke={OUTLINE} strokeWidth="2.4" />
            <path d="M29.5 112 C33 119 48 119 51.5 112" stroke={OUTLINE} strokeWidth="1.8" />
            <circle cx="40.5" cy="118" r="2" fill="#f6d365" stroke={OUTLINE} strokeWidth="1.2" />
            <path d="M61 77 C53 80 46 85 41 92" stroke={OUTLINE} strokeWidth="12" />
            <path d="M61 77 C53 80 46 85 41 92" stroke={PATCH} strokeWidth="7.5" />
          </g>
          <g className="cat-cup-arm">
            <path className="cat-steam" d="M113 55 q-3 -4 0 -8 t0 -8 M120 55 q-3 -4 0 -8 t0 -8" stroke={OUTLINE} strokeWidth="1.8" opacity=".5" />
            <path d="M108.5 63h16l-2.5 25h-11Z" fill="#fff" stroke={OUTLINE} strokeWidth="2.4" />
            <path d="M109.6 71h13.8l-1 9h-11.8Z" fill="#c69567" />
            <path d="M106.5 63c0-3 1.5-4.5 4-4.5h12c2.5 0 4 1.5 4 4.5Z" fill={OUTLINE} stroke={OUTLINE} strokeWidth="1.6" />
            <path d="M84 77 C90 89 100 91 110 82" stroke={OUTLINE} strokeWidth="12" />
            <path d="M84 77 C90 89 100 91 110 82" stroke={FUR} strokeWidth="7.5" />
          </g>
          <g className="cat-head">
            <g transform="translate(20 -7) scale(.88)">
              <Ear side="left" />
              <Ear side="right" />
              <path d="M60 33 C38 33 26 46 26 62 C26 79 40 88 60 88 C80 88 94 79 94 62 C94 46 82 33 60 33Z" fill={FUR} stroke={OUTLINE} strokeWidth="2.7" />
              <path d="M54 34.5 C38 36 28 46 27.3 60 C40 61 52 52 54 34.5Z" fill={PATCH} />
              <ellipse cx="37" cy="75" rx="5" ry="3" fill={PINK} opacity=".7" />
              <ellipse cx="85" cy="75" rx="5" ry="3" fill={PINK} opacity=".7" />
              <path d="M27 57 L36 58 M93 57 L86 58 M57 59 q4 -3 8 0" stroke={OUTLINE} strokeWidth="2.8" />
              <path d="M35 55 C42 53 51 53.5 58 56 C59 66 54 71 47 71 C39 71 34 65 35 55Z" fill="#2b2735" stroke={OUTLINE} strokeWidth="2" />
              <path d="M87 55 C80 53 71 53.5 64 56 C63 66 68 71 75 71 C83 71 88 65 87 55Z" fill="#2b2735" stroke={OUTLINE} strokeWidth="2" />
              <path d="M41 64l6 -7 M70 64l6 -7" stroke="#fff" strokeWidth="2.4" opacity=".75" />
              <path d="M58.5 72.5h5L61 75.5Z" fill={PINK} stroke={OUTLINE} strokeWidth="1.6" />
              <path d="M61 76 q-1 5 -6 4 M61 76 q1 5 6 4" stroke={OUTLINE} strokeWidth="2.2" />
            </g>
          </g>
        </g>
      </svg>
      {showLabel && <span className="mt-2 text-sm text-neutral-600">{label}…</span>}
    </div>
  )
}
