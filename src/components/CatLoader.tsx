import './CatLoader.css'

const FUR = '#fffdfa'
const FUR_EDGE = '#cbbcae'
const GREY = '#8d827a'
const INK = '#2a2423'
const CHERRY = '#8e1830'
const GOLD = '#d9a441'

/** An oval with soft tufts of fur around it. The tufts differ a little but are always the same. */
function fluffyOval(cx: number, cy: number, rx: number, ry: number, tufts: number, length: number) {
  const point = (angle: number, extra: number) =>
    `${(cx + Math.cos(angle) * (rx + extra)).toFixed(1)} ${(cy + Math.sin(angle) * (ry + extra)).toFixed(1)}`
  const step = (Math.PI * 2) / tufts
  let path = `M${point(0, 0)}`
  for (let index = 0; index < tufts; index++) {
    const tip = length * (0.65 + 0.35 * Math.sin(index * 12.9))
    path += `Q${point((index + 0.25) * step, tip * 0.35)} ${point((index + 0.62) * step, tip)}`
    path += `Q${point((index + 0.8) * step, tip * 0.2)} ${point((index + 1) * step, 0)}`
  }
  return `${path}Z`
}

const HEAD = fluffyOval(75, 46, 29, 24.5, 34, 3.4)
const CHEST = fluffyOval(75, 75, 11, 7, 16, 2.6)

function mirrored(side: 'left' | 'right') {
  return side === 'right' ? 'translate(150 0) scale(-1 1)' : undefined
}

function Ear({ side }: { side: 'left' | 'right' }) {
  return (
    <g transform={mirrored(side)}>
      <path d="M46 40 C42 31 41 22 44 17 C51 18 59 23 64 30Z" fill={GREY} stroke={FUR_EDGE} strokeWidth="1" />
      <path d="M48.5 35 C46 29 45.5 25 46.5 21.5 C51 23 55 26 58 30Z" fill="#eab9b0" />
      <path d="M50 37 q-1 -6 1 -9 M53 34 q0 -4 2 -6" stroke={FUR} strokeWidth="1.6" />
    </g>
  )
}

function Leg({ side }: { side: 'left' | 'right' }) {
  return (
    <g transform={mirrored(side)}>
      <path d="M68 104 L61 120" stroke={FUR_EDGE} strokeWidth="13" />
      <path d="M68 104 L61 120" stroke={FUR} strokeWidth="11" />
      <path d="M55.5 112.5 L69 116.5 L65.5 133 C66 137 64 138.5 61 138.5 L47.5 138.5 C45 138.5 45 134.5 48 133.5 C51 132.5 52 130 52.5 127Z" fill="url(#cat-boot)" />
      <path d="M59 118 L56.5 130" stroke="#fff" strokeWidth="1.8" opacity=".45" />
      <path d="M47 138.5H64" stroke={INK} strokeWidth="1.8" />
    </g>
  )
}

function Arm({ side }: { side: 'left' | 'right' }) {
  return (
    <g transform={mirrored(side)}>
      <path d="M62 78 C52 78 42 80 33 77" stroke={FUR_EDGE} strokeWidth="12.5" />
      <path d="M62 78 C52 78 42 80 33 77" stroke={FUR} strokeWidth="10.5" />
      <path d="M50 84.5 l-1.5 3 l-2 -3 M43 84 l-2 2.5 l-1.5 -3" fill={FUR} stroke={FUR_EDGE} strokeWidth=".8" />
      <path d="M27.5 75h4M27.5 78.5h4" stroke={FUR_EDGE} strokeWidth="1.2" />
    </g>
  )
}

function Eye({ x }: { x: number }) {
  return (
    <g>
      <ellipse cx={x} cy="49" rx="5.8" ry="6" fill="#1c1513" />
      <path d={`M${x - 4} 51.5 a4.5 4 0 0 0 8 0`} stroke="#8a6238" strokeWidth="1.6" opacity=".9" />
      <circle cx={x - 1.8} cy="46.6" r="1.9" fill="#fff" />
      <circle cx={x + 2} cy="50.5" r=".9" fill="#fff" opacity=".8" />
    </g>
  )
}

/** A fluffy, well-dressed kitten dancing. Appears after a short delay, so quick loads don't flash. */
export default function CatLoader({ size = 150, label = 'Loading', showLabel = false, className = '' }: {
  size?: number
  label?: string
  showLabel?: boolean
  className?: string
}) {
  return (
    <div role="status" aria-label={label} className={`cat-loader flex flex-col items-center ${className}`}>
      <svg width={size} height={size} viewBox="0 0 150 146" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <defs>
          <radialGradient id="cat-fur" cx=".5" cy=".4" r=".62">
            <stop offset=".6" stopColor={FUR} />
            <stop offset="1" stopColor="#ece2d8" />
          </radialGradient>
          <linearGradient id="cat-cap" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#756b64" />
            <stop offset="1" stopColor="#a89c92" />
          </linearGradient>
          <linearGradient id="cat-boot" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#b3243f" />
            <stop offset="1" stopColor="#74101f" />
          </linearGradient>
          <linearGradient id="cat-dress" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4a4146" />
            <stop offset="1" stopColor="#1d191b" />
          </linearGradient>
        </defs>
        <ellipse cx="75" cy="140" rx="40" ry="3.5" fill={INK} opacity=".1" />
        <g className="cat-legs">
          <Leg side="left" />
          <Leg side="right" />
        </g>
        <g className="cat-body">
          <g className="cat-tail">
            <path d="M88 104 C106 112 122 108 121 95" stroke={FUR_EDGE} strokeWidth="9" />
            <path d="M88 104 C106 112 122 108 121 95" stroke={FUR} strokeWidth="7" />
            <path d="M121 98 V95" stroke={GREY} strokeWidth="7" />
          </g>
          <g className="cat-arm-left">
            <path d="M29 82 C27 89 24 92 23 96 M29 82 C32 89 35 92 36 96" stroke={INK} strokeWidth="1.5" />
            <path d="M20 95.5h19l2.5 14.5c.3 2-1 3-2.5 3H20c-1.5 0-2.8-1-2.5-3Z" fill={CHERRY} />
            <path d="M19.7 97.5 C22 106 37 106 39.3 97.5" stroke="#5d0d1c" strokeWidth="1.5" />
            <circle cx="29.5" cy="104" r="1.9" fill={GOLD} />
            <Arm side="left" />
          </g>
          <g className="cat-arm-right">
            <path className="cat-steam" d="M118 51 q-2.5 -3 0 -6 t0 -6 M124 51 q-2.5 -3 0 -6 t0 -6" stroke={GREY} strokeWidth="1.5" opacity=".6" />
            <path d="M113 58h16l-2.3 24h-11.4Z" fill="#fff" stroke={FUR_EDGE} strokeWidth="1.2" />
            <path d="M113.8 65.5h14.4l-.8 8.5h-12.8Z" fill="#c69a6d" />
            <path d="M111.5 58.5c0-3 1-4.5 3.5-4.5h12c2.5 0 3.5 1.5 3.5 4.5Z" fill={INK} />
            <Arm side="right" />
          </g>
          <path d="M63 73 C64 82 63 88 61 93 C58 101 55 106 52 112 C60 117.5 90 117.5 98 112 C95 106 92 101 89 93 C87 88 86 82 87 73Z" fill="url(#cat-dress)" />
          <path d="M66 98 L62 113 M84 98 L88 113 M75 98 V115" stroke="#000" strokeWidth="1.2" opacity=".35" />
          <path d="M61.5 92.5 C69 95.5 81 95.5 88.5 92.5" stroke={GOLD} strokeWidth="2.8" />
          <rect x="72" y="91.8" width="6" height="5" rx="1.4" fill={FUR} stroke={GOLD} strokeWidth="1.4" />
          <path d={CHEST} fill={FUR} />
          <g className="cat-head">
            <Ear side="left" />
            <Ear side="right" />
            <path d={HEAD} fill="url(#cat-fur)" stroke={FUR_EDGE} strokeWidth="1" />
            <path d="M75 37 C73 30 73.5 25 74 20.5 l-3 2 l-1.5 -3.5 l-3.5 4 l-3 -2.5 l-2 4.5 l-4 -1 l-1 4.5 l-4 1 C49.5 34 48.5 38 48.5 42 C58 42 68 43.5 75 37Z" fill="url(#cat-cap)" />
            <path d="M75 37 C77 30 76.5 25 76 20.5 l3 2 l1.5 -3.5 l3.5 4 l3 -2.5 l2 4.5 l4 -1 l1 4.5 l4 1 C100.5 34 101.5 38 101.5 42 C92 42 82 43.5 75 37Z" fill="url(#cat-cap)" />
            <Eye x={63} />
            <Eye x={87} />
            <ellipse cx="55" cy="58" rx="4.5" ry="2.6" fill="#f4b9b4" opacity=".6" />
            <ellipse cx="95" cy="58" rx="4.5" ry="2.6" fill="#f4b9b4" opacity=".6" />
            <path d="M72.3 56h5.4L75 59Z" fill="#e39a95" />
            <path d="M75 59 V60.5 M69.5 60 q2.3 4.2 5.5 .5 q3.2 3.7 5.5 -.5" stroke="#6d5c54" strokeWidth="1.4" />
            <path d="M54 61 L41 60 M54.5 64 L43 67 M96 61 L109 60 M95.5 64 L107 67" stroke={FUR_EDGE} strokeWidth=".9" />
            <g className="cat-glasses">
              <path d="M47 46.5 L52 46 M103 46.5 L98 46 M72 46.5 q3 -2 6 0" stroke={INK} strokeWidth="2.2" />
              <path d="M51 44 L73 45.5 C73.5 53 69 56.5 63 56 C56 55.5 51.5 51 51 44Z" fill={INK} />
              <path d="M99 44 L77 45.5 C76.5 53 81 56.5 87 56 C94 55.5 98.5 51 99 44Z" fill={INK} />
              <path d="M56 52 l4.5 -5 M60 53.5 l5 -5.5 M81 52 l4.5 -5 M85 53.5 l5 -5.5" stroke="#fff" strokeWidth="1.5" opacity=".55" />
              <path d="M51.5 44.5 L54.5 44.7 M98.5 44.5 L95.5 44.7" stroke={GOLD} strokeWidth="1.6" />
            </g>
          </g>
          <g fill="#fff" stroke={FUR_EDGE} strokeWidth=".7">
            <circle cx="65" cy="73.5" r="1.9" /><circle cx="69" cy="75.7" r="1.9" /><circle cx="73" cy="76.7" r="1.9" />
            <circle cx="77" cy="76.7" r="1.9" /><circle cx="81" cy="75.7" r="1.9" /><circle cx="85" cy="73.5" r="1.9" />
          </g>
        </g>
      </svg>
      {showLabel && <span className="mt-2 text-sm text-neutral-600">{label}…</span>}
    </div>
  )
}
