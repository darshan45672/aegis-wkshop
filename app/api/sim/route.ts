import { resetDemo, setDetector, startSimulation } from '@/lib/forge'
import { vaultError } from '@/lib/http'
import { engineersOnly, isEngineer } from '@/lib/auth'

// POST /api/sim  { "action": "start" | "reset" }  → run the 03:14 scenario, or put the forge back to normal.
// POST /api/sim  { "action": "detector", "on": true }  → Day 2: switch the drift detector on or off.
export async function POST(request: Request) {
  if (!isEngineer(request)) return engineersOnly()
  const body = (await request.json().catch(() => null)) as { action?: unknown; on?: unknown; by?: unknown } | null
  try {
    if (body?.action === 'start') await startSimulation()
    else if (body?.action === 'reset') await resetDemo()
    else if (body?.action === 'detector' && typeof body.on === 'boolean') await setDetector(body.on, typeof body.by === 'string' ? body.by.slice(0, 40) : 'Engineer')
    else return Response.json({ error: 'action must be "start", "reset" or "detector"' }, { status: 400 })
    return Response.json({ ok: true })
  } catch (err) {
    return vaultError(err)
  }
}
