// Switch the engine's scenario:  npm run scenario -- drift | spike | swap | dropout | normal | reset
//   reset = everything back to the start of the day (alerts, jobs, AI history, learned thresholds).
import pg from 'pg'

const name = process.argv[2] ?? 'normal'
const allowed = ['normal', 'drift', 'spike', 'swap', 'dropout', 'reset']
if (!allowed.includes(name)) {
  console.error(`Unknown scenario "${name}". Use one of: ${allowed.join(', ')}`)
  process.exit(1)
}
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? 'postgres://aegis:aegis@localhost:5432/aegis' })
await db.connect()
if (name === 'reset') {
  await db.query("update limits set temperature = 80, vibration = 7, updated_by = 'AEGIS', updated_at = now()")
  await db.query("update machines set temperature = base_temperature, vibration = base_vibration, status = 'running'")
  await db.query('delete from ai_actions'); await db.query('delete from insights'); await db.query('delete from ai_calls')
  await db.query('delete from jobs'); await db.query('delete from alerts'); await db.query('delete from events')
  await db.query("delete from readings where source = 'engine'")
  await db.query("update thresholds set z = 3, updated_by = 'AEGIS', updated_at = now()")
  await db.query("update engine_state set scenario = 'normal', started_at = now() where id = 1")
} else {
  await db.query('update engine_state set scenario = $1, started_at = now() where id = 1', [name])
  await db.query("insert into events (kind, actor, message) values ('simulation', 'Engine', $1)", [`Scenario: ${name}`])
}
console.log(`✓ scenario: ${name}`)
await db.end()
