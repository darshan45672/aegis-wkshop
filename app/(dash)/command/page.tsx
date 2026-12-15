'use client'

import { useState } from 'react'
import { BrainCircuit, Send, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { CommandView } from '@/lib/forge'
import { InsightCard, KpiCard, StatusBadge, post, time, usePoll, type AiState } from '../../components/dash/shared'
import { KnowledgeGraph } from '../../components/dash/graph'

const DOT: Record<string, string> = { running: 'bg-emerald-400', warning: 'bg-amber-400', critical: 'bg-red-500', repair: 'bg-sky-400' }

// Doom, the owner: the empire at a glance, and the whole AI harness, open for inspection.
export default function Command() {
  const { data: cmd } = usePoll<CommandView>('/api/command', 3000)
  const { data: ai } = usePoll<AiState>('/api/ai', 3000)
  const [q, setQ] = useState('')
  const [answer, setAnswer] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  if (!cmd) return <div className="text-muted-foreground">Connecting to the forge…</div>

  const ask = async () => {
    if (!q.trim()) return
    setAsking(true); setAnswer(null)
    const r = await fetch('/api/ai/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q }) }).then(x => x.json()).catch(() => null)
    setAnswer(r?.answer ?? 'No answer.'); setAsking(false)
  }
  const blocked = ai?.actions.filter(a => a.status === 'blocked') ?? []
  const auto = ai?.actions.filter(a => a.status === 'done').length ?? 0
  const verdictTone = cmd.verdict.status === 'critical' ? 'bad' : cmd.verdict.status === 'repair' ? 'warn' : 'good'

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Doom&apos;s command</h1>
        <p className="text-sm text-muted-foreground">The whole forge, and every decision the AI made, open for inspection.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard title="Forge verdict" value={cmd.verdict.word} tone={verdictTone} note={cmd.verdict.detail} />
        <KpiCard title="Availability · 30 days" value={cmd.forge.availability} unit="%" tone={cmd.forge.availability >= cmd.forge.target ? 'good' : 'warn'} note={`${cmd.forge.running} of ${cmd.forge.machines} machines running`} />
        <KpiCard title="Doombots not built" value={cmd.forge.doombotsLost.toLocaleString()} tone="bad" note={`${cmd.forge.downtimeHours} h of downtime, ${cmd.forge.failures} failures`} />
        <KpiCard title="Gemini calls · 24 h" value={ai?.stats.calls ?? 0} note={`${ai?.stats.fallbacks ?? 0} fell back to rules · ${ai?.stats.avg_ms ?? 0} ms average`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Knowledge graph</CardTitle><CardDescription>Machines, parts, batches and services. Follow the links to find the why, and who&apos;s next.</CardDescription></CardHeader>
          <CardContent><KnowledgeGraph highlight={ai?.insights[0]?.machine_id} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><BrainCircuit className="size-4 text-emerald-400" /> Ask AEGIS</CardTitle><CardDescription>Gemini answers from live forge data. It advises; it cannot act.</CardDescription></CardHeader>
          <CardContent className="grid gap-3">
            <form className="flex gap-2" onSubmit={e => { e.preventDefault(); ask() }}>
              <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Which machine should Doom worry about?" />
              <Button type="submit" size="icon" disabled={asking}><Send /></Button>
            </form>
            <div className="min-h-16 rounded-lg border bg-muted/30 p-3 text-sm">{asking ? 'Thinking…' : answer ?? <span className="text-muted-foreground">Ask anything about the forge.</span>}</div>
            <div className="text-xs text-muted-foreground">Model: {ai?.model}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="grid gap-4 xl:col-span-2">
          <Card>
            <CardHeader><CardTitle>Forge map</CardTitle><CardDescription>8 lines × 5 machines</CardDescription></CardHeader>
            <CardContent className="grid gap-2">
              {cmd.lines.map(l => (
                <div key={l.line} className="flex items-center gap-3">
                  <span className={`w-14 text-xs font-medium ${l.line === 7 ? 'text-emerald-400' : 'text-muted-foreground'}`}>LINE {l.line}</span>
                  <div className="flex flex-1 gap-1.5">
                    {l.machines.map(m => (
                      <div key={m.id} title={`${m.name}: ${m.status}`} className="flex flex-1 items-center justify-center gap-1.5 rounded-md border py-1 font-mono text-[11px]">
                        <span className={`size-1.5 rounded-full ${DOT[m.status]}`} />{m.id}
                      </div>
                    ))}
                  </div>
                  <span className="w-14 text-right font-mono text-xs text-muted-foreground">{l.availability}%</span>
                </div>
              ))}
            </CardContent>
          </Card>
          {ai?.insights[0] && <InsightCard insight={ai.insights[0]} />}
        </div>

        <div className="grid gap-4">
          <Card>
            <CardHeader><CardTitle>Agent charter</CardTitle><CardDescription>Enforced in code. The model cannot override it.</CardDescription></CardHeader>
            <CardContent className="grid gap-1.5 text-sm">
              {ai && Object.entries(ai.charter).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between"><span>{k.replaceAll('_', ' ')}</span><StatusBadge status={v === 'auto' ? 'done' : v === 'approval' ? 'pending' : 'blocked'} label={v === 'auto' ? 'alone' : v === 'approval' ? 'ask a human' : 'never'} /></div>
              ))}
              <div className="pt-2 text-xs text-muted-foreground">{auto} done alone · {ai?.actions.filter(a => a.status === 'pending').length ?? 0} waiting · {blocked.length} blocked</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><ShieldAlert className="size-4 text-red-400" /> Self-learning</CardTitle><CardDescription>Alarm levels moved by engineer feedback (z 2.5 to 4 only)</CardDescription></CardHeader>
            <CardContent className="grid gap-1.5 text-sm">
              {(ai?.thresholds.length ?? 0) === 0 && <div className="text-muted-foreground">Nothing learned yet. Feedback from the maintenance view moves these.</div>}
              {ai?.thresholds.map(t => <div key={t.machine_id} className="flex justify-between"><span>{t.name}</span><span className="font-mono">z {t.z} · by {t.updated_by}</span></div>)}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle>AI harness · every Gemini call</CardTitle><CardDescription>Evaluation and monitoring: what was asked, how long it took, and whether the answer was accepted.</CardDescription></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Machine</TableHead><TableHead>Model</TableHead><TableHead>Result</TableHead><TableHead className="text-right">Latency</TableHead><TableHead>Note</TableHead></TableRow></TableHeader>
            <TableBody>
              {(ai?.calls.length ?? 0) === 0 && <TableRow><TableCell colSpan={6} className="text-muted-foreground">No calls yet. Gemini is only asked when the detector flags a machine.</TableCell></TableRow>}
              {ai?.calls.map(c => (
                <TableRow key={c.id}>
                  <TableCell className="font-mono text-xs">{time(c.at)}</TableCell>
                  <TableCell>{c.machine_id ?? 'Ask AEGIS'}</TableCell>
                  <TableCell className="font-mono text-xs">{c.model}</TableCell>
                  <TableCell><StatusBadge status={c.status} /></TableCell>
                  <TableCell className="text-right font-mono text-xs">{c.latency_ms} ms</TableCell>
                  <TableCell className="max-w-[320px] truncate text-xs text-muted-foreground">{c.error ?? 'accepted'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Activity</CardTitle></CardHeader>
        <CardContent className="grid gap-1.5 text-sm">
          {cmd.events.slice(0, 10).map(e => (
            <div key={e.id} className="flex gap-3"><span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">{time(e.at)}</span><span><b className="font-medium">{e.actor}</b> {e.message}</span></div>
          ))}
        </CardContent>
      </Card>
      {blocked[0] && <div className="text-xs text-red-400">Last blocked by a guardrail: {blocked[0].kind.replaceAll('_', ' ')} on {blocked[0].machine_name} ({time(blocked[0].at)})</div>}
      {void post}
    </>
  )
}
