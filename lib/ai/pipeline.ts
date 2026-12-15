// Mission 07: the pipeline. Plain code, no AI: check the raw readings, clean them, turn them into
// features, and decide which machines the AI should look at. Gemini never sees raw sensor data.
import { query } from '../db'

export type Signal = {
  machine_id: string
  name: string
  line: number
  kind: string
  status: string
  temperature: number
  normal: number          // the machine's learned normal (mean of its history)
  z: number               // how unusual, in "wobbles" (Mission 07's z-score)
  rate: number            // °C per minute: catches the slow drift
  threshold: number       // this machine's alarm level (learned from feedback)
  drifting: boolean       // z above its threshold for 3 readings in a row
  offline: boolean        // no reading for 10 s: a gap, not a failure
  checks: string[]        // what the pipeline cleaned or flagged
}

const round1 = (n: number) => Math.round(n * 10) / 10
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }

// Each machine's normal comes from its history (seeded), never from the live data it is judging.
let baselineCache: { at: number; value: Map<string, { mean: number; std: number }> } | null = null
async function baselines() {
  if (baselineCache && Date.now() - baselineCache.at < 60_000) return baselineCache.value
  const rows = await query<{ machine_id: string; mean: number; std: number }>(
    `select machine_id, avg(temperature)::float as mean, greatest(stddev_samp(temperature), 0.1)::float as std
     from readings where source = 'history' group by machine_id`,
  )
  const value = new Map(rows.map(r => [r.machine_id, { mean: r.mean, std: r.std }]))
  baselineCache = { at: Date.now(), value }
  return value
}

export async function getSignals(): Promise<Signal[]> {
  const [base, machines, recent, thresholds] = await Promise.all([
    baselines(),
    query<{ id: string; name: string; line: number; kind: string; status: string; temperature: number }>(
      'select id, name, line, kind, status, temperature from machines order by line, id'),
    query<{ machine_id: string; temps: number[]; last: Date }>(
      `select machine_id, array_agg(temperature order by ts) as temps, max(ts) as last
       from (select machine_id, ts, temperature, row_number() over (partition by machine_id order by ts desc) as rn
             from readings where source = 'engine' and ts > now() - interval '5 minutes') r
       where rn <= 10 group by machine_id`),
    query<{ machine_id: string; z: number }>('select machine_id, z from thresholds'),
  ])
  const recentBy = new Map(recent.map(r => [r.machine_id, r]))
  const thrBy = new Map(thresholds.map(t => [t.machine_id, t.z]))

  return machines.map((m) => {
    const b = base.get(m.id) ?? { mean: m.temperature, std: 1 }
    const r = recentBy.get(m.id)
    const threshold = thrBy.get(m.id) ?? 3
    const checks: string[] = []
    const offline = !r || Date.now() - new Date(r.last).getTime() > 10_000
    if (offline) checks.push('no reading for 10 s: sensor offline')

    // 1. Data checks: reject impossible values.
    const raw = r?.temps ?? []
    const valid = raw.filter(t => t > -20 && t < 200)
    if (valid.length < raw.length) checks.push(`${raw.length - valid.length} impossible reading(s) rejected`)

    // 2. Clean: a rolling median of 3, so one spike never raises an alarm.
    const smooth = valid.map((_, i) => median(valid.slice(Math.max(0, i - 2), i + 1)))
    if (valid.some((t, i) => Math.abs(t - smooth[i]) > 4 * b.std)) checks.push('spike smoothed out by the rolling median')

    // 3. Features: z-score and rate of change.
    const zs = smooth.map(t => (t - b.mean) / b.std)
    const z = zs.length ? zs[zs.length - 1] : 0
    const rate = smooth.length >= 2 ? ((smooth[smooth.length - 1] - smooth[0]) / (smooth.length * 2)) * 60 : 0

    // 4. Detect: above this machine's threshold for 3 readings in a row.
    const drifting = !offline && zs.length >= 3 && zs.slice(-3).every(v => v > threshold)
    return {
      machine_id: m.id, name: m.name, line: m.line, kind: m.kind, status: m.status,
      temperature: m.temperature, normal: round1(b.mean), z: round1(z), rate: round1(rate),
      threshold, drifting, offline, checks,
    }
  })
}

/** Recent live readings for one machine (for charts). */
export async function getSeries(machineId: string, n = 60) {
  const rows = await query<{ ts: Date; temperature: number; vibration: number }>(
    `select ts, temperature, vibration from readings where machine_id = $1 and source = 'engine'
     order by ts desc limit $2`, [machineId, n])
  return rows.reverse().map(r => ({ t: new Date(r.ts).toLocaleTimeString('en-GB'), temperature: r.temperature, vibration: r.vibration }))
}
