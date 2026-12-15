import { connection } from 'next/server'
import { getLimits, setLimits } from '@/lib/forge'
import { vaultError } from '@/lib/http'
import { engineersOnly, isEngineer } from '@/lib/auth'

// GET /api/limits: the alert limits for every machine type.
export async function GET() {
  await connection()
  try {
    return Response.json(await getLimits())
  } catch (err) {
    return vaultError(err)
  }
}

// PATCH /api/limits  { "kind": "press", "temperature": 70, "vibration": 7 }  → engineers only.
// Mission 01's requirement, as code: "Security: only engineers can change limits."
export async function PATCH(request: Request) {
  if (!isEngineer(request)) return engineersOnly()
  const body = (await request.json().catch(() => null)) as { kind?: unknown; temperature?: unknown; vibration?: unknown; by?: unknown } | null
  const kind = typeof body?.kind === 'string' ? body.kind : ''
  const temperature = Number(body?.temperature)
  const vibration = Number(body?.vibration)
  if (!kind) return Response.json({ error: 'kind is required' }, { status: 400 })
  if (!(temperature >= 30 && temperature <= 150) || !(vibration >= 1 && vibration <= 20)) {
    return Response.json({ error: 'temperature must be 30–150 °C and vibration 1–20 mm/s' }, { status: 400 })
  }
  const by = typeof body?.by === 'string' && body.by.trim() ? body.by.trim().slice(0, 40) : 'Engineer'
  try {
    const ok = await setLimits(kind, { temperature, vibration }, by)
    return ok ? Response.json({ ok: true }) : Response.json({ error: `unknown machine type: ${kind}` }, { status: 404 })
  } catch (err) {
    return vaultError(err)
  }
}
