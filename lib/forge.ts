// The workshops: business logic for the Doombot forge.
// Route handlers call these functions; these functions call the vault (lib/db.ts).
import { pool, query } from './db'
import { checkReading, loadFactor, statusFor, LIMITS, type Limits, type Metric, type Status } from './rules'
import { detectDrift } from './detect'

export type Machine = {
  id: string
  name: string
  line: number
  kind: string
  status: Status
  temperature: number
  vibration: number
}

export type Alert = {
  id: number
  machine_id: string
  machine_name: string
  metric: Metric
  value: number
  limit_value: number
  action: string
  status: 'open' | 'acknowledged' | 'resolved'
  created_at: string
  acknowledged_by: string | null
  /** Simulation time the alert was raised, when the 03:14 scenario is running. */
  raised_clock?: string | null
}

export type Job = {
  id: number
  machine_id: string
  machine_name: string
  alert_id: number | null
  status: 'in_progress' | 'done'
  started_by: string
  started_at: string
  /** Simulation time the repair started, when the 03:14 scenario is running. */
  started_clock?: string | null
}

export type Kpi = { label: string; value: number; unit: string; target: number; better: 'higher' | 'lower'; onTarget: boolean; note: string }

export type Kpis = {
  line: number
  windowDays: number
  tiles: Kpi[]
  downtime: { machine_id: string; name: string; hours: number }[]
}

export type SimInfo = { running: boolean; clock: string | null }

export type HistoryEntry = { at: string; hours: number; cause: string; fixed_by: string }
export type History = { failures30d: number; hours30d: number; recent: HistoryEntry[] }

export type LimitRow = Limits & { kind: string; updated_by: string; updated_at: string }

/** Day 2: a machine the drift detector has flagged before any limit was crossed. */
export type EarlyWarning = { machine_id: string; name: string; z: number; temperature: number; normal: number; flagged_at: string; flagged_clock: string | null }
export type DriftInfo = {
  /** The detector is switched on live in Mission 09; on Day 1 AEGIS only has its rules. */
  enabled: boolean
  /** Latest temperature z-score per machine. */
  z: Record<string, number>
  warnings: EarlyWarning[]
}

export type ForgeState = {
  machines: Machine[]
  alerts: Alert[]
  jobs: Job[]
  kpis: Kpis
  sim: SimInfo
  /** Failure history for every machine that has an alert or a repair in progress. */
  history: Record<string, History>
  /** Alert limits per machine type. */
  limits: Record<string, Limits>
  /** Day 2: the drift detector. */
  drift: DriftInfo
  serverTime: string
}

// ---------- the 03:14 simulation ----------
// 24 real seconds = 4 simulated minutes (03:12 → 03:16). Press 12 heats up on an
// ease-in curve and crosses its 80 °C limit at about 03:14.
const SIM_SECONDS = 24
const SIM_SPEED = 10
const SIM_START = 3 * 3600 + 12 * 60
const SIM_MACHINE = 'P12'

/** Doombots the forge builds per machine-hour: turns downtime into lost output. */
export const DOOMBOTS_PER_HOUR = 12

const round1 = (n: number) => Math.round(n * 10) / 10

function simReading(seconds: number, baseTemp: number, baseVib: number) {
  const f = Math.min(1, Math.max(0, seconds) / SIM_SECONDS) ** 1.6
  return { machine_id: SIM_MACHINE, temperature: round1(baseTemp + (96 - baseTemp) * f), vibration: round1(baseVib + (8.2 - baseVib) * f) }
}

function simClock(seconds: number) {
  const total = SIM_START + Math.round(Math.min(seconds, SIM_SECONDS + 6) * SIM_SPEED)
  const hh = String(Math.floor(total / 3600)).padStart(2, '0')
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
  const ss = String(total % 60).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

// ---------- limits and the activity log ----------
export async function getLimits(): Promise<LimitRow[]> {
  return query<LimitRow>(`select kind, temperature, vibration, updated_by, updated_at from limits
     order by array_position(array['press','welder','conveyor','robot','cnc'], kind), kind`)
}

async function limitsByKind(): Promise<Record<string, Limits>> {
  const rows = await getLimits()
  return Object.fromEntries(rows.map(r => [r.kind, { temperature: r.temperature, vibration: r.vibration }]))
}

async function logEvent(kind: string, actor: string, message: string, machineId: string | null = null) {
  await query(`insert into events (kind, actor, message, machine_id) values ($1, $2, $3, $4)`, [kind, actor, message, machineId])
}

/** Raise an alert for a machine unless it already has one in progress. Logs it when raised. */
async function raiseAlert(machine: { id: string; name: string }, alert: ReturnType<typeof checkReading>[number]) {
  const inserted = await query<{ id: number }>(
    `insert into alerts (machine_id, metric, value, limit_value, action)
     select $1, $2, $3, $4, $5
     where not exists (select 1 from alerts where machine_id = $1 and status <> 'resolved')
     returning id`,
    [machine.id, alert.metric, alert.value, alert.limit, alert.action],
  )
  if (inserted.length) {
    const unit = alert.metric === 'temperature' ? '°C' : 'mm/s'
    await logEvent('alert', 'AEGIS', `${machine.name}: ${alert.metric} ${alert.value} ${unit}, limit ${alert.limit}`, machine.id)
  }
}

/**
 * Re-check every machine that isn't in repair against the current limits.
 * Runs after limits change or a repair closes, so a stricter limit takes effect on every screen at once.
 */
async function refreshStatuses() {
  const limits = await limitsByKind()
  const machines = await query<Machine>(`select id, name, line, kind, status, temperature, vibration from machines where status <> 'repair'`)
  for (const m of machines) {
    const l = limits[m.kind] ?? LIMITS
    const reading = { machine_id: m.id, temperature: m.temperature, vibration: m.vibration }
    const status = statusFor(reading, l)
    if (status !== m.status) await query(`update machines set status = $2, updated_at = now() where id = $1`, [m.id, status])
    const [alert] = checkReading(reading, l)
    if (alert) {
      await raiseAlert(m, alert)
    } else {
      // Back within limits and nobody has picked the alert up yet: close it.
      const cleared = await query<{ id: number }>(
        `update alerts set status = 'resolved' where machine_id = $1 and status = 'open' returning id`,
        [m.id],
      )
      if (cleared.length) await logEvent('repair_closed', 'AEGIS', `${m.name} is back within limits`, m.id)
    }
  }
}

/** Advance the simulation by one step. Only one request per ~second wins the update. */
async function tick() {
  const won = await query<{ started_at: Date }>(
    `update sim_state set last_tick = now()
     where id = 1 and running and last_tick < now() - interval '800 milliseconds'
     returning started_at`,
  )
  if (!won.length) return
  const seconds = (Date.now() - new Date(won[0].started_at).getTime()) / 1000

  const [machine] = await query<{ name: string; kind: string; status: Status; base_temperature: number; base_vibration: number }>(
    `select name, kind, status, base_temperature, base_vibration from machines where id = $1`,
    [SIM_MACHINE],
  )
  if (!machine || machine.status === 'repair') {
    await query(`update sim_state set running = false where id = 1`)
    return
  }

  const limits = (await limitsByKind())[machine.kind] ?? LIMITS
  const reading = simReading(seconds, machine.base_temperature, machine.base_vibration)
  await query(
    `update machines set temperature = $2, vibration = $3, status = $4, updated_at = now() where id = $1`,
    [SIM_MACHINE, reading.temperature, reading.vibration, statusFor(reading, limits)],
  )
  await query(
    `insert into readings (machine_id, ts, temperature, vibration, simulated) values ($1, now(), $2, $3, true)`,
    [SIM_MACHINE, reading.temperature, reading.vibration],
  )

  const [alert] = checkReading(reading, limits)
  if (alert) await raiseAlert({ id: SIM_MACHINE, name: machine.name }, alert)

  if (seconds > SIM_SECONDS + 6) await query(`update sim_state set running = false where id = 1`)
}

// ---------- Day 2: the drift detector ----------
let schemaReady: Promise<unknown> | null = null
/** Databases seeded before Day 2 don't have the detector switch yet: add it once. */
function ensureDetectorColumn() {
  schemaReady ??= query(`alter table sim_state add column if not exists detector boolean not null default false`).catch(err => {
    schemaReady = null
    throw err
  })
  return schemaReady
}

export async function setDetector(on: boolean, by: string) {
  await ensureDetectorColumn()
  await query(`update sim_state set detector = $1 where id = 1`, [on])
  await logEvent('detector', by, on ? 'switched the drift detector on: z above 3, three readings in a row' : 'switched the drift detector off')
  invalidate()
}

// Each machine's normal (its real history, not the simulation) changes only when the forge is reseeded.
const HISTORY_TTL_MS = 60_000
let historyCache: { at: number; value: Promise<Map<string, number[]>> } | null = null
function normalHistory() {
  if (historyCache && Date.now() - historyCache.at < HISTORY_TTL_MS) return historyCache.value
  const value = query<{ machine_id: string; temps: number[] }>(
    `select machine_id, array_agg(temperature order by ts) as temps from readings where not simulated group by machine_id`,
  ).then(rows => new Map(rows.map(r => [r.machine_id, r.temps])))
  historyCache = { at: Date.now(), value }
  return value
}

/** Score every machine's last three readings against its own normal; log the first flag per machine. */
async function getDrift(machines: Machine[], at: (iso: string) => string | null): Promise<DriftInfo> {
  await ensureDetectorColumn()
  const [flag] = await query<{ detector: boolean }>(`select detector from sim_state where id = 1`)
  if (!flag?.detector) return { enabled: false, z: {}, warnings: [] }

  const [history, recent] = await Promise.all([
    normalHistory(),
    query<{ machine_id: string; temps: number[] }>(
      `select machine_id, array_agg(temperature order by ts) as temps
       from (select machine_id, ts, temperature, row_number() over (partition by machine_id order by ts desc) as rn from readings) r
       where rn <= 3 group by machine_id`,
    ),
  ])
  const recentBy = new Map(recent.map(r => [r.machine_id, r.temps]))
  const z: Record<string, number> = {}
  for (const m of machines) {
    if (m.status === 'repair') continue
    const d = detectDrift(history.get(m.id) ?? [], recentBy.get(m.id) ?? [])
    z[m.id] = d.z
    if (d.drifting) {
      const message = `flagged ${m.name} drifting: z ${d.z} at ${m.temperature.toFixed(1)} °C, normal is ${d.baseline.mean.toFixed(1)} °C`
      await query(
        `insert into events (kind, actor, message, machine_id) select 'early_warning', 'AEGIS', $2, $1
         where not exists (select 1 from events where kind = 'early_warning' and machine_id = $1
           and at > coalesce((select max(at) from events where kind = 'repair_closed' and machine_id = $1), 'epoch'))`,
        [m.id, message],
      )
    }
  }

  // Only warnings since the machine was last fixed count.
  const flagged = await query<{ machine_id: string; at: string }>(
    `select e.machine_id, min(e.at) as at from events e
     where e.kind = 'early_warning'
       and e.at > coalesce((select max(at) from events c where c.kind = 'repair_closed' and c.machine_id = e.machine_id), 'epoch')
     group by e.machine_id`,
  )
  const warnings = flagged.flatMap(f => {
    const m = machines.find(x => x.id === f.machine_id)
    if (!m || m.status === 'repair') return []
    const normal = history.get(m.id) ?? []
    return [{
      machine_id: m.id,
      name: m.name,
      z: z[m.id] ?? 0,
      temperature: m.temperature,
      normal: Math.round((normal.reduce((s, x) => s + x, 0) / Math.max(1, normal.length)) * 10) / 10,
      flagged_at: f.at,
      flagged_clock: at(f.at),
    }]
  })
  return { enabled: true, z, warnings }
}

// ---------- reads ----------
export async function getMachines(): Promise<Machine[]> {
  const rows = await query<Machine>(
    `select id, name, line, kind, status, temperature, vibration from machines order by line, id`,
  )
  // Live values come from the sensor engine (npm run engine).
  return rows
}

export async function getOpenAlerts(): Promise<Alert[]> {
  return query<Alert>(
    `select a.*, m.name as machine_name from alerts a join machines m on m.id = a.machine_id
     where a.status <> 'resolved' order by a.created_at desc`,
  )
}

export async function getActiveJobs(): Promise<Job[]> {
  return query<Job>(
    `select j.id, j.machine_id, m.name as machine_name, j.alert_id, j.status, j.started_by, j.started_at
     from jobs j join machines m on m.id = j.machine_id
     where j.status = 'in_progress' order by j.started_at desc`,
  )
}

/** Line 7 KPIs over the last 30 days, the same definitions as the Mission 02 slides. */
export async function getKpis(line = 7, windowDays = 30): Promise<Kpis> {
  const downtime = await query<{ machine_id: string; name: string; hours: number; events: number }>(
    `select m.id as machine_id, m.name, coalesce(sum(d.hours), 0)::float as hours, count(d.id)::int as events
     from machines m left join downtime d on d.machine_id = m.id and d.started_at > now() - make_interval(days => $2)
     where m.line = $1 group by m.id, m.name order by hours desc`,
    [line, windowDays],
  )
  const planned = downtime.length * windowDays * 24
  const down = downtime.reduce((s, d) => s + d.hours, 0)
  const failures = Math.max(1, downtime.reduce((s, d) => s + d.events, 0))
  const availability = round1((1 - down / planned) * 100)
  const mtbf = Math.round((planned - down) / failures)
  const mttr = round1(down / failures)

  return {
    line,
    windowDays,
    downtime: downtime.map(({ machine_id, name, hours }) => ({ machine_id, name, hours: round1(hours) })),
    tiles: [
      { label: 'Availability', value: availability, unit: '%', target: 99, better: 'higher', onTarget: availability >= 99, note: 'uptime ÷ planned time' },
      { label: 'MTBF', value: mtbf, unit: 'h', target: 400, better: 'higher', onTarget: mtbf >= 400, note: 'hours between failures' },
      { label: 'MTTR', value: mttr, unit: 'h', target: 4, better: 'lower', onTarget: mttr <= 4, note: 'hours per repair' },
      { label: 'Prediction lead time', value: 0, unit: 'h', target: 24, better: 'higher', onTarget: false, note: 'arrives on Day 2' },
    ],
  }
}

async function getSimRow() {
  const [s] = await query<{ running: boolean; started_at: Date | null }>(`select running, started_at from sim_state where id = 1`)
  return s ?? { running: false, started_at: null }
}

/** A machine's failure history: the last 30 days, and its three most recent repairs. */
export async function getHistory(machineId: string): Promise<History> {
  const [totals] = await query<{ failures: number; hours: number }>(
    `select count(*)::int as failures, coalesce(sum(hours), 0)::float as hours
     from downtime where machine_id = $1 and started_at > now() - interval '30 days'`,
    [machineId],
  )
  const recent = await query<HistoryEntry>(
    `select started_at as at, hours, cause, fixed_by from downtime
     where machine_id = $1 order by started_at desc limit 3`,
    [machineId],
  )
  return { failures30d: totals.failures, hours30d: round1(totals.hours), recent: recent.map(r => ({ ...r, hours: round1(r.hours) })) }
}

async function buildState(): Promise<ForgeState> {
  await tick()
  const [machines, alerts, jobs, kpis, simRow, limits] = await Promise.all([
    getMachines(), getOpenAlerts(), getActiveJobs(), getKpis(), getSimRow(), limitsByKind(),
  ])
  const focus = Array.from(new Set([...alerts.map(a => a.machine_id), ...jobs.map(j => j.machine_id)]))
  const history = Object.fromEntries(await Promise.all(focus.map(async id => [id, await getHistory(id)] as const)))
  // While the scenario runs, every time on screen is simulation time, so the story stays consistent.
  const startedAt = simRow.started_at ? new Date(simRow.started_at).getTime() : null
  const at = (iso: string) => (startedAt ? simClock((new Date(iso).getTime() - startedAt) / 1000) : null)
  const drift = await getDrift(machines, at)
  return {
    machines,
    alerts: alerts.map(a => ({ ...a, raised_clock: at(a.created_at) })),
    jobs: jobs.map(j => ({ ...j, started_clock: at(j.started_at) })),
    kpis,
    sim: { running: simRow.running, clock: startedAt ? simClock((Date.now() - startedAt) / 1000) : null },
    history,
    limits,
    drift,
    serverTime: new Date().toISOString(),
  }
}

// One shared snapshot per ~0.7 s: a room full of phones polling every second
// costs the database one set of queries, not one per phone.
const STATE_TTL_MS = 700
let snapshot: { at: number; value: Promise<ForgeState> } | null = null

export function getState(): Promise<ForgeState> {
  const now = Date.now()
  if (snapshot && now - snapshot.at < STATE_TTL_MS) return snapshot.value
  const value = buildState().catch(err => {
    snapshot = null
    throw err
  })
  snapshot = { at: now, value }
  return value
}

/** Drop the cached snapshots after any write, so every screen sees the change at once. */
function invalidate() {
  snapshot = null
  commandSnapshot = null
}

// ---------- Doom's command view ----------
export type Verdict = { word: 'OK' | 'AT RISK' | 'IN HAND'; status: 'running' | 'critical' | 'repair'; detail: string }

export type CommandView = {
  verdict: Verdict
  forge: { availability: number; target: number; downtimeHours: number; doombotsLost: number; failures: number; machines: number; running: number }
  lines: { line: number; availability: number; worst: Status; machines: { id: string; name: string; status: Status }[] }[]
  watchlist: { id: string; name: string; line: number; status: Status; temperature: number; vibration: number; limit: Limits; failures30d: number; risk: number }[]
  events: { id: number; at: string; clock: string | null; kind: string; actor: string; message: string }[]
  crew: { name: string; role: string; job: string | null; closedToday: number }[]
  limits: LimitRow[]
  sim: SimInfo
}

const CREW = [
  { name: 'Asha', role: 'Maintenance engineer' },
  { name: 'Kiran', role: 'Maintenance engineer' },
  { name: 'Meera', role: 'Maintenance engineer' },
  { name: 'Joel', role: 'Maintenance engineer' },
  { name: 'Ravi', role: 'Shift supervisor' },
]

const SEVERITY: Record<Status, number> = { running: 0, warning: 1, repair: 2, critical: 3 }

function verdictFor(state: ForgeState): Verdict {
  const open = state.alerts.find(a => a.status === 'open')
  if (open) return { word: 'AT RISK', status: 'critical', detail: `${open.machine_name} needs attention now` }
  const job = state.jobs[0]
  if (job) return { word: 'IN HAND', status: 'repair', detail: `${job.started_by} is repairing ${job.machine_name}` }
  const running = state.machines.filter(m => m.status === 'running').length
  return { word: 'OK', status: 'running', detail: `${running} of ${state.machines.length} machines running` }
}

async function buildCommand(): Promise<CommandView> {
  const state = await getState()
  const windowDays = 30

  const [perMachine, events, closedToday, limits, simRow] = await Promise.all([
    query<{ machine_id: string; hours: number; failures: number }>(
      `select machine_id, coalesce(sum(hours), 0)::float as hours, count(*)::int as failures
       from downtime where started_at > now() - make_interval(days => $1) group by machine_id`,
      [windowDays],
    ),
    query<{ id: number; at: string; kind: string; actor: string; message: string }>(
      `select id, at, kind, actor, message from events order by at desc, id desc limit 12`,
    ),
    query<{ actor: string; n: number }>(
      `select actor, count(*)::int as n from events where kind = 'repair_closed' and at > date_trunc('day', now()) group by actor`,
    ),
    getLimits(),
    getSimRow(),
  ])

  const byMachine = new Map(perMachine.map(r => [r.machine_id, r]))
  const plannedPerMachine = windowDays * 24
  const downtimeHours = round1(perMachine.reduce((s, r) => s + r.hours, 0))
  const failures = perMachine.reduce((s, r) => s + r.failures, 0)
  const availability = round1((1 - downtimeHours / (state.machines.length * plannedPerMachine)) * 100)

  const lineNumbers = Array.from(new Set(state.machines.map(m => m.line))).sort((a, b) => a - b)
  const lines = lineNumbers.map(line => {
    const ms = state.machines.filter(m => m.line === line)
    const down = ms.reduce((s, m) => s + (byMachine.get(m.id)?.hours ?? 0), 0)
    const worst = ms.reduce<Status>((w, m) => (SEVERITY[m.status] > SEVERITY[w] ? m.status : w), 'running')
    return {
      line,
      availability: round1((1 - down / (ms.length * plannedPerMachine)) * 100),
      worst,
      machines: ms.map(m => ({ id: m.id, name: m.name, status: m.status })),
    }
  })

  // Risk: how close a machine runs to its limits (70%) plus how often it has failed lately (30%).
  const watchlist = state.machines
    .map(m => {
      const limit = state.limits[m.kind] ?? LIMITS
      const failures30d = byMachine.get(m.id)?.failures ?? 0
      const load = loadFactor({ machine_id: m.id, temperature: m.temperature, vibration: m.vibration }, limit)
      const risk = Math.round(Math.min(1, load * 0.7 + Math.min(failures30d / 10, 1) * 0.3) * 100)
      return { id: m.id, name: m.name, line: m.line, status: m.status, temperature: m.temperature, vibration: m.vibration, limit, failures30d, risk }
    })
    .sort((a, b) => b.risk - a.risk)
    .slice(0, 5)

  const startedAt = simRow.started_at ? new Date(simRow.started_at).getTime() : null
  const closed = new Map(closedToday.map(r => [r.actor, r.n]))
  const crew = CREW.map(c => {
    const job = state.jobs.find(j => j.started_by === c.name)
    return { ...c, job: job ? `Repairing ${job.machine_name}` : null, closedToday: closed.get(c.name) ?? 0 }
  })

  return {
    verdict: verdictFor(state),
    forge: {
      availability,
      target: 99,
      downtimeHours,
      doombotsLost: Math.round(downtimeHours * DOOMBOTS_PER_HOUR),
      failures,
      machines: state.machines.length,
      running: state.machines.filter(m => m.status === 'running').length,
    },
    lines,
    watchlist,
    events: events.map(e => ({
      ...e,
      clock: startedAt && new Date(e.at).getTime() >= startedAt ? simClock((new Date(e.at).getTime() - startedAt) / 1000) : null,
    })),
    crew,
    limits,
    sim: state.sim,
  }
}

let commandSnapshot: { at: number; value: Promise<CommandView> } | null = null

export function getCommand(): Promise<CommandView> {
  const now = Date.now()
  if (commandSnapshot && now - commandSnapshot.at < STATE_TTL_MS) return commandSnapshot.value
  const value = buildCommand().catch(err => {
    commandSnapshot = null
    throw err
  })
  commandSnapshot = { at: now, value }
  return value
}

// ---------- writes ----------
const KIND_LABEL: Record<string, string> = { press: 'Press', conveyor: 'Conveyor', welder: 'Welder', robot: 'Robot arm', cnc: 'CNC' }

/** Change one machine type's limits. The new rule applies to every machine immediately. */
export async function setLimits(kind: string, limits: Limits, by: string) {
  const rows = await query<{ kind: string }>(
    `update limits set temperature = $2, vibration = $3, updated_by = $4, updated_at = now() where kind = $1 returning kind`,
    [kind, limits.temperature, limits.vibration, by],
  )
  if (!rows.length) return false
  await logEvent('limit_changed', by, `${KIND_LABEL[kind] ?? kind} limits set to ${limits.temperature} °C · ${limits.vibration} mm/s`)
  await refreshStatuses()
  invalidate()
  return true
}

export async function resetDemo() {
  await query(`update limits set temperature = $1, vibration = $2, updated_by = 'AEGIS', updated_at = now()`, [LIMITS.temperature, LIMITS.vibration])
  await query(`update machines set temperature = base_temperature, vibration = base_vibration, status = 'running', updated_at = now()`)
  await query(`delete from jobs`)
  await query(`delete from alerts`)
  await query(`delete from events`)
  await query(`delete from readings where simulated`)
  await query(`update sim_state set running = false, started_at = null, last_tick = 'epoch' where id = 1`)
  invalidate()
}

export async function startSimulation() {
  await resetDemo()
  await query(`update sim_state set running = true, started_at = now(), last_tick = 'epoch' where id = 1`)
  await logEvent('simulation', 'AEGIS', 'Simulation started: Line 7, 03:12')
  invalidate()
}

/** Asha taps "Start repair": one job, the alert acknowledged, the machine marked in repair. */
export async function startRepair(machineId: string, startedBy: string) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const existing = await client.query(`select id from jobs where machine_id = $1 and status = 'in_progress'`, [machineId])
    if (existing.rows.length) {
      await client.query('commit')
      return { jobId: existing.rows[0].id as number, created: false }
    }
    const alert = await client.query(`select id from alerts where machine_id = $1 and status = 'open' order by created_at desc limit 1`, [machineId])
    const alertId = (alert.rows[0]?.id as number | undefined) ?? null
    const job = await client.query(
      `insert into jobs (machine_id, alert_id, started_by) values ($1, $2, $3) returning id`,
      [machineId, alertId, startedBy],
    )
    if (alertId) await client.query(`update alerts set status = 'acknowledged', acknowledged_by = $2 where id = $1`, [alertId, startedBy])
    const machine = await client.query(`update machines set status = 'repair', updated_at = now() where id = $1 returning name`, [machineId])
    // A repair on the simulated press ends the scenario: it must not keep heating once it is fixed.
    if (machineId === SIM_MACHINE) await client.query(`update sim_state set running = false where id = 1`)
    await client.query(
      `insert into events (kind, actor, message, machine_id) values ('repair_started', $1, $2, $3)`,
      [startedBy, `started repairing ${machine.rows[0]?.name ?? machineId}`, machineId],
    )
    await client.query('commit')
    invalidate()
    return { jobId: job.rows[0].id as number, created: true }
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
}

/** Repair finished: the machine cools back to normal and its alerts are resolved. */
export async function closeRepair(jobId: number) {
  const [job] = await query<{ machine_id: string; started_by: string }>(
    `update jobs set status = 'done', closed_at = now() where id = $1 and status = 'in_progress' returning machine_id, started_by`,
    [jobId],
  )
  if (!job) return false
  const [machine] = await query<{ name: string }>(
    `update machines set status = 'running', temperature = base_temperature, vibration = base_vibration, updated_at = now() where id = $1 returning name`,
    [job.machine_id],
  )
  await query(`update alerts set status = 'resolved' where machine_id = $1 and status <> 'resolved'`, [job.machine_id])
  await query(`delete from readings where simulated and machine_id = $1`, [job.machine_id])
  await logEvent('repair_closed', job.started_by, `fixed ${machine?.name ?? job.machine_id}`, job.machine_id)
  // If the limits are stricter than the machine's normal running point, it alerts again straight away.
  await refreshStatuses()
  invalidate()
  return true
}
