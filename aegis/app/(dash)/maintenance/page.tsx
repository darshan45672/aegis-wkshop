'use client'

import { useState } from 'react'
import { BrainCircuit, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { ForgeState } from '@/lib/forge'
import { useEngineerKey } from '../../components/use-key'
import { InsightCard, LiveChart, StatusBadge, post, time, usePoll, type AiState } from '../../components/dash/shared'

// Asha, maintenance engineer: her work queue, the machine she is looking at, and the AI's advice.
export default function Maintenance() {
  const { data: state, reload } = usePoll<ForgeState>('/api/state', 1500)
  const { data: ai, reload: reloadAi } = usePoll<AiState>('/api/ai', 2500)
  const key = useEngineerKey()
  const [picked, setPicked] = useState<string | null>(null)
  if (!state) return <div className="text-muted-foreground">Connecting to the forge…</div>

  // The queue: open alerts, machines in repair, and machines the AI has flagged.
  const flagged = new Set<string>([
    ...state.alerts.filter(a => a.status !== 'resolved').map(a => a.machine_id),
    ...state.jobs.map(j => j.machine_id),
    ...(ai?.signals.filter(s => s.drifting).map(s => s.machine_id) ?? []),
    ...(ai?.insights.filter(i => !i.feedback).slice(0, 4).map(i => i.machine_id) ?? []),
  ])
  const queue = state.machines.filter(m => flagged.has(m.id))
  const selected = picked ?? queue[0]?.id ?? 'P12'
  const machine = state.machines.find(m => m.id === selected)
  const signal = ai?.signals.find(s => s.machine_id === selected)
  const insight = ai?.insights.find(i => i.machine_id === selected)
  const job = state.jobs.find(j => j.machine_id === selected)
  const history = state.history[selected]
  const actions = ai?.actions.filter(a => a.machine_id === selected).slice(0, 5) ?? []

  const act = async (url: string, body: unknown, method = 'POST') => {
    await fetch(url, { method, headers: { 'content-type': 'application/json', ...(key ? { 'x-aegis-key': key } : {}) }, body: JSON.stringify(body) })
    reload()
  }

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Maintenance</h1>
        <p className="text-sm text-muted-foreground">Asha&apos;s queue. Teach AEGIS: tell it whether each finding was a real fault.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader><CardTitle>Work queue</CardTitle><CardDescription>{queue.length ? `${queue.length} machine(s) need attention` : 'Nothing needs attention'}</CardDescription></CardHeader>
          <CardContent className="grid gap-2">
            {queue.length === 0 && <div className="text-sm text-muted-foreground">All clear. AEGIS is watching.</div>}
            {queue.map(m => {
              const s = ai?.signals.find(x => x.machine_id === m.id)
              return (
                <button key={m.id} onClick={() => setPicked(m.id)} className={`rounded-lg border p-3 text-left transition-colors hover:bg-muted ${m.id === selected ? 'border-primary bg-muted' : ''}`}>
                  <div className="flex items-center justify-between"><span className="font-medium">{m.name}</span><StatusBadge status={s?.drifting && m.status === 'running' ? 'warning' : m.status} label={s?.drifting && m.status === 'running' ? 'drift' : m.status} /></div>
                  <div className="mt-1 font-mono text-xs text-muted-foreground">{m.temperature.toFixed(1)} °C · z {s?.z ?? '…'}</div>
                </button>
              )
            })}
          </CardContent>
        </Card>

        <div className="grid gap-4">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <CardTitle className="text-xl">{machine?.name} <span className="font-mono text-sm text-muted-foreground">{selected}</span></CardTitle>
                <CardDescription>{machine?.temperature.toFixed(1)} °C · {machine?.vibration.toFixed(1)} mm/s · normal {signal?.normal} °C · alarm level z {signal?.threshold}</CardDescription>
              </div>
              {machine && <StatusBadge status={machine.status} />}
            </CardHeader>
            <CardContent>
              <LiveChart machine={selected} normal={signal?.normal} limit={state.limits[machine?.kind ?? 'press']?.temperature ?? 80} />
              {signal && signal.checks.length > 0 && <div className="mt-2 text-xs text-muted-foreground">Pipeline: {signal.checks.join(' · ')}</div>}
              <div className="mt-4 flex flex-wrap gap-2">
                {!job && <Button onClick={() => act('/api/jobs', { machineId: selected, startedBy: 'Asha' })}><Wrench /> Start repair</Button>}
                {job && <Button onClick={() => act(`/api/jobs/${job.id}`, { status: 'done' }, 'PATCH')}>Mark fixed (job #{job.id})</Button>}
                {!key && <span className="self-center text-xs text-muted-foreground">Watch-only: open with ?key=forge to act</span>}
              </div>
            </CardContent>
          </Card>

          {insight ? (
            <InsightCard insight={insight} onFeedback={v => post('/api/ai/feedback', { insightId: insight.id, verdict: v, by: 'Asha' }).then(reloadAi)} />
          ) : (
            <Card><CardHeader className="flex flex-row items-center gap-3"><BrainCircuit className="size-5 text-muted-foreground" /><CardDescription>No AI finding for this machine yet. Gemini is only asked when the detector flags it.</CardDescription></CardHeader></Card>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>What the AI did</CardTitle><CardDescription>Checked against the agent charter</CardDescription></CardHeader>
              <CardContent className="grid gap-2 text-sm">
                {actions.length === 0 && <div className="text-muted-foreground">Nothing yet.</div>}
                {actions.map(a => (
                  <div key={a.id} className="flex items-center justify-between gap-2"><span>{a.kind.replaceAll('_', ' ')}</span><StatusBadge status={a.status} /></div>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Repair history</CardTitle><CardDescription>{history ? `${history.failures30d} failures · ${history.hours30d} h down in 30 days` : 'Shown for machines with an alert or repair'}</CardDescription></CardHeader>
              <CardContent className="grid gap-2 text-sm">
                {history?.recent.map((r, i) => (
                  <div key={i} className="flex justify-between gap-2"><span>{r.cause}</span><span className="text-muted-foreground">{r.hours} h · {r.fixed_by} · {new Date(r.at).toLocaleDateString('en-GB')}</span></div>
                ))}
              </CardContent>
            </Card>
          </div>
          {job && <div className="text-xs text-muted-foreground">Repair started by {job.started_by} at {time(job.started_at)}</div>}
        </div>
      </div>
    </>
  )
}
