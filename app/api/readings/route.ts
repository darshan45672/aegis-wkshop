import { connection } from 'next/server'
import { getSeries } from '@/lib/ai/pipeline'
import { query } from '@/lib/db'
import { vaultError } from '@/lib/http'

// GET /api/readings?machine=P12 : the last 60 live readings for a chart, plus the engine's status.
export async function GET(request: Request) {
  await connection()
  const machine = new URL(request.url).searchParams.get('machine') ?? 'P12'
  try {
    const [series, [engine]] = await Promise.all([
      getSeries(machine),
      query<{ scenario: string; last_tick: Date | null }>('select scenario, last_tick from engine_state where id = 1'),
    ])
    const age = engine?.last_tick ? (Date.now() - new Date(engine.last_tick).getTime()) / 1000 : null
    return Response.json({ series, engine: { scenario: engine?.scenario ?? 'normal', live: age !== null && age < 6 } }, { headers: { 'cache-control': 'no-store' } })
  } catch (err) {
    return vaultError(err)
  }
}
