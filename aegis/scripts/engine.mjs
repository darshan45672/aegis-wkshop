// AEGIS sensor engine (Day 2): pretends to be the forge.
// Every 2 seconds it produces a reading for all 40 machines and writes it to the database,
// the way real sensors would. The dashboards only read; the AI watches the same data.
//
//   npm run engine                       start it (leave it running in its own terminal)
//   npm run scenario -- drift            Press 12's bearing starts to wear (slow climb)
//   npm run scenario -- spike            Press 7 sends one bad reading (a glitch, not a failure)
//   npm run scenario -- swap             Press 3 gets a new sensor that reads 4.5 °C high
//   npm run scenario -- dropout          Conveyor 3 stops sending readings
//   npm run scenario -- normal           everything back to normal
import pg from 'pg'

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://aegis:aegis@localhost:5432/aegis', max: 3 })
const TICK_MS = 2000
const noise = (size) => (Math.random() * 2 - 1) * size
const round1 = (n) => Math.round(n * 10) / 10

// Scenario effects. `s` = seconds since the scenario started.
const DRIFT_SECONDS = 240 // Press 12 crosses 80 °C after about 2.5 minutes
function effect(scenario, s, id) {
  if (scenario === 'drift' && id === 'P12') {
    const f = Math.min(1, s / DRIFT_SECONDS) ** 1.6
    return { dt: 24 * f, dv: 3.6 * f }
  }
  if (scenario === 'spike' && id === 'P07' && s < 2.5) return { dt: 11, dv: 2.5 }
  if (scenario === 'swap' && id === 'P03') return { dt: 4.5, dv: 0 }
  if (scenario === 'dropout' && id === 'C03') return { skip: true }
  return { dt: 0, dv: 0 }
}

// The same status rule the app uses (lib/rules.ts): critical over the limit, warning within 5 °C / 1 mm/s.
function statusFor(t, v, lim) {
  if (t > lim.temperature || v > lim.vibration) return 'critical'
  if (t > lim.temperature - 5 || v > lim.vibration - 1) return 'warning'
  return 'running'
}

let tick = 0
async function step() {
  tick++
  const [{ scenario, started_at }] = (await db.query('select scenario, started_at from engine_state where id = 1')).rows
  const s = (Date.now() - new Date(started_at).getTime()) / 1000
  const limits = Object.fromEntries((await db.query('select kind, temperature, vibration from limits')).rows.map(r => [r.kind, r]))
  const machines = (await db.query('select id, name, kind, status, base_temperature, base_vibration from machines order by id')).rows

  // A repaired Press 12 ends the drift: the new bearing is fine.
  if (scenario === 'drift' && machines.find(m => m.id === 'P12')?.status === 'repair') {
    await db.query("update engine_state set scenario = 'normal', started_at = now() where id = 1")
  }

  const ids = [], temps = [], vibs = []
  for (const m of machines) {
    const e = effect(scenario, s, m.id)
    if (e.skip) continue
    const t = round1(m.base_temperature + noise(0.8) + (m.status === 'repair' ? 0 : e.dt))
    const v = round1(Math.max(0.2, m.base_vibration + noise(0.15) + (m.status === 'repair' ? 0 : e.dv)))
    ids.push(m.id); temps.push(t); vibs.push(v)
    if (m.status === 'repair') continue
    const lim = limits[m.kind] ?? { temperature: 80, vibration: 7 }
    await db.query('update machines set temperature = $2, vibration = $3, status = $4, updated_at = now() where id = $1', [m.id, t, v, statusFor(t, v, lim)])
    // The Day 1 rule still fires: over the limit means an alert (one open alert per machine).
    if (t > lim.temperature || v > lim.vibration) {
      const metric = t > lim.temperature ? 'temperature' : 'vibration'
      const value = metric === 'temperature' ? t : v
      const limit = metric === 'temperature' ? lim.temperature : lim.vibration
      const action = metric === 'temperature' ? 'Inspect the bearing and cooling now' : 'Check mounting and bearing wear now'
      const r = await db.query(
        `insert into alerts (machine_id, metric, value, limit_value, action) select $1, $2, $3, $4, $5
         where not exists (select 1 from alerts where machine_id = $1 and status <> 'resolved') returning id`,
        [m.id, metric, value, limit, action],
      )
      if (r.rowCount) await db.query("insert into events (kind, actor, message, machine_id) values ('alert', 'AEGIS', $1, $2)", [`${m.name}: ${metric} ${value}, limit ${limit}`, m.id])
    }
  }
  await db.query(
    `insert into readings (machine_id, ts, temperature, vibration, source)
     select id, now(), t, v, 'engine' from unnest($1::text[], $2::real[], $3::real[]) as x(id, t, v)`,
    [ids, temps, vibs],
  )
  await db.query('update engine_state set last_tick = now() where id = 1')
  if (tick % 30 === 0) await db.query("delete from readings where source = 'engine' and ts < now() - interval '30 minutes'")

  const p12 = temps[ids.indexOf('P12')]
  process.stdout.write(`\rtick ${tick} · scenario ${scenario.padEnd(7)} · ${ids.length} machines · Press 12 ${p12 ?? '—'} °C   `)
}

console.log('AEGIS engine: 40 machines, one reading every 2 s. Ctrl+C to stop.')
const loop = async () => {
  try { await step() } catch (err) { console.error('\n✗', err.message, err.code === 'ECONNREFUSED' ? '(is the database up? npm run db:up)' : '') }
  setTimeout(loop, TICK_MS)
}
loop()
