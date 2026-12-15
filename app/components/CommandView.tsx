'use client'

import { useCallback, useEffect, useState } from 'react'
import type { CommandView as Command, LimitRow } from '@/lib/forge'
import type { Status } from '@/lib/rules'
import { Logo, OfflineBanner, STATUS, StatusIcon } from './ui'
import { useEngineerKey } from './use-key'

type Result = { data: Command } | { error: string }

async function fetchCommand(): Promise<Result> {
  try {
    const res = await fetch('/api/command', { cache: 'no-store' })
    const json = await res.json()
    return res.ok ? { data: json } : { error: json.hint ?? json.error ?? 'AEGIS error' }
  } catch {
    return { error: 'AEGIS server unreachable' }
  }
}

function useCommand(intervalMs = 1500) {
  const [data, setData] = useState<Command | null>(null)
  const [error, setError] = useState<string | null>(null)
  const apply = useCallback((r: Result) => {
    if ('data' in r) {
      setData(r.data)
      setError(null)
    } else setError(r.error)
  }, [])
  useEffect(() => {
    let alive = true
    const poll = async () => {
      const r = await fetchCommand()
      if (alive) apply(r)
    }
    const first = setTimeout(poll, 0)
    const id = setInterval(poll, intervalMs)
    return () => {
      alive = false
      clearTimeout(first)
      clearInterval(id)
    }
  }, [apply, intervalMs])
  const refresh = useCallback(async () => apply(await fetchCommand()), [apply])
  return { data, error, refresh }
}

const KIND_LABEL: Record<string, string> = { press: 'Presses', conveyor: 'Conveyors', welder: 'Welders', robot: 'Robot arms', cnc: 'CNC' }
const EVENT_ICON: Record<string, Status> = { alert: 'critical', repair_started: 'repair', repair_closed: 'running', limit_changed: 'warning', simulation: 'warning', detector: 'running', early_warning: 'warning' }

// Doom's command view. Layer 1: one glance, green or red. Layer 2: the whole empire.
export default function CommandView() {
  const { data, error, refresh } = useCommand()
  const engineerKey = useEngineerKey()
  const [message, setMessage] = useState<string | null>(null)

  const act = async (url: string, body: unknown, method: 'POST' | 'PATCH' = 'POST') => {
    const res = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json', ...(engineerKey ? { 'x-aegis-key': engineerKey } : {}) },
      body: JSON.stringify(body),
    }).catch(() => null)
    setMessage(res?.ok ? null : 'Refused: only an engineer device can change this.')
    await refresh()
  }

  const color = data ? STATUS[data.verdict.status].color : '#475569'

  return (
    <main className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-4 p-4 lg:p-6" style={{ background: `radial-gradient(60% 40% at 50% 0%, ${color}22, transparent 70%)` }}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Logo />
          <div className="leading-tight">
            <div className="text-lg font-bold tracking-[0.3em] text-white">AEGIS · COMMAND</div>
            <div className="text-xs tracking-wide text-slate-400">Doom · Sponsor · the whole forge</div>
          </div>
        </div>
        {data?.sim.clock && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5">
            <span className={`h-2 w-2 rounded-full bg-amber-400 ${data.sim.running ? 'animate-pulse' : ''}`} />
            <span className="text-[11px] font-semibold tracking-[0.25em] text-amber-200">SIMULATION</span>
            <span className="font-mono text-lg text-white tabular-nums">{data.sim.clock}</span>
          </div>
        )}
      </header>

      {error && <OfflineBanner message={error} />}
      {message && <OfflineBanner message={message} />}

      {data && (
        <>
          {/* Layer 1: the glance */}
          <section className="flex flex-col items-center gap-6 rounded-2xl border p-6 text-center md:flex-row md:text-left" style={{ borderColor: `${color}66`, background: `${color}12` }}>
            <span style={{ color }}><StatusIcon status={data.verdict.status} size={84} /></span>
            <div className="flex-1">
              <div className="text-[11px] font-semibold tracking-[0.35em] text-slate-400">THE FORGE IS</div>
              <div className="text-6xl font-black tracking-[0.1em]" style={{ color }}>{data.verdict.word}</div>
              <div className="mt-1 text-lg text-slate-200">{data.verdict.detail}</div>
            </div>
            <div className="grid w-full grid-cols-2 gap-3 md:w-auto">
              <BigStat label="FORGE UPTIME · 30 D" value={`${data.forge.availability}%`} note={`target ${data.forge.target}%`} good={data.forge.availability >= data.forge.target} />
              <BigStat label="RUNNING NOW" value={`${data.forge.running}/${data.forge.machines}`} note="machines" good={data.forge.running === data.forge.machines} />
            </div>
          </section>

          {/* Layer 2: the empire */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="FORGE MAP · 8 LINES" className="lg:col-span-2">
              <div className="flex flex-col gap-2">
                {data.lines.map(l => (
                  <div key={l.line} className="grid grid-cols-[64px_1fr_86px] items-center gap-3">
                    <span className="flex items-center gap-1.5 text-xs font-semibold tracking-widest" style={{ color: STATUS[l.worst].color }}>
                      <StatusIcon status={l.worst} size={12} /> LINE {l.line}
                    </span>
                    <div className="grid grid-cols-5 gap-1.5">
                      {l.machines.map(m => (
                        <span key={m.id} title={`${m.name} · ${STATUS[m.status].label}`} className="flex items-center justify-center gap-1 truncate rounded-md py-1.5 font-mono text-[11px]" style={{ color: STATUS[m.status].color, background: `${STATUS[m.status].color}1f` }}>
                          {m.status !== 'running' && <StatusIcon status={m.status} size={10} />}
                          {m.id}
                        </span>
                      ))}
                    </div>
                    <span className={`text-right font-mono text-sm tabular-nums ${l.availability >= 99 ? 'text-emerald-300' : 'text-amber-300'}`}>{l.availability}%</span>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title="THE COST OF FAILURE · 30 DAYS">
              <div className="text-[11px] font-semibold tracking-[0.2em] text-slate-400">DOOMBOTS NOT BUILT</div>
              <div className="font-mono text-5xl font-bold text-amber-300 tabular-nums">{data.forge.doombotsLost.toLocaleString('en-GB')}</div>
              <div className="mt-1 text-sm text-slate-300">{data.forge.downtimeHours} h of downtime across {data.forge.failures} failures</div>
              <div className="mt-4 text-[11px] font-semibold tracking-[0.2em] text-slate-400">UPTIME VS TARGET</div>
              <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.max(0, (data.forge.availability - 95) / 5) * 100}%` }} />
                <div className="absolute top-0 h-full w-0.5 bg-emerald-300" style={{ left: `${((data.forge.target - 95) / 5) * 100}%` }} title={`target ${data.forge.target}%`} />
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500"><span>95%</span><span className="text-emerald-300">target {data.forge.target}%</span><span>100%</span></div>
            </Panel>

            <Panel title="WATCH LIST · WHAT BREAKS NEXT?">
              <ol className="flex flex-col gap-2.5">
                {data.watchlist.map((w, i) => (
                  <li key={w.id} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-white"><span className="mr-2 font-mono text-slate-500">{i + 1}</span>{w.name} <span className="text-slate-500">· L{w.line}</span></span>
                      <span className="font-mono text-xs text-slate-400">{w.temperature.toFixed(1)}/{w.limit.temperature} °C · {w.failures30d} fails</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full" style={{ width: `${w.risk}%`, background: w.risk >= 85 ? '#ef4444' : w.risk >= 70 ? '#f59e0b' : '#22c55e' }} />
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-3 text-[11px] text-slate-500">Risk = how close to its limit + how often it failed. Day 2 replaces this with a prediction.</div>
            </Panel>

            <Panel title="ACTIVITY LOG">
              {data.events.length === 0 && <div className="text-sm text-slate-500">Quiet so far. Every alert, repair and rule change appears here.</div>}
              <ul className="flex flex-col gap-2">
                {data.events.map(e => (
                  <li key={e.id} className="flex items-start gap-2 text-sm">
                    <span className="mt-0.5" style={{ color: STATUS[EVENT_ICON[e.kind] ?? 'running'].color }}><StatusIcon status={EVENT_ICON[e.kind] ?? 'running'} size={14} /></span>
                    <span className="w-16 shrink-0 font-mono text-xs text-slate-500">{e.clock ?? new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
                    <span className="text-slate-200"><b className="font-semibold text-white">{e.actor}</b> {e.message}</span>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="CREW ON SHIFT">
              <ul className="flex flex-col gap-2">
                {data.crew.map(c => (
                  <li key={c.name} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      <span className="font-semibold text-white">{c.name}</span>
                      <span className="ml-2 text-xs text-slate-500">{c.role}</span>
                    </span>
                    <span className={c.job ? 'text-sky-300' : 'text-slate-500'}>
                      {c.job ?? 'available'}{c.closedToday ? ` · ${c.closedToday} fixed today` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>

            <LimitsPanel limits={data.limits} canEdit={!!engineerKey} onSave={(kind, t, v) => act('/api/limits', { kind, temperature: t, vibration: v, by: 'Doom' }, 'PATCH')} />
          </div>

          {engineerKey && (
            <footer className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/5 p-2">
              <span className="px-2 text-[10px] font-semibold tracking-[0.2em] text-amber-300">PRESENTER</span>
              <button onClick={() => act('/api/sim', { action: 'start' })} disabled={data.sim.running} className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
                {data.sim.running ? 'Simulating…' : '▶ Run 03:14'}
              </button>
              <button onClick={() => act('/api/sim', { action: 'reset' })} className="rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold text-slate-200">Reset demo</button>
            </footer>
          )}
        </>
      )}
    </main>
  )
}

function Panel({ title, className = '', children }: { title: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`rounded-2xl border border-white/10 bg-white/[0.03] p-5 ${className}`}>
      <h2 className="mb-4 text-xs font-semibold tracking-[0.25em] text-slate-300">{title}</h2>
      {children}
    </section>
  )
}

function BigStat({ label, value, note, good }: { label: string; value: string; note: string; good: boolean }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/25 px-4 py-3 text-left">
      <div className="text-[10px] font-semibold tracking-[0.2em] text-slate-400">{label}</div>
      <div className="font-mono text-3xl text-white tabular-nums">{value}</div>
      <div className={`text-[11px] ${good ? 'text-emerald-300' : 'text-amber-300'}`}>{note}</div>
    </div>
  )
}

function LimitsPanel({ limits, canEdit, onSave }: { limits: LimitRow[]; canEdit: boolean; onSave: (kind: string, t: number, v: number) => void }) {
  const [draft, setDraft] = useState<Record<string, { t?: number; v?: number }>>({})
  const press = limits.find(l => l.kind === 'press')
  return (
    <Panel title={canEdit ? 'ALERT LIMITS · ENGINEER CONTROL' : 'ALERT LIMITS · ENGINEERS ONLY 🔒'} className="lg:col-span-3">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,560px)_1fr]">
      <div>
      <div className="mb-3 text-[11px] text-slate-500">The rule is configuration, not code. Change a limit and every screen re-checks every machine at once.</div>
      <div className="grid grid-cols-[1fr_84px_84px_auto] items-center gap-2 text-sm">
        <span className="text-[10px] font-semibold tracking-[0.2em] text-slate-500">TYPE</span>
        <span className="text-[10px] font-semibold tracking-[0.2em] text-slate-500">°C</span>
        <span className="text-[10px] font-semibold tracking-[0.2em] text-slate-500">MM/S</span>
        <span />
        {limits.map(l => {
          const t = draft[l.kind]?.t ?? l.temperature
          const v = draft[l.kind]?.v ?? l.vibration
          const changed = t !== l.temperature || v !== l.vibration
          return (
            <div key={l.kind} className="contents">
              <span className="text-white">{KIND_LABEL[l.kind] ?? l.kind}</span>
              {canEdit ? (
                <>
                  <input type="number" value={t} min={30} max={150} onChange={e => setDraft(d => ({ ...d, [l.kind]: { ...d[l.kind], t: Number(e.target.value) } }))} className="w-full rounded-md border border-white/15 bg-black/30 px-2 py-1 font-mono text-white" />
                  <input type="number" value={v} min={1} max={20} step={0.5} onChange={e => setDraft(d => ({ ...d, [l.kind]: { ...d[l.kind], v: Number(e.target.value) } }))} className="w-full rounded-md border border-white/15 bg-black/30 px-2 py-1 font-mono text-white" />
                  <button
                    disabled={!changed}
                    onClick={() => {
                      onSave(l.kind, t, v)
                      setDraft(d => ({ ...d, [l.kind]: {} }))
                    }}
                    className="rounded-md bg-emerald-400 px-2.5 py-1 text-xs font-bold text-emerald-950 disabled:bg-white/10 disabled:text-slate-500"
                  >
                    Save
                  </button>
                </>
              ) : (
                <>
                  <span className="font-mono text-slate-200">{l.temperature}</span>
                  <span className="font-mono text-slate-200">{l.vibration}</span>
                  <span className="text-[11px] text-slate-500">{l.updated_by}</span>
                </>
              )}
            </div>
          )
        })}
      </div>
      </div>
      <div className="flex flex-col justify-center gap-3 rounded-xl border border-white/10 bg-black/20 p-4">
        <div className="text-sm text-slate-300">Change a limit and AEGIS re-checks all 40 machines immediately. Press 12 normally runs at about <b className="text-white">72 °C</b>, so a 70 °C limit puts it straight into alert on every screen.</div>
        <div className="text-[11px] text-slate-500">Mission 01 requirement: <i>only engineers can change limits</i>. Watch-only devices see this panel locked.</div>
      {canEdit && press && (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onSave('press', 70, press.vibration)} className="rounded-lg border border-amber-400/50 px-3 py-1.5 text-xs font-semibold text-amber-200">
            Demo: tighten presses to 70 °C
          </button>
          <button onClick={() => onSave('press', 80, press.vibration)} className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-slate-300">
            Restore 80 °C
          </button>
        </div>
      )}
      </div>
      </div>
    </Panel>
  )
}
