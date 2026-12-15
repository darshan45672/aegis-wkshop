'use client'

import { usePoll } from './shared'

type G = { nodes: { id: string; kind: string; label: string }[]; edges: { src: string; rel: string; dst: string }[] }
const COLS = ['machine', 'part', 'batch', 'site', 'supplier', 'service', 'spec']
const COLOR: Record<string, string> = { machine: '#4ade80', part: '#60a5fa', batch: '#fbbf24', site: '#f87171', supplier: '#a78bfa', service: '#94a3b8', spec: '#94a3b8' }

// A simple column layout: machines on the left, parts, batches and what they link to on the right.
export function KnowledgeGraph({ highlight }: { highlight?: string }) {
  const { data } = usePoll<G>('/api/graph', 30000)
  if (!data) return <div className="h-[320px]" />
  const cols = [['machine'], ['part', 'service'], ['batch', 'spec'], ['site', 'supplier']]
  const W = 760, H = 320
  const pos = new Map<string, { x: number; y: number }>()
  cols.forEach((kinds, ci) => {
    const nodes = data.nodes.filter(n => kinds.includes(n.kind))
    nodes.forEach((n, i) => pos.set(n.id, { x: 70 + ci * ((W - 140) / (cols.length - 1)), y: ((i + 1) * H) / (nodes.length + 1) }))
  })
  const hot = highlight ? `m:${highlight}` : null
  const hotEdges = new Set<string>()
  if (hot) {
    // light up everything reachable from the highlighted machine
    const seen = new Set([hot]); let frontier = [hot]
    for (let d = 0; d < 3; d++) {
      const next: string[] = []
      for (const e of data.edges) for (const f of frontier) {
        if (e.src === f && !seen.has(e.dst)) { seen.add(e.dst); next.push(e.dst); hotEdges.add(e.src + e.dst) }
        if (e.dst === f && !seen.has(e.src) && e.rel === 'FROM_BATCH') { seen.add(e.src); next.push(e.src); hotEdges.add(e.src + e.dst) }
      }
      frontier = next
    }
    for (const e of data.edges) if (e.rel === 'HAS_PART' && seen.has(e.dst) && !seen.has(e.src)) { hotEdges.add(e.src + e.dst) }
  }
  void COLS
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[320px] w-full">
      {data.edges.map((e, i) => {
        const a = pos.get(e.src), b = pos.get(e.dst)
        if (!a || !b) return null
        const on = hotEdges.has(e.src + e.dst)
        return (
          <g key={i}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={on ? '#4ade80' : 'rgba(148,163,184,0.25)'} strokeWidth={on ? 2 : 1} />
            <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 4} textAnchor="middle" fontSize="8" fill={on ? '#86efac' : 'rgba(148,163,184,0.6)'}>{e.rel}</text>
          </g>
        )
      })}
      {data.nodes.map(n => {
        const p = pos.get(n.id); if (!p) return null
        const on = n.id === hot
        return (
          <g key={n.id}>
            <rect x={p.x - 62} y={p.y - 12} width={124} height={24} rx={6} fill="#0b0f17" stroke={COLOR[n.kind]} strokeWidth={on ? 2.5 : 1} />
            <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize="10" fill="#e2e8f0">{n.label.length > 22 ? n.label.slice(0, 21) + '…' : n.label}</text>
          </g>
        )
      })}
    </svg>
  )
}
