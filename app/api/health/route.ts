import { connection } from 'next/server'
import { pool } from '@/lib/db'

// GET /api/health: the watchtower. Is AEGIS itself healthy?
export async function GET() {
  await connection()
  const started = performance.now()
  try {
    await pool.query('select 1')
    const dbMs = Math.round(performance.now() - started)
    return Response.json(
      {
        status: 'ok',
        database: { status: 'ok', latencyMs: dbMs, connections: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount },
        uptimeSeconds: Math.round(process.uptime()),
        time: new Date().toISOString(),
      },
      { headers: { 'cache-control': 'no-store' } },
    )
  } catch {
    return Response.json(
      { status: 'degraded', database: { status: 'down' }, hint: 'Start the database: npm run db:up', time: new Date().toISOString() },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    )
  }
}
