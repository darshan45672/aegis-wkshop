'use client'

import { useEffect, useRef, useState } from 'react'
import type { History } from '@/lib/forge'
import { Brand, OfflineBanner, StatusChip, StatusIcon } from './ui'
import { useForge } from './use-forge'
import { useEngineerKey } from './use-key'

const USER = 'Asha'
const CREW = ['Kiran', 'Meera', 'Joel']

// Asha's floor tablet: one screen, one job. Show the alert, name the action, one big button.
// Without the engineer key this is a watch-only view, so the audience can follow along safely.
export default function Tablet() {
  const { state, error, send } = useForge()
  const engineerKey = useEngineerKey()
  const isEngineer = !!engineerKey
  const [assigning, setAssigning] = useState(false)
  const [refused, setRefused] = useState(false)

  const alert = state?.alerts.find(a => a.status === 'open')
  const job = state?.jobs[0]
  const machineId = alert?.machine_id ?? job?.machine_id
  const machine = state?.machines.find(m => m.id === machineId)
  const history = machineId ? state?.history[machineId] : undefined

  // Buzz the phone once when a new alert arrives (Android; iOS does not support vibration).
  const lastAlert = useRef<number | null>(null)
  useEffect(() => {
    if (alert && alert.id !== lastAlert.current) {
      lastAlert.current = alert.id
      navigator.vibrate?.([250, 120, 250])
    }
  }, [alert])

  const act = async (url: string, body: unknown, method?: 'POST' | 'PATCH') => {
    const ok = await send(url, body, { method, engineerKey })
    setRefused(!ok)
    setAssigning(false)
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Brand subtitle={`${USER} · Maintenance · Line 7`} />
        {state?.sim.clock && <span className="font-mono text-sm text-amber-300">{state.sim.clock}</span>}
      </header>

      {error && <OfflineBanner message={error} />}
      {refused && <OfflineBanner message="That action was refused. Only the on-duty engineer's tablet can act." />}

      {!isEngineer && (
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-300">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          Watching live. Only the on-duty engineer can act on alerts.
        </div>
      )}

      {alert && (
        <section className="aegis-alert overflow-hidden rounded-2xl border-2 border-red-500 bg-red-950/50">
          <div className="flex items-center gap-2 bg-red-600 px-4 py-2.5 text-sm font-bold tracking-[0.2em] text-white">
            <StatusIcon status="critical" size={18} /> CRITICAL · ACT NOW
          </div>
          <div className="flex flex-col gap-3 p-5">
            <div className="text-2xl font-bold leading-tight text-white">
              {alert.machine_name} · {alert.metric === 'temperature' ? 'bearing overheating' : 'vibrating hard'}
            </div>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-5xl font-bold text-red-300 tabular-nums">
                {(alert.metric === 'temperature' ? machine?.temperature : machine?.vibration)?.toFixed(1) ?? alert.value.toFixed(1)}
              </span>
              <span className="text-red-200">{alert.metric === 'temperature' ? '°C' : 'mm/s'} · limit {alert.limit_value}</span>
            </div>
            <div className="rounded-lg bg-black/30 px-3 py-2 text-red-50">{alert.action}</div>
            {history && <RepairHistory history={history} />}
            {isEngineer && !assigning && (
              <div className="mt-1 grid grid-cols-[2fr_1fr] gap-2">
                <button onClick={() => act('/api/jobs', { machineId: alert.machine_id, startedBy: USER })} className="rounded-xl bg-emerald-400 py-4 text-lg font-bold text-emerald-950 active:scale-[0.98]">
                  Start repair
                </button>
                <button onClick={() => setAssigning(true)} className="rounded-xl border border-white/25 py-4 text-lg font-semibold text-white active:scale-[0.98]">
                  Assign
                </button>
              </div>
            )}
            {isEngineer && assigning && (
              <div className="flex flex-col gap-2">
                <div className="text-xs font-semibold tracking-[0.2em] text-red-100/80">ASSIGN TO</div>
                <div className="grid grid-cols-3 gap-2">
                  {CREW.map(name => (
                    <button key={name} onClick={() => act('/api/jobs', { machineId: alert.machine_id, startedBy: name })} className="rounded-xl bg-white/10 py-3 font-semibold text-white active:scale-[0.98]">
                      {name}
                    </button>
                  ))}
                </div>
                <button onClick={() => setAssigning(false)} className="py-1 text-sm text-red-100/70">Cancel</button>
              </div>
            )}
          </div>
        </section>
      )}

      {!alert && job && (
        <section className="flex flex-col gap-4 rounded-2xl border-2 border-sky-400/60 bg-sky-950/40 p-5">
          <StatusChip status="repair" large />
          <div className="text-2xl font-bold text-white">{job.started_by === USER ? `Repairing ${job.machine_name}` : `${job.started_by} is repairing ${job.machine_name}`}</div>
          <div className="text-sky-100/80">Job #{job.id} · started {job.started_clock ?? new Date(job.started_at).toLocaleTimeString('en-GB')}</div>
          {history && <RepairHistory history={history} tone="sky" />}
          {isEngineer && (
            <button onClick={() => act(`/api/jobs/${job.id}`, { status: 'done' }, 'PATCH')} className="rounded-xl bg-sky-300 py-4 text-lg font-bold text-sky-950 active:scale-[0.98]">
              Mark fixed
            </button>
          )}
        </section>
      )}

      {state && !alert && !job && state.drift.warnings[0] && (() => {
        const w = state.drift.warnings[0]
        return (
          <section className="overflow-hidden rounded-2xl border-2 border-amber-400 bg-amber-950/40">
            <div className="flex items-center gap-2 bg-amber-400 px-4 py-2.5 text-sm font-bold tracking-[0.2em] text-black">
              <StatusIcon status="warning" size={18} /> EARLY WARNING
            </div>
            <div className="flex flex-col gap-3 p-5">
              <div className="text-2xl font-bold leading-tight text-white">{w.name} · drifting from its normal</div>
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-5xl font-bold text-amber-300 tabular-nums">z {w.z.toFixed(1)}</span>
                <span className="text-amber-200">{w.temperature.toFixed(1)} °C · normal {w.normal} °C</span>
              </div>
              <div className="rounded-lg bg-black/30 px-3 py-2 text-amber-50">Check the bearing now, before the limit is crossed</div>
              {isEngineer && (
                <button onClick={() => act('/api/jobs', { machineId: w.machine_id, startedBy: USER })} className="rounded-xl bg-amber-300 py-4 text-lg font-bold text-amber-950 active:scale-[0.98]">
                  Start planned repair
                </button>
              )}
            </div>
          </section>
        )
      })()}

      {state && !alert && !job && !state.drift.warnings[0] && (
        <section className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-5">
          <span className="text-emerald-400"><StatusIcon status="running" size={30} /></span>
          <div>
            <div className="text-lg font-semibold text-white">All clear</div>
            <div className="text-sm text-emerald-100/70">No alerts on Line 7. AEGIS is watching.</div>
          </div>
        </section>
      )}

      {state && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <h2 className="mb-3 text-xs font-semibold tracking-[0.25em] text-slate-400">LINE 7 · FLOOR ORDER</h2>
          <ul className="flex flex-col gap-2">
            {state.machines.filter(m => m.line === 7).map((m, i) => (
              <li key={m.id} className={`flex items-center justify-between gap-3 rounded-lg px-2 py-1 ${m.id === machineId ? 'bg-white/10' : ''}`}>
                <span className="flex items-center gap-2 text-white">
                  <span className="w-5 font-mono text-xs text-slate-500">{i + 1}</span>
                  {m.name}
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-mono text-sm text-slate-300 tabular-nums">{m.temperature.toFixed(1)} °C</span>
                  <StatusChip status={m.status} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isEngineer && (
        <footer className="mt-auto flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/5 p-2">
          <span className="px-1 text-[10px] font-semibold tracking-[0.2em] text-amber-300">PRESENTER</span>
          <button onClick={() => act('/api/sim', { action: 'start' })} disabled={!!state?.sim.running} className="flex-1 rounded-lg bg-amber-400 py-2 text-sm font-bold text-black disabled:opacity-50">
            {state?.sim.running ? 'Simulating…' : '▶ Run 03:14'}
          </button>
          <button onClick={() => act('/api/sim', { action: 'reset' })} className="flex-1 rounded-lg border border-white/20 py-2 text-sm font-semibold text-slate-200">
            Reset
          </button>
          <button onClick={() => act('/api/sim', { action: 'detector', on: !state?.drift.enabled, by: 'Asha' })} className={`flex-1 rounded-lg py-2 text-sm font-semibold ${state?.drift.enabled ? 'border border-amber-400/60 text-amber-200' : 'border border-white/20 text-slate-200'}`}>
            {state?.drift.enabled ? 'Detector ON' : 'Detector off'}
          </button>
        </footer>
      )}
    </main>
  )
}

function RepairHistory({ history, tone = 'red' }: { history: History; tone?: 'red' | 'sky' }) {
  const muted = tone === 'red' ? 'text-red-100/70' : 'text-sky-100/70'
  return (
    <div className="rounded-lg bg-black/25 px-3 py-2">
      <div className={`text-xs font-semibold tracking-[0.15em] ${muted}`}>
        {history.failures30d} FAILURES · {history.hours30d} H DOWN · LAST 30 DAYS
      </div>
      <ul className="mt-1.5 flex flex-col gap-1 text-sm text-white">
        {history.recent.map(r => (
          <li key={r.at} className="flex justify-between gap-2">
            <span>{new Date(r.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {r.cause}</span>
            <span className={`shrink-0 ${muted}`}>{r.hours} h · {r.fixed_by}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
