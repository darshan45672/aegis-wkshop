// Mission 07 + 08: the harness around Gemini. The model is the smallest part.
//
//   pipeline (lib/ai/pipeline.ts)  →  detector picks machines  →  knowledge graph adds the WHY
//   →  Gemini explains and proposes actions (JSON)  →  guardrails check the answer
//   →  the agent charter decides what may happen  →  everything is logged
//   →  engineer feedback moves each machine's alarm level (self-learning, within limits)
import { query } from '../db'
import { askGeminiJSON, geminiReady, MODEL } from './gemini'
import { asFacts, graphAround, sameBatch } from './graph'
import { getSignals, type Signal } from './pipeline'

// ---- The agent charter (Mission 08 "Who decides?"), enforced in code, not in the prompt ----
export const CHARTER = {
  notify_engineer: 'auto',      // cheap, reversible
  draft_repair_job: 'auto',
  reserve_part: 'auto',
  slow_machine: 'approval',     // costs output: Ravi approves
  change_limit: 'never',        // safety limits: humans only (Mission 01)
  disable_monitoring: 'never',  // an agent never weakens its own guardrails
} as const
type ActionKind = keyof typeof CHARTER
const SEVERITIES = ['watch', 'warning', 'critical'] as const

type GeminiAnswer = {
  severity: (typeof SEVERITIES)[number]
  summary: string
  why: string
  recommendation: string
  actions: { kind: string; reason: string }[]
}

const SCHEMA = {
  type: 'object',
  properties: {
    severity: { type: 'string', enum: [...SEVERITIES] },
    summary: { type: 'string', description: 'One sentence for the engineer, max 25 words.' },
    why: { type: 'string', description: 'The most likely cause, using the knowledge-graph facts. Max 40 words.' },
    recommendation: { type: 'string', description: 'What the engineer should do next. Max 30 words.' },
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: { kind: { type: 'string' }, reason: { type: 'string' } },
        required: ['kind', 'reason'],
      },
    },
  },
  required: ['severity', 'summary', 'why', 'recommendation', 'actions'],
}

// ---- Guardrail limits ----
const COOLDOWN_S = 90          // one investigation per machine per 90 s
const MAX_CALLS_PER_HOUR = 60  // budget: never flood the API (or the bill)
const MIN_Z = 2.5, MAX_Z = 4   // self-learning may only move a threshold inside this range

function buildPrompt(s: Signal, facts: string[], atRisk: string[], lessons: string[]) {
  return [
    'You are AEGIS, the maintenance assistant for a forge with 40 machines.',
    'A detector (not you) has flagged one machine. Explain it to the maintenance engineer.',
    `Machine: ${s.name} (${s.machine_id}, ${s.kind}, line ${s.line}).`,
    `Now ${s.temperature} °C. Its normal is ${s.normal} °C. z-score ${s.z} (alarm level ${s.threshold}). Rising ${s.rate} °C per minute. Status: ${s.status}.`,
    s.checks.length ? `Pipeline notes: ${s.checks.join('; ')}.` : '',
    `Knowledge-graph facts:\n- ${facts.join('\n- ') || 'none'}`,
    atRisk.length ? `Machines sharing a part batch: ${atRisk.join(', ')}.` : '',
    lessons.length ? `Confirmed past incidents (learn from them):\n- ${lessons.join('\n- ')}` : '',
    `Allowed action kinds: ${Object.keys(CHARTER).join(', ')}. Propose at most 3.`,
    'Be specific and brief. Use only the facts given.',
  ].filter(Boolean).join('\n')
}

/** Check Gemini's answer. Anything malformed is rejected, never shown. */
function validate(a: unknown): a is GeminiAnswer {
  const x = a as GeminiAnswer
  return !!x && SEVERITIES.includes(x.severity) && typeof x.summary === 'string' && x.summary.length > 0 && x.summary.length < 400
    && typeof x.why === 'string' && typeof x.recommendation === 'string' && Array.isArray(x.actions)
}

/** When Gemini is down, slow, over budget or wrong: a plain rule-based answer. AEGIS never goes silent. */
function fallback(s: Signal, facts: string[], atRisk: string[]): GeminiAnswer {
  return {
    severity: s.status === 'critical' ? 'critical' : 'warning',
    summary: `${s.name} is drifting: z ${s.z}, ${s.temperature} °C against a normal of ${s.normal} °C.`,
    why: facts.length ? `Linked facts: ${facts.slice(0, 2).join('; ')}.` : 'No linked facts in the knowledge graph.',
    recommendation: 'Inspect the bearing and cooling at the next stop.' + (atRisk.length ? ` Also check ${atRisk.join(', ')}.` : ''),
    actions: [{ kind: 'draft_repair_job', reason: 'Drift detected by the z-score rule' }],
  }
}

async function callsLastHour() {
  const [r] = await query<{ n: number }>(`select count(*)::int as n from ai_calls where at > now() - interval '1 hour' and status <> 'fallback'`)
  return r.n
}

/** Investigate one flagged machine: graph → Gemini → guardrails → charter → log. */
export async function investigate(s: Signal) {
  const edges = await graphAround(s.machine_id)
  const facts = asFacts(edges)
  const atRisk = await sameBatch(s.machine_id)
  const lessons = (await query<{ summary: string; why: string }>(
    `select i.summary, i.why from insights i join machines m on m.id = i.machine_id
     where i.feedback = 'real' and m.kind = $1 order by i.at desc limit 3`, [s.kind])).map(l => `${l.summary} Cause: ${l.why}`)
  const prompt = buildPrompt(s, facts, atRisk, lessons)

  let answer: GeminiAnswer, status = 'ok', error: string | null = null, source = 'gemini'
  const t0 = Date.now()
  if (!geminiReady() || (await callsLastHour()) >= MAX_CALLS_PER_HOUR) {
    answer = fallback(s, facts, atRisk); status = 'fallback'; source = 'fallback'
    error = geminiReady() ? 'hourly budget reached' : 'no API key'
  } else {
    try {
      const raw = await askGeminiJSON<unknown>(prompt, SCHEMA)
      if (validate(raw)) answer = raw
      else { answer = fallback(s, facts, atRisk); status = 'rejected'; source = 'fallback'; error = 'answer failed validation' }
    } catch (err) {
      answer = fallback(s, facts, atRisk); status = 'fallback'; source = 'fallback'; error = (err as Error).message.slice(0, 300)
    }
  }
  const latency = Date.now() - t0
  await query('insert into ai_calls (machine_id, model, status, latency_ms, input, output, error) values ($1, $2, $3, $4, $5, $6, $7)',
    [s.machine_id, MODEL, status, latency, JSON.stringify({ prompt }), JSON.stringify(answer), error])

  const [ins] = await query<{ id: number }>(
    `insert into insights (machine_id, severity, summary, why, recommendation, at_risk, source, z)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [s.machine_id, answer.severity, answer.summary, answer.why, answer.recommendation, atRisk, source, s.z])

  // The charter decides, not the model.
  for (const a of answer.actions.slice(0, 3)) {
    const rule = CHARTER[a.kind as ActionKind]
    const actionStatus = rule === 'auto' ? 'done' : rule === 'approval' ? 'pending' : rule === 'never' ? 'blocked' : 'blocked'
    const reason = rule ? a.reason : `Unknown action "${a.kind}" refused: not in the charter`
    await query('insert into ai_actions (machine_id, insight_id, kind, status, reason) values ($1, $2, $3, $4, $5)',
      [s.machine_id, ins.id, a.kind, actionStatus, reason.slice(0, 300)])
    if (actionStatus === 'blocked') {
      await query("insert into events (kind, actor, message, machine_id) values ('ai_blocked', 'Guardrail', $1, $2)",
        [`blocked "${a.kind}" for ${s.name}: humans only`, s.machine_id])
    }
  }
  await query("insert into events (kind, actor, message, machine_id) values ('ai_insight', 'AEGIS AI', $1, $2)",
    [`${s.name}: ${answer.summary}`.slice(0, 300), s.machine_id])
}

// ---- The loop: called from the state endpoint, at most every 5 s, never blocking a page ----
let running = false, lastRun = 0
export function maybeRunHarness() {
  if (running || Date.now() - lastRun < 5000) return
  running = true; lastRun = Date.now()
  runHarness().catch(err => console.error('AI harness:', err.message)).finally(() => { running = false })
}

async function runHarness() {
  const signals = await getSignals()
  const flagged = signals.filter(s => (s.drifting || s.status === 'critical') && s.status !== 'repair')
  for (const s of flagged) {
    const [recent] = await query<{ n: number }>(
      `select count(*)::int as n from insights where machine_id = $1 and at > now() - make_interval(secs => $2)`, [s.machine_id, COOLDOWN_S])
    if (recent.n === 0) await investigate(s)
  }
}

// ---- Self-learning: the engineer's verdict moves that machine's alarm level, within limits ----
export async function giveFeedback(insightId: number, verdict: 'real' | 'false', by: string) {
  const [ins] = await query<{ machine_id: string; name: string }>(
    `update insights i set feedback = $2, feedback_by = $3 from machines m where i.id = $1 and m.id = i.machine_id
     returning i.machine_id, m.name`, [insightId, verdict, by])
  if (!ins) return null
  const [t] = await query<{ z: number }>('select z from thresholds where machine_id = $1', [ins.machine_id])
  const step = verdict === 'false' ? 0.25 : -0.1
  const next = Math.round(Math.min(MAX_Z, Math.max(MIN_Z, t.z + step)) * 100) / 100
  await query('update thresholds set z = $2, updated_by = $3, updated_at = now() where machine_id = $1', [ins.machine_id, next, by])
  await query("insert into events (kind, actor, message, machine_id) values ('learned', 'AEGIS AI', $1, $2)",
    [`${verdict === 'real' ? 'confirmed real fault' : 'false alarm'} on ${ins.name}: alarm level z ${t.z} → ${next}`, ins.machine_id])
  return { machine_id: ins.machine_id, from: t.z, to: next }
}

export async function decideAction(id: number, approve: boolean, by: string) {
  const [a] = await query<{ kind: string; machine_id: string }>(
    `update ai_actions set status = $2, decided_by = $3 where id = $1 and status = 'pending' returning kind, machine_id`,
    [id, approve ? 'approved' : 'rejected', by])
  if (a) await query("insert into events (kind, actor, message, machine_id) values ('ai_decision', $1, $2, $3)",
    [by, `${approve ? 'approved' : 'rejected'} AI proposal: ${a.kind.replace('_', ' ')}`, a.machine_id])
  return !!a
}

/** Ask AEGIS a free question (Doom's view). Grounded in the live forge, never allowed to act. */
export async function askAegis(question: string) {
  const signals = await getSignals()
  const top = signals.sort((a, b) => b.z - a.z).slice(0, 6).map(s => `${s.name}: ${s.temperature} °C, z ${s.z}, ${s.status}`)
  const insights = await query<{ summary: string }>('select summary from insights order by at desc limit 5')
  const prompt = [
    'You are AEGIS, the forge monitoring assistant, answering the forge owner. Reply in at most 3 short sentences.',
    'You can only advise; you cannot change anything.',
    `Machines most unusual right now:\n- ${top.join('\n- ')}`,
    insights.length ? `Recent AI findings:\n- ${insights.map(i => i.summary).join('\n- ')}` : '',
    `Question: ${question.slice(0, 500)}`,
  ].filter(Boolean).join('\n')
  const t0 = Date.now()
  try {
    const r = await askGeminiJSON<{ answer: string }>(prompt, { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] })
    await query('insert into ai_calls (model, status, latency_ms, input, output) values ($1, $2, $3, $4, $5)',
      [MODEL, 'ok', Date.now() - t0, JSON.stringify({ prompt }), JSON.stringify(r)])
    return r.answer
  } catch (err) {
    await query('insert into ai_calls (model, status, latency_ms, input, error) values ($1, $2, $3, $4, $5)',
      [MODEL, 'fallback', Date.now() - t0, JSON.stringify({ prompt }), (err as Error).message.slice(0, 300)])
    return 'AEGIS AI is unavailable right now. The detector and alarms keep running without it.'
  }
}

export async function getAiState() {
  const [signals, insights, actions, calls, stats, thresholds] = await Promise.all([
    getSignals(),
    query(`select i.*, m.name as machine_name from insights i join machines m on m.id = i.machine_id order by i.at desc limit 12`),
    query(`select a.*, m.name as machine_name from ai_actions a join machines m on m.id = a.machine_id order by a.at desc limit 20`),
    query(`select id, at, machine_id, model, status, latency_ms, error from ai_calls order by at desc limit 12`),
    query<{ calls: number; fallbacks: number; avg_ms: number }>(
      `select count(*)::int as calls, count(*) filter (where status <> 'ok')::int as fallbacks, coalesce(avg(latency_ms), 0)::int as avg_ms
       from ai_calls where at > now() - interval '24 hours'`),
    query(`select t.machine_id, m.name, t.z, t.updated_by, t.updated_at from thresholds t join machines m on m.id = t.machine_id
           where t.z <> 3 order by t.updated_at desc`),
  ])
  return { model: MODEL, ready: geminiReady(), charter: CHARTER, signals, insights, actions, calls, stats: stats[0], thresholds }
}
