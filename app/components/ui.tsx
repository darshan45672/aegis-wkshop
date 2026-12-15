import type { Status } from '@/lib/rules'

// Dashboard rule 03: colour means status, and never colour alone: always an icon and a word too.
export const STATUS: Record<Status, { label: string; color: string }> = {
  running: { label: 'RUNNING', color: '#22c55e' },
  warning: { label: 'WARNING', color: '#f59e0b' },
  critical: { label: 'CRITICAL', color: '#ef4444' },
  repair: { label: 'IN REPAIR', color: '#60a5fa' },
}

export function StatusIcon({ status, size = 16 }: { status: Status; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (status) {
    case 'running':
      return (<svg {...common} aria-hidden><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.6 2.6L16 9.6" /></svg>)
    case 'warning':
      return (<svg {...common} aria-hidden><path d="M12 3.5 2.8 19.5h18.4Z" /><path d="M12 10v4.2M12 17.1v.1" /></svg>)
    case 'critical':
      return (<svg {...common} aria-hidden><path d="M8.2 2.8h7.6l5.4 5.4v7.6l-5.4 5.4H8.2l-5.4-5.4V8.2Z" /><path d="M12 7.5v5.5M12 16.3v.1" /></svg>)
    case 'repair':
      return (<svg {...common} aria-hidden><path d="M14.7 6.3a4 4 0 0 0 5 5L21 12.6 12.6 21l-3.9-3.9 8.4-8.4M14.7 6.3 3 18v3h3l5.7-5.7" /></svg>)
  }
}

export function StatusChip({ status, large = false }: { status: Status; large?: boolean }) {
  const s = STATUS[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md font-semibold tracking-wider ${large ? 'px-3 py-1.5 text-sm' : 'px-2 py-0.5 text-[11px]'}`}
      style={{ color: s.color, background: `${s.color}1f`, border: `1px solid ${s.color}55` }}
    >
      <StatusIcon status={status} size={large ? 18 : 13} />
      {s.label}
    </span>
  )
}

/** The AEGIS mark: an original shield with a rising signal line. */
export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-label="AEGIS">
      <path d="M20 3 34 8.5v10.2c0 8.6-5.8 14.9-14 18.3C11.8 33.6 6 27.3 6 18.7V8.5Z" fill="#0b1a12" stroke="#4ade80" strokeWidth="2" />
      <path d="M11.5 22.5h5l2.6-6.2 3.4 10 2.4-5.4h3.6" fill="none" stroke="#4ade80" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Brand({ subtitle }: { subtitle: string }) {
  return (
    <div className="flex items-center gap-3">
      <Logo />
      <div className="leading-tight">
        <div className="text-lg font-bold tracking-[0.3em] text-white">AEGIS</div>
        <div className="text-xs tracking-wide text-slate-400">{subtitle}</div>
      </div>
    </div>
  )
}

export function OfflineBanner({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-red-500/50 bg-red-950/40 px-4 py-3 text-sm text-red-200">
      <b className="mr-2">AEGIS is offline.</b>
      {message}
    </div>
  )
}
