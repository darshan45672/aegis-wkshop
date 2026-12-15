'use client'

import { useEffect, useState } from 'react'
import type { Alert, DriftInfo, EarlyWarning, ForgeState, History, Job, Kpi, Machine } from '@/lib/forge'
import { LIMITS, type Limits } from '@/lib/rules'
import { Brand, OfflineBanner, STATUS, StatusChip, StatusIcon } from './ui'
import { useForge } from './use-forge'
import { useEngineerKey } from './use-key'

export default function ControlRoom() {
  const { state, error, send } = useForge()
  const engineerKey = useEngineerKey()

  // Presenter shortcuts, only on a device that has the engineer key: R runs 03:14, X resets,
  // D switches the Day 2 drift detector on or off. Nothing is shown on the projector.
  const detectorOn = !!state?.drift.enabled
  useEffect(() => {
    if (!engineerKey) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'r' || e.key === 'R') send('/api/sim', { action: 'start' }, { engineerKey })
      if (e.key === 'x' || e.key === 'X') send('/api/sim', { action: 'reset' }, { engineerKey })
      if (e.key === 'd' || e.key === 'D') send('/api/sim', { action: 'detector', on: !detectorOn, by: 'Ravi' }, { engineerKey })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [engineerKey, send, detectorOn])

  return (
    <main className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-4 p-5 lg:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Brand subtitle="Doombot Forge · Control room" />
        <Clock sim={state?.sim} />
      </header>

      {error && <OfflineBanner message={error} />}

      {state && (
        <div className="grid flex-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
          <div className="flex flex-col gap-4">
            <AlertZone state={state} />
            <LineSeven machines={state.machines.filter(m => m.line === 7)} limits={state.limits} drift={state.drift} />
            <AllLines machines={state.machines} />
          </div>
          <div className="flex flex-col gap-4">
            <KpiPanel tiles={state.kpis.tiles} days={state.kpis.windowDays} />
            <Downtime data={state.kpis.downtime} days={state.kpis.windowDays} />
          </div>
        </div>
      )}

      <footer className="flex flex-wrap items-end justify-between gap-4 border-t border-white/10 pt-4">
        <div className="flex flex-col gap-2">
          <Health />
          {state && <DetectorBadge drift={state.drift} />}
        </div>
        <PhoneLink />
      </footer>
    </main>
  )
}

function Clock({ sim }: { sim?: ForgeState['sim'] }) {
  const [now, setNow] = useState<string>('')
  useEffect(() => {
    const tick = () => setNow(new Date().toLocaleTimeString('en-GB'))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])
  if (sim?.clock) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-2">
        <span className={`h-2.5 w-2.5 rounded-full bg-amber-400 ${sim.running ? 'animate-pulse' : ''}`} />
        <span className="text-xs font-semibold tracking-[0.25em] text-amber-200">SIMULATION</span>
        <span className="font-mono text-xl text-white tabular-nums">{sim.clock}</span>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-3 rounded-lg border border-white/10 px-4 py-2">
      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
      <span className="text-xs font-semibold tracking-[0.25em] text-emerald-300">LIVE</span>
      <span className="font-mono text-xl text-white tabular-nums">{now}</span>
    </div>
  )
}

function AlertZone({ state }: { state: ForgeState }) {
  const open = state.alerts.find(a => a.status === 'open')
  const job = state.jobs[0]
  if (open) return <OpenAlert alert={open} machine={state.machines.find(m => m.id === open.machine_id)} history={state.history[open.machine_id]} warning={state.drift.warnings.find(w => w.machine_id === open.machine_id)} />
  if (job) return <RepairCard job={job} />
  const early = state.drift.warnings[0]
  if (early) return <EarlyWarningCard warning={early} limit={(state.limits[state.machines.find(m => m.id === early.machine_id)?.kind ?? 'press'] ?? LIMITS).temperature} history={state.history[early.machine_id]} />
  const running = state.machines.filter(m => m.status === 'running').length
  return (
    <section className="flex items-center gap-4 rounded-2xl border border-emerald-500/30 bg-emerald-950/30 px-6 py-5">
      <span className="text-emerald-400"><StatusIcon status="running" size={34} /></span>
      <div>
        <div className="text-xs font-semibold tracking-[0.25em] text-emerald-300">ALL CLEAR</div>
        <div className="text-xl font-semibold text-white">{running} of {state.machines.length} machines running · no active alerts</div>
      </div>
    </section>
  )
}

function OpenAlert({ alert, machine, history, warning }: { alert: Alert; machine?: Machine; history?: History; warning?: EarlyWarning }) {
  const raised = alert.raised_clock ?? new Date(alert.created_at).toLocaleTimeString('en-GB')
  const value = machine ? (alert.metric === 'temperature' ? machine.temperature : machine.vibration) : alert.value
  const unit = alert.metric === 'temperature' ? '°C' : 'mm/s'
  return (
    <section className="aegis-alert overflow-hidden rounded-2xl border-2 border-red-500 bg-red-950/50">
      <div className="flex items-center gap-2 bg-red-600 px-6 py-2 text-sm font-bold tracking-[0.25em] text-white">
        <StatusIcon status="critical" size={18} /> CRITICAL · ACT NOW
        <span className="ml-auto font-mono tracking-normal">raised {raised}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-6 px-6 py-5">
        <div>
          <div className="text-3xl font-bold text-white">{alert.machine_name} · {alert.metric === 'temperature' ? 'overheating' : 'vibrating hard'}</div>
          <div className="mt-1 text-lg text-red-100">{alert.action}</div>
          {history && (
            <div className="mt-2 text-sm text-red-200/80">
              Failed {history.failures30d} times in 30 days ({history.hours30d} h down)
              {history.recent[0] && <> · last: {history.recent[0].cause.toLowerCase()}, fixed by {history.recent[0].fixed_by}</>}
            </div>
          )}
          {warning && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-amber-400/50 bg-amber-400/10 px-3 py-1.5 text-sm font-semibold text-amber-200">
              <StatusIcon status="warning" size={14} /> AEGIS flagged the drift at {warning.flagged_clock ?? new Date(warning.flagged_at).toLocaleTimeString('en-GB')}, before the limit was crossed
            </div>
          )}
        </div>
        <div className="text-right">
          <div className="font-mono text-5xl font-bold text-red-300 tabular-nums">{value.toFixed(1)} {unit}</div>
          <div className="text-sm text-red-200/80">limit {alert.limit_value} {unit}</div>
        </div>
      </div>
    </section>
  )
}

/** Day 2: the detector has seen the drift. The rule is still silent. */
function EarlyWarningCard({ warning, limit, history }: { warning: EarlyWarning; limit: number; history?: History }) {
  return (
    <section className="overflow-hidden rounded-2xl border-2 border-amber-400 bg-amber-950/40">
      <div className="flex items-center gap-2 bg-amber-400 px-6 py-2 text-sm font-bold tracking-[0.25em] text-black">
        <StatusIcon status="warning" size={18} /> EARLY WARNING · DRIFT DETECTED
        <span className="ml-auto font-mono tracking-normal">flagged {warning.flagged_clock ?? new Date(warning.flagged_at).toLocaleTimeString('en-GB')}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-6 px-6 py-5">
        <div>
          <div className="text-3xl font-bold text-white">{warning.name} · drifting from its normal</div>
          <div className="mt-1 text-lg text-amber-100">Plan the bearing check now, before it reaches {limit} °C</div>
          <div className="mt-2 text-sm text-amber-200/80">
            Normal for this machine: {warning.normal} °C · the {limit} °C rule has not fired yet
            {history && <> · failed {history.failures30d} times in 30 days</>}
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono text-5xl font-bold text-amber-300 tabular-nums">z {warning.z.toFixed(1)}</div>
          <div className="text-sm text-amber-200/80">{warning.temperature.toFixed(1)} °C · alarm at z &gt; 3</div>
        </div>
      </div>
    </section>
  )
}

function RepairCard({ job }: { job: Job }) {
  return (
    <section className="flex items-center gap-4 rounded-2xl border-2 border-sky-400/60 bg-sky-950/40 px-6 py-5">
      <span className="text-sky-300"><StatusIcon status="repair" size={34} /></span>
      <div>
        <div className="text-xs font-semibold tracking-[0.25em] text-sky-300">IN REPAIR · JOB #{job.id}</div>
        <div className="text-xl font-semibold text-white">{job.started_by} is repairing {job.machine_name}</div>
        <div className="text-sm text-sky-200/80">started {job.started_clock ?? new Date(job.started_at).toLocaleTimeString('en-GB')} from the floor tablet</div>
      </div>
    </section>
  )
}

function LineSeven({ machines, limits, drift }: { machines: Machine[]; limits: Record<string, Limits>; drift: DriftInfo }) {
  const press = limits.press ?? LIMITS
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-[0.25em] text-slate-300">LINE 7</h2>
        <span className="text-xs text-slate-400">press limits · {press.temperature} °C · {press.vibration} mm/s</span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {machines.map(m => (
          <MachineTile key={m.id} m={m} limit={limits[m.kind] ?? LIMITS} z={drift.enabled ? drift.z[m.id] : undefined} />
        ))}
      </div>
    </section>
  )
}

function MachineTile({ m, limit, z }: { m: Machine; limit: Limits; z?: number }) {
  const s = STATUS[m.status]
  const pct = Math.min(100, (m.temperature / limit.temperature) * 100)
  return (
    <div className="flex flex-col gap-2 rounded-xl border p-3 transition-colors" style={{ borderColor: `${s.color}66`, background: `${s.color}10` }}>
      <div className="flex items-center justify-between">
        <span className="font-semibold text-white">{m.name}</span>
        <span className="font-mono text-xs text-slate-400">{m.id}</span>
      </div>
      <StatusChip status={m.status} />
      <div className="font-mono text-2xl text-white tabular-nums">{m.temperature.toFixed(1)}<span className="ml-1 text-sm text-slate-400">°C</span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: s.color }} />
      </div>
      <div className="font-mono text-xs text-slate-400 tabular-nums">vibration {m.vibration.toFixed(1)} mm/s</div>
      {z !== undefined && (
        <div className={`font-mono text-xs tabular-nums ${z > 3 ? 'font-bold text-amber-300' : 'text-slate-500'}`}>z {z.toFixed(1)}{z > 3 ? ' · drift' : ''}</div>
      )}
    </div>
  )
}

function AllLines({ machines }: { machines: Machine[] }) {
  const lines = Array.from(new Set(machines.map(m => m.line)))
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="mb-3 text-sm font-semibold tracking-[0.25em] text-slate-300">ALL {machines.length} MACHINES</h2>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {lines.map(line => (
          <div key={line} className="flex items-center gap-3">
            <span className={`w-14 text-xs font-semibold tracking-widest ${line === 7 ? 'text-emerald-300' : 'text-slate-500'}`}>LINE {line}</span>
            <div className="flex flex-1 gap-1.5">
              {machines.filter(m => m.line === line).map(m => (
                <span key={m.id} title={`${m.name} · ${STATUS[m.status].label}`} className="flex flex-1 items-center justify-center gap-1 rounded-md py-1 font-mono text-[10px]" style={{ color: STATUS[m.status].color, background: `${STATUS[m.status].color}1a` }}>
                  {m.status !== 'running' && <StatusIcon status={m.status} size={10} />}
                  {m.id}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function KpiPanel({ tiles, days }: { tiles: Kpi[]; days: number }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="mb-4 text-sm font-semibold tracking-[0.25em] text-slate-300">LINE 7 KPIs · LAST {days} DAYS</h2>
      <div className="grid grid-cols-2 gap-3">
        {tiles.map(k => (
          <div key={k.label} className="rounded-xl border border-white/10 bg-black/20 p-3">
            <div className="text-[11px] font-semibold tracking-[0.18em] text-slate-400">{k.label.toUpperCase()}</div>
            <div className="mt-1 font-mono text-3xl text-white tabular-nums">{k.value}<span className="ml-1 text-base text-slate-400">{k.unit}</span></div>
            <div className={`mt-1 flex items-center gap-1.5 text-[11px] font-semibold ${k.onTarget ? 'text-emerald-300' : 'text-amber-300'}`}>
              <StatusIcon status={k.onTarget ? 'running' : 'warning'} size={12} />
              {k.onTarget ? 'ON TARGET' : 'BELOW TARGET'} · target {k.better === 'higher' ? '≥' : '≤'} {k.target}{k.unit === '%' ? '%' : ` ${k.unit}`}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">{k.note}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

function Downtime({ data, days }: { data: { machine_id: string; name: string; hours: number }[]; days: number }) {
  const max = Math.max(...data.map(d => d.hours), 1)
  const total = data.reduce((s, d) => s + d.hours, 0)
  return (
    <section className="flex-1 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="mb-4 text-sm font-semibold tracking-[0.25em] text-slate-300">DOWNTIME BY MACHINE · LINE 7 · {days} DAYS</h2>
      <div className="flex flex-col gap-2.5">
        {data.map((d, i) => (
          <div key={d.machine_id} className="grid grid-cols-[96px_1fr_92px] items-center gap-3" title={`${d.name}: ${d.hours} h`}>
            <span className="text-right text-sm text-slate-300">{d.name}</span>
            <span className="h-4"><span className="block h-full rounded-r" style={{ width: `${(d.hours / max) * 100}%`, background: i === 0 ? '#4ade80' : '#475569' }} /></span>
            <span className="font-mono text-xs text-slate-300 tabular-nums">{d.hours} h{i === 0 && total ? ` · ${Math.round((d.hours / total) * 100)}%` : ''}</span>
          </div>
        ))}
      </div>
      {data[0] && total > 0 && (
        <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-sm text-emerald-100">
          <b className="text-emerald-300">Decision:</b> fix {data[0].name} first. It causes {Math.round((data[0].hours / total) * 100)}% of Line 7&apos;s downtime.
        </div>
      )}
    </section>
  )
}

function DetectorBadge({ drift }: { drift: DriftInfo }) {
  if (!drift.enabled) return null
  return (
    <div className="flex items-center gap-2 text-xs text-amber-200/90">
      <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
      <span className="font-semibold tracking-[0.2em]">DRIFT DETECTOR ON</span>
      <span className="font-mono">· alarm at z &gt; 3, three readings in a row</span>
    </div>
  )
}

function Health() {
  const [health, setHealth] = useState<{ status: string; database?: { latencyMs?: number } } | null>(null)
  useEffect(() => {
    let alive = true
    const check = () =>
      fetch('/api/health', { cache: 'no-store' })
        .then(r => r.json())
        .then(h => alive && setHealth(h))
        .catch(() => alive && setHealth({ status: 'down' }))
    const first = setTimeout(check, 0)
    const id = setInterval(check, 5000)
    return () => {
      alive = false
      clearTimeout(first)
      clearInterval(id)
    }
  }, [])
  const ok = health?.status === 'ok'
  return (
    <div className="flex items-center gap-2 text-xs text-slate-400">
      <span className={`h-2 w-2 rounded-full ${ok ? 'bg-emerald-400' : 'bg-red-500'}`} />
      <span className="font-semibold tracking-[0.2em]">SYSTEM {ok ? 'HEALTHY' : health ? 'DEGRADED' : '…'}</span>
      {ok && <span className="font-mono">· database {health?.database?.latencyMs} ms</span>}
    </div>
  )
}

function PhoneLink() {
  const [link, setLink] = useState<{ url: string; qr: string } | null>(null)
  useEffect(() => {
    fetch('/api/connect').then(r => r.json()).then(setLink).catch(() => {})
  }, [])
  if (!link) return null
  return (
    <a href="/tablet" className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-2 pr-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={link.qr} alt="QR code for the floor tablet view" width={76} height={76} className="rounded-md" />
      <div className="leading-tight">
        <div className="text-xs font-semibold tracking-[0.2em] text-slate-300">ASHA&apos;S TABLET</div>
        <div className="font-mono text-sm text-white">{link.url.replace('http://', '')}</div>
        <div className="text-[11px] text-slate-500">scan on the same Wi-Fi</div>
      </div>
    </a>
  )
}
