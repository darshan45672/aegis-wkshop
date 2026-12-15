// Creates the AEGIS schema and fills it with a realistic Doombot forge:
// 8 lines × 5 machines, 24 h of sensor readings, and 30 days of downtime history.
// Press 12 on Line 7 runs warm. Safe to re-run: it rebuilds everything from scratch.
import pg from 'pg'

const url = process.env.DATABASE_URL ?? 'postgres://aegis:aegis@localhost:5432/aegis'
const db = new pg.Client({ connectionString: url })

// Deterministic randomness, so every team gets the same forge.
let seed = 1337
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const between = (a, b) => a + (b - a) * rand()
const round1 = n => Math.round(n * 10) / 10

const SCHEMA = `
drop table if exists ai_actions, insights, ai_calls, kg_edges, kg_nodes, thresholds, engine_state, events, limits, jobs, alerts, readings, downtime, sim_state, machines cascade;

create table machines (
  id               text primary key,
  name             text not null,
  line             int  not null,
  kind             text not null,
  status           text not null default 'running',  -- running | warning | critical | repair
  temperature      real not null,
  vibration        real not null,
  base_temperature real not null,
  base_vibration   real not null,
  updated_at       timestamptz not null default now()
);

create table readings (
  id          bigserial primary key,
  machine_id  text not null references machines(id),
  ts          timestamptz not null,
  temperature real not null,
  vibration   real not null,
  simulated   boolean not null default false,
  source      text not null default 'history'   -- history (seeded normal) | engine (live, Day 2)
);
create index readings_machine_ts on readings (machine_id, ts desc);

create table downtime (
  id         serial primary key,
  machine_id text not null references machines(id),
  started_at timestamptz not null,
  hours      real not null,
  cause      text not null,
  fixed_by   text not null
);

create table alerts (
  id              serial primary key,
  machine_id      text not null references machines(id),
  metric          text not null,
  value           real not null,
  limit_value     real not null,
  action          text not null,
  status          text not null default 'open',     -- open | acknowledged | resolved
  created_at      timestamptz not null default now(),
  acknowledged_by text
);

create table jobs (
  id         serial primary key,
  machine_id text not null references machines(id),
  alert_id   int references alerts(id),
  status     text not null default 'in_progress',   -- in_progress | done
  started_by text not null,
  started_at timestamptz not null default now(),
  closed_at  timestamptz
);

create table sim_state (
  id         int primary key default 1,
  running    boolean not null default false,
  started_at timestamptz,
  last_tick  timestamptz not null default 'epoch',
  detector   boolean not null default false   -- Day 2: the drift detector, switched on in Mission 09
);
insert into sim_state (id) values (1);

-- Alert limits per machine type. Engineers change these from the command view.
create table limits (
  kind        text primary key,
  temperature real not null,
  vibration   real not null,
  updated_by  text not null default 'AEGIS',
  updated_at  timestamptz not null default now()
);
insert into limits (kind, temperature, vibration) values
  ('press', 80, 7), ('conveyor', 80, 7), ('welder', 80, 7), ('robot', 80, 7), ('cnc', 80, 7);

-- The activity log: who did what, and when.
create table events (
  id         serial primary key,
  at         timestamptz not null default now(),
  kind       text not null,          -- alert | repair_started | repair_closed | limit_changed | simulation | detector | early_warning
  machine_id text references machines(id),
  actor      text not null,
  message    text not null
);

-- ===== Day 2 =====
-- The sensor engine (npm run engine) and its current scenario (npm run scenario -- drift).
create table engine_state (
  id         int primary key default 1,
  scenario   text not null default 'normal',   -- normal | drift | spike | swap | dropout
  started_at timestamptz not null default now(),
  last_tick  timestamptz
);
insert into engine_state (id) values (1);

-- Self-learning: each machine's alarm level (z), moved by engineer feedback within 2.5 to 4.
create table thresholds (
  machine_id text primary key references machines(id),
  z          real not null default 3,
  updated_by text not null default 'AEGIS',
  updated_at timestamptz not null default now()
);

-- The knowledge graph: things, and the links between them.
create table kg_nodes (
  id    text primary key,          -- m:P12, part:B-7, batch:2291 ...
  kind  text not null,             -- machine | part | batch | supplier | site | spec | service
  label text not null
);
create table kg_edges (
  id  serial primary key,
  src text not null references kg_nodes(id),
  rel text not null,               -- HAS_PART | FROM_BATCH | FAILED_AT | SUPPLIED_BY | LAST_SERVICE | SPEC
  dst text not null references kg_nodes(id)
);

-- The AI harness: every Gemini call is logged (evaluation and monitoring).
create table ai_calls (
  id         serial primary key,
  at         timestamptz not null default now(),
  machine_id text,
  model      text not null,
  status     text not null,        -- ok | fallback | rejected
  latency_ms int,
  input      jsonb,
  output     jsonb,
  error      text
);

-- What the AI concluded, and what the engineer said about it (the learning signal).
create table insights (
  id             serial primary key,
  at             timestamptz not null default now(),
  machine_id     text not null references machines(id),
  severity       text not null,    -- watch | warning | critical
  summary        text not null,
  why            text not null,
  recommendation text not null,
  at_risk        text[] not null default '{}',
  source         text not null,    -- gemini | fallback
  z              real,
  feedback       text,             -- real | false
  feedback_by    text
);

-- What the agent did or proposed, checked against its charter.
create table ai_actions (
  id         serial primary key,
  at         timestamptz not null default now(),
  machine_id text not null references machines(id),
  insight_id int references insights(id),
  kind       text not null,        -- draft_repair_job | reserve_part | notify_engineer | slow_machine | change_limit ...
  status     text not null,        -- done | pending | approved | rejected | blocked
  reason     text not null,
  decided_by text
);
`

// Line 7 matches the slides. Every other line gets one of each kind.
const LINE7 = [
  ['P12', 'Press 12', 'press', 71.8, 4.6],
  ['P09', 'Press 9', 'press', 61.2, 2.1],
  ['C03', 'Conveyor 3', 'conveyor', 48.5, 1.8],
  ['W05', 'Welder 5', 'welder', 66.4, 2.6],
  ['R02', 'Robot arm 2', 'robot', 52.3, 1.4],
]
const KINDS = [['P', 'Press', 'press'], ['C', 'Conveyor', 'conveyor'], ['W', 'Welder', 'welder'], ['R', 'Robot arm', 'robot'], ['N', 'CNC', 'cnc']]
const BASE = { press: [56, 66, 2.0, 3.2], conveyor: [42, 52, 1.2, 2.2], welder: [58, 68, 1.8, 2.8], robot: [45, 55, 1.0, 1.8], cnc: [50, 60, 1.6, 2.6] }

function buildMachines() {
  const used = new Set(LINE7.map(m => m[0]))
  const counters = { P: 0, C: 0, W: 0, R: 0, N: 0 }
  const next = p => { let id; do { id = `${p}${String(++counters[p]).padStart(2, '0')}` } while (used.has(id)); used.add(id); return id }
  const machines = []
  for (let line = 1; line <= 8; line++) {
    if (line === 7) {
      for (const [id, name, kind, t, v] of LINE7) machines.push({ id, name, line, kind, t, v })
      continue
    }
    for (const [p, label, kind] of KINDS) {
      const id = next(p)
      const [t0, t1, v0, v1] = BASE[kind]
      machines.push({ id, name: `${label} ${Number(id.slice(1))}`, line, kind, t: round1(between(t0, t1)), v: round1(between(v0, v1)) })
    }
  }
  return machines
}

// Line 7 downtime over 30 days, chosen to match the Mission 02 dashboard slide:
// 51 h across 15 failures → availability 98.6%, MTTR 3.4 h, Press 12 = 61% of the downtime.
// Who fixed past breakdowns, and why they happened. Press 12 keeps cooking its bearing.
const ENGINEERS = ['Asha', 'Kiran', 'Meera', 'Joel']
const CAUSES = ['Bearing overheated', 'Hydraulic leak', 'Sensor fault', 'Belt wear', 'Motor trip']
const causeFor = id => (id === 'P12' && rand() < 0.8 ? 'Bearing overheated' : CAUSES[Math.floor(rand() * CAUSES.length)])

const LINE7_DOWNTIME = { P12: [9, 31], C03: [2, 8], W05: [2, 6], P09: [1, 4], R02: [1, 2] }

async function main() {
  await db.connect()
  await db.query(SCHEMA)

  const machines = buildMachines()
  for (const m of machines) {
    await db.query(
      `insert into machines (id, name, line, kind, temperature, vibration, base_temperature, base_vibration)
       values ($1, $2, $3, $4, $5, $6, $5, $6)`,
      [m.id, m.name, m.line, m.kind, m.t, m.v],
    )
  }

  // 24 h of readings every 15 minutes. Press 12 creeps up towards its current warm value.
  const now = Date.now()
  const ids = [], ts = [], temps = [], vibs = []
  for (const m of machines) {
    for (let i = 96; i >= 1; i--) {
      const at = now - i * 15 * 60 * 1000
      const drift = m.id === 'P12' ? -6 * (i / 96) : 0
      ids.push(m.id)
      ts.push(new Date(at).toISOString())
      temps.push(round1(m.t + drift + between(-1.5, 1.5)))
      vibs.push(round1(Math.max(0.3, m.v + (m.id === 'P12' ? -1.2 * (i / 96) : 0) + between(-0.3, 0.3))))
    }
  }
  await db.query(
    `insert into readings (machine_id, ts, temperature, vibration)
     select * from unnest($1::text[], $2::timestamptz[], $3::real[], $4::real[])`,
    [ids, ts, temps, vibs],
  )

  // 30 days of downtime: Line 7 fixed to the story, other lines light and random.
  const day = 24 * 3600 * 1000
  // Split a machine's total downtime across its events so the parts add up exactly.
  const spread = (machineId, events, totalHours) => {
    const weights = Array.from({ length: events }, () => between(0.6, 1.4))
    const sum = weights.reduce((a, b) => a + b, 0)
    const hours = weights.map(w => round1((w / sum) * totalHours))
    hours[events - 1] = round1(totalHours - hours.slice(0, -1).reduce((a, b) => a + b, 0))
    return hours.map(h => [machineId, new Date(now - between(1, 30) * day).toISOString(), h, causeFor(machineId), ENGINEERS[Math.floor(rand() * ENGINEERS.length)]])
  }
  const rows = []
  for (const [id, [events, hours]] of Object.entries(LINE7_DOWNTIME)) rows.push(...spread(id, events, hours))
  for (const m of machines.filter(m => m.line !== 7)) {
    const events = Math.floor(between(0, 3))
    if (events) rows.push(...spread(m.id, events, round1(between(1, 8))))
  }
  for (const [id, at, hours, cause, fixedBy] of rows) {
    await db.query('insert into downtime (machine_id, started_at, hours, cause, fixed_by) values ($1, $2, $3, $4, $5)', [id, at, hours, cause, fixedBy])
  }

  // ---- Day 2: thresholds and the knowledge graph ----
  for (const m of machines) await db.query('insert into thresholds (machine_id) values ($1)', [m.id])
  const nodes = [
    ...machines.filter(m => m.line === 7).map(m => [`m:${m.id}`, 'machine', m.name]),
    ['m:P03', 'machine', 'Press 3'], ['m:P07', 'machine', 'Press 7'],
    ['part:B-7', 'part', 'Bearing B-7'], ['part:B-4', 'part', 'Bearing B-4'], ['part:M-2', 'part', 'Motor M-2'], ['part:B-9', 'part', 'Bearing B-9'],
    ['batch:2291', 'batch', 'Batch 2291'], ['batch:1840', 'batch', 'Batch 1840'],
    ['supplier:kord', 'supplier', 'Kord Bearings'],
    ['site:forge2', 'site', 'Forge 2 · 3 early failures'],
    ['spec:grease30', 'spec', 'Grease every 30 days'],
    ['service:p12', 'service', 'Last greased 41 days ago'],
    ['service:p09', 'service', 'Last greased 12 days ago'],
  ]
  for (const n of nodes) await db.query('insert into kg_nodes (id, kind, label) values ($1, $2, $3)', n)
  const edges = [
    ['m:P12', 'HAS_PART', 'part:B-7'], ['part:B-7', 'FROM_BATCH', 'batch:2291'], ['batch:2291', 'FAILED_AT', 'site:forge2'],
    ['batch:2291', 'SUPPLIED_BY', 'supplier:kord'], ['m:P09', 'HAS_PART', 'part:B-9'], ['part:B-9', 'FROM_BATCH', 'batch:2291'],
    ['m:P12', 'LAST_SERVICE', 'service:p12'], ['service:p12', 'SPEC', 'spec:grease30'],
    ['m:P09', 'LAST_SERVICE', 'service:p09'], ['m:W05', 'HAS_PART', 'part:M-2'],
    ['m:C03', 'HAS_PART', 'part:B-4'], ['part:B-4', 'FROM_BATCH', 'batch:1840'], ['m:P03', 'HAS_PART', 'part:B-4'],
  ]
  for (const e of edges) await db.query('insert into kg_edges (src, rel, dst) values ($1, $2, $3)', e)

  console.log(`✓ seeded ${machines.length} machines, ${ids.length} readings, ${rows.length} downtime events`)
  await db.end()
}

main().catch(async err => {
  console.error('✗ seed failed:', err.message)
  if (err.code === 'ECONNREFUSED') console.error('  Is the database running? Try:  npm run db:up')
  await db.end().catch(() => {})
  process.exit(1)
})
