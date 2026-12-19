import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react'

const TONES = {
  good: { Icon: CircleCheck, className: 'text-emerald-700' },
  warning: { Icon: TriangleAlert, className: 'text-amber-700' },
  bad: { Icon: CircleX, className: 'text-red-700' },
}

export default function StatusRow({ tone, label, value }: { tone: keyof typeof TONES; label: string; value: string }) {
  const { Icon, className } = TONES[tone]
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Icon size={20} aria-hidden="true" className={`shrink-0 ${className}`} />
      <span className="min-w-0 flex-1 font-medium">{label}</span>
      <span className={`shrink-0 font-medium ${className}`}>{value}</span>
    </li>
  )
}
