'use client'

import { AlertTriangle, BrainCircuit, Check, X } from 'lucide-react'
import { Bar, BarChart, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, type ChartConfig } from '@/components/ui/chart'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { ForgeState } from '@/lib/forge'
import { KpiCard, LiveChart, StatusBadge, post, time, usePoll, type AiState } from '../../components/dash/shared'

const downtimeConfig = { hours: { label: 'Hours down', color: 'var(--chart-1)' } } satisfies ChartConfig

// Ravi, shift supervisor: the whole line at a glance, and he approves what the AI may not do alone.
export default function ControlRoom() {
  const { data: state } = usePoll<ForgeState>('/api/state', 1500)
  const { data: ai, reload } = usePoll<AiState>('/api/ai', 2500)
  if (!state) return <div className="text-muted-foreground">Connecting to the forge…</div>

  const zBy = new Map(ai?.signals.map(s => [s.machine_id, s]) ?? [])
  const alert = state.alerts.find(a => a.status === 'open')
  const early = ai?.signals.find(s => s.drifting && s.status !== 'critical' && s.status !== 'repair')
  const focus = alert?.machine_id ?? early?.machine_id ?? 'P12'
  const pending = ai?.actions.filter(a => a.status === 'pending') ?? []
  const running = state.machines.filter(m => m.status === 'running').length
  const tiles = state.kpis.tiles

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Control room</h1>
        <p className="text-sm text-muted-foreground">Line 7 and the whole forge, live. AI proposals that need a human land here.</p>
      </div>

      {alert ? (
        <Card className="aegis-alert border-red-500/60 bg-red-500/10">
          <CardHeader className="flex flex-row items-center gap-3">
            <AlertTriangle className="size-6 text-red-400" />
            <div>
              <CardTitle className="text-red-300">CRITICAL · {alert.machine_name} · {alert.metric} {alert.value} (limit {alert.limit_value})</CardTitle>
              <CardDescription>{alert.action} · raised {time(alert.created_at)}</CardDescription>
            </div>
          </CardHeader>
        </Card>
      ) : early ? (
        <Card className="border-amber-500/60 bg-amber-500/10">
          <CardHeader className="flex flex-row items-center gap-3">
            <BrainCircuit className="size-6 text-amber-400" />
            <div>
              <CardTitle className="text-amber-300">EARLY WARNING · {early.name} drifting · z {early.z} · {early.temperature} °C (normal {early.normal} °C)</CardTitle>
              <CardDescription>The 80 °C rule has not fired yet. AEGIS saw it first.</CardDescription>
            </div>
          </CardHeader>
        </Card>
      ) : (
        <Card className="border-emerald-500/40 bg-emerald-500/5">
          <CardHeader><CardTitle className="text-emerald-300">All clear · {running} of {state.machines.length} machines running</CardTitle></CardHeader>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.slice(0, 3).map(k => (
          <KpiCard key={k.label} title={`${k.label} · Line 7`} value={k.value} unit={k.unit} tone={k.onTarget ? 'good' : 'warn'} note={`${k.onTarget ? 'On target' : 'Below target'} · target ${k.better === 'higher' ? '≥' : '≤'} ${k.target}${k.unit}`} />
        ))}
        <KpiCard title="AI findings · today" value={ai?.insights.length ?? 0} tone="default" note={`${pending.length} waiting for your approval`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{state.machines.find(m => m.id === focus)?.name ?? focus} · live temperature</CardTitle>
            <CardDescription>Every reading from the engine, every 2 s. Green: its learned normal. Red: the rule.</CardDescription>
          </CardHeader>
          <CardContent><LiveChart machine={focus} normal={zBy.get(focus)?.normal} limit={state.limits[state.machines.find(m => m.id === focus)?.kind ?? 'press']?.temperature ?? 80} /></CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Needs your approval</CardTitle>
            <CardDescription>The AI may suggest these. Only a human can say yes.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {pending.length === 0 && <div className="text-sm text-muted-foreground">Nothing waiting.</div>}
            {pending.map(a => (
              <div key={a.id} className="rounded-lg border border-amber-500/40 p-3">
                <div className="text-sm font-medium">{a.kind.replaceAll('_', ' ')} · {a.machine_name}</div>
                <div className="mb-2 text-xs text-muted-foreground">{a.reason}</div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => post(`/api/ai/actions/${a.id}`, { approve: true, by: 'Ravi' }).then(reload)}><Check /> Approve</Button>
                  <Button size="sm" variant="outline" onClick={() => post(`/api/ai/actions/${a.id}`, { approve: false, by: 'Ravi' }).then(reload)}><X /> Reject</Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Line 7</CardTitle><CardDescription>z = how far from its own normal. Above its alarm level for 3 readings = drift.</CardDescription></CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {state.machines.filter(m => m.line === 7).map(m => {
            const s = zBy.get(m.id)
            return (
              <div key={m.id} className="rounded-xl border p-3">
                <div className="flex items-center justify-between"><span className="font-medium">{m.name}</span><span className="font-mono text-xs text-muted-foreground">{m.id}</span></div>
                <div className="mt-2 text-2xl font-semibold tabular-nums">{m.temperature.toFixed(1)}<span className="text-sm text-muted-foreground"> °C</span></div>
                <div className="mt-1 flex items-center justify-between">
                  <StatusBadge status={s?.drifting && m.status === 'running' ? 'warning' : m.status} label={s?.drifting && m.status === 'running' ? 'drift' : m.status} />
                  <span className={`font-mono text-xs ${s && s.z > s.threshold ? 'text-amber-400' : 'text-muted-foreground'}`}>z {s?.z ?? '…'}</span>
                </div>
              </div>
            )
          })}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>All 40 machines</CardTitle></CardHeader>
          <CardContent>
            <ScrollArea className="h-[300px]">
              <Table>
                <TableHeader><TableRow><TableHead>Machine</TableHead><TableHead>Line</TableHead><TableHead className="text-right">°C</TableHead><TableHead className="text-right">mm/s</TableHead><TableHead className="text-right">z</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                <TableBody>
                  {state.machines.map(m => (
                    <TableRow key={m.id}>
                      <TableCell>{m.name} <span className="font-mono text-xs text-muted-foreground">{m.id}</span></TableCell>
                      <TableCell>{m.line}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.temperature.toFixed(1)}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.vibration.toFixed(1)}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{zBy.get(m.id)?.z ?? '…'}</TableCell>
                      <TableCell><StatusBadge status={m.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>
          </CardContent>
        </Card>
        <div className="grid gap-4">
          <Card>
            <CardHeader><CardTitle>Downtime · Line 7 · 30 days</CardTitle></CardHeader>
            <CardContent>
              <ChartContainer config={downtimeConfig} className="aspect-auto h-[160px] w-full">
                <BarChart data={state.kpis.downtime} layout="vertical" margin={{ left: 10 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={80} fontSize={11} />
                  <Bar dataKey="hours" fill="var(--color-hours)" radius={4} />
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}
