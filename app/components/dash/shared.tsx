'use client'

import { useCallback, useEffect, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { cn } from '@/lib/utils'

/** Poll a JSON endpoint. Timers call setState, so no effect sets state synchronously. */
export function usePoll<T>(url: string, ms = 2000) {
  const [data, setData] = useState<T | null>(null)
  const load = useCallback(() => fetch(url, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(d => d && setData(d)).catch(() => {}), [url])
  useEffect(() => {
    const first = setTimeout(load, 0)
    const id = setInterval(load, ms)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [load, ms])
  return { data, reload: load }
}

export async function post(url: string, body: unknown, key?: string | null) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-aegis-key': key } : {}) }, body: JSON.stringify(body) })
  return r.ok
}

// ---- types from the API ----
export type Signal = { machine_id: string; name: string; line: number; kind: string; status: string; temperature: number; normal: number; z: number; rate: number; threshold: number; drifting: boolean; offline: boolean; checks: string[] }
export type Insight = { id: number; at: string; machine_id: string; machine_name: string; severity: 'watch' | 'warning' | 'critical'; summary: string; why: string; recommendation: string; at_risk: string[]; source: string; z: number; feedback: string | null }
export type AiAction = { id: number; at: string; machine_id: string; machine_name: string; kind: string; status: string; reason: string; decided_by: string | null }
export type AiCall = { id: number; at: string; machine_id: string | null; model: string; status: string; latency_ms: number; error: string | null }
export type AiState = {
  model: string; ready: boolean; charter: Record<string, string>; signals: Signal[]; insights: Insight[]; actions: AiAction[]; calls: AiCall[]
  stats: { calls: number; fallbacks: number; avg_ms: number }; thresholds: { machine_id: string; name: string; z: number; updated_by: string }[]
}

export const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

const STATUS_STYLE: Record<string, string> = {
  running: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  warning: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
  critical: 'border-red-500/40 bg-red-500/15 text-red-400',
  repair: 'border-sky-500/30 bg-sky-500/10 text-sky-400',
  watch: 'border-slate-500/30 bg-slate-500/10 text-slate-300',
  done: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  pending: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
  approved: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  rejected: 'border-slate-500/30 bg-slate-500/10 text-slate-400',
  blocked: 'border-red-500/40 bg-red-500/15 text-red-400',
  ok: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  fallback: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
}
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge variant="outline" className={cn('font-mono text-[11px] uppercase tracking-wider', STATUS_STYLE[status] ?? STATUS_STYLE.watch)}>{label ?? status}</Badge>
}

export function KpiCard({ title, value, unit, note, tone = 'default' }: { title: string; value: string | number; unit?: string; note?: React.ReactNode; tone?: 'default' | 'good' | 'bad' | 'warn' }) {
  const color = { default: '', good: 'text-emerald-400', bad: 'text-red-400', warn: 'text-amber-400' }[tone]
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className={cn('text-3xl font-semibold tabular-nums', color)}>{value}{unit && <span className="ml-1 text-base font-normal text-muted-foreground">{unit}</span>}</CardTitle>
      </CardHeader>
      {note && <CardContent className="text-xs text-muted-foreground">{note}</CardContent>}
    </Card>
  )
}

const chartConfig = { temperature: { label: 'Temperature °C', color: 'var(--chart-2)' } } satisfies ChartConfig
export function LiveChart({ machine, limit = 80, normal }: { machine: string; limit?: number; normal?: number }) {
  const { data } = usePoll<{ series: { t: string; temperature: number }[] }>(`/api/readings?machine=${machine}`, 2000)
  const series = data?.series ?? []
  return (
    <ChartContainer config={chartConfig} className="aspect-auto h-[220px] w-full">
      <AreaChart data={series} margin={{ left: 0, right: 8, top: 8 }}>
        <defs>
          <linearGradient id={`fill-${machine}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-temperature)" stopOpacity={0.5} />
            <stop offset="95%" stopColor="var(--color-temperature)" stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeOpacity={0.15} />
        <XAxis dataKey="t" tickLine={false} axisLine={false} minTickGap={40} fontSize={11} />
        <YAxis domain={['dataMin - 3', Math.max(limit + 4, 0)]} tickLine={false} axisLine={false} width={36} fontSize={11} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ReferenceLine y={limit} stroke="#f87171" strokeDasharray="6 4" label={{ value: `limit ${limit} °C`, fill: '#f87171', fontSize: 11, position: 'insideTopRight' }} />
        {normal && <ReferenceLine y={normal} stroke="#4ade80" strokeOpacity={0.5} strokeDasharray="3 3" label={{ value: 'normal', fill: '#4ade80', fontSize: 11, position: 'insideBottomRight' }} />}
        <Area dataKey="temperature" type="monotone" stroke="var(--color-temperature)" fill={`url(#fill-${machine})`} strokeWidth={2} isAnimationActive={false} />
      </AreaChart>
    </ChartContainer>
  )
}

export function InsightCard({ insight, onFeedback }: { insight: Insight; onFeedback?: (verdict: 'real' | 'false') => void }) {
  const tone = insight.severity === 'critical' ? 'border-red-500/50' : insight.severity === 'warning' ? 'border-amber-500/50' : 'border-border'
  return (
    <Card className={cn('border', tone)}>
      <CardHeader>
        <div className="flex items-center gap-2">
          <StatusBadge status={insight.severity === 'critical' ? 'critical' : insight.severity === 'warning' ? 'warning' : 'watch'} label={insight.severity} />
          <span className="text-xs text-muted-foreground">{insight.machine_name} · {time(insight.at)} · {insight.source === 'gemini' ? 'Gemini' : 'rule fallback'} · z {insight.z}</span>
        </div>
        <CardTitle className="text-base leading-snug">{insight.summary}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 text-sm">
        <div><span className="font-medium text-foreground">Why: </span><span className="text-muted-foreground">{insight.why}</span></div>
        <div><span className="font-medium text-foreground">Do: </span><span className="text-muted-foreground">{insight.recommendation}</span></div>
        {insight.at_risk.length > 0 && <div className="text-amber-400">Also at risk (same part batch): {insight.at_risk.join(', ')}</div>}
        {onFeedback && (
          insight.feedback
            ? <div className="text-xs text-muted-foreground">Engineer said: {insight.feedback === 'real' ? 'real fault ✓' : 'false alarm'} · AEGIS learned from it</div>
            : <div className="flex gap-2 pt-1">
                <Button size="sm" onClick={() => onFeedback('real')}>Real fault</Button>
                <Button size="sm" variant="outline" onClick={() => onFeedback('false')}>False alarm</Button>
              </div>
        )}
      </CardContent>
    </Card>
  )
}
