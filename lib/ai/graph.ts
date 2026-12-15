// Mission 08: the knowledge graph. Things (machines, parts, batches, services) and the links
// between them, stored as two plain tables in PostgreSQL. Following the links explains WHY.
import { query } from '../db'

export type Edge = { src: string; src_label: string; src_kind: string; rel: string; dst: string; dst_label: string; dst_kind: string }

/** Everything within 3 links of a machine, as readable facts. */
export async function graphAround(machineId: string): Promise<Edge[]> {
  return query<Edge>(
    `with recursive walk(node, depth) as (
       select $1::text, 0
       union
       select case when e.src = w.node then e.dst else e.src end, w.depth + 1
       from walk w join kg_edges e on e.src = w.node or e.dst = w.node
       where w.depth < 3
     )
     select distinct e.src, s.label as src_label, s.kind as src_kind, e.rel, e.dst, d.label as dst_label, d.kind as dst_kind
     from kg_edges e join kg_nodes s on s.id = e.src join kg_nodes d on d.id = e.dst
     where e.src in (select node from walk) and e.dst in (select node from walk)`,
    [`m:${machineId}`],
  )
}

export const asFacts = (edges: Edge[]) => edges.map(e => `${e.src_label} —${e.rel}→ ${e.dst_label}`)

/** Other machines that share a part batch with this one: "who's next?" */
export async function sameBatch(machineId: string): Promise<string[]> {
  const rows = await query<{ label: string }>(
    `select distinct n.label from kg_edges p1
     join kg_edges b1 on b1.src = p1.dst and b1.rel = 'FROM_BATCH'
     join kg_edges b2 on b2.dst = b1.dst and b2.rel = 'FROM_BATCH'
     join kg_edges p2 on p2.dst = b2.src and p2.rel = 'HAS_PART'
     join kg_nodes n on n.id = p2.src
     where p1.src = $1 and p1.rel = 'HAS_PART' and p2.src <> $1`,
    [`m:${machineId}`],
  )
  return rows.map(r => r.label)
}

export async function wholeGraph() {
  const [nodes, edges] = await Promise.all([
    query<{ id: string; kind: string; label: string }>('select id, kind, label from kg_nodes'),
    query<{ src: string; rel: string; dst: string }>('select src, rel, dst from kg_edges'),
  ])
  return { nodes, edges }
}
