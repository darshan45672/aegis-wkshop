import { getActiveJobs, startRepair } from '@/lib/forge'
import { vaultError } from '@/lib/http'
import { engineersOnly, isEngineer } from '@/lib/auth'
import { connection } from 'next/server'

// GET /api/jobs: repairs in progress.
export async function GET() {
  await connection()
  try {
    return Response.json(await getActiveJobs())
  } catch (err) {
    return vaultError(err)
  }
}

// POST /api/jobs  { "machineId": "P12", "startedBy": "Asha" }  → start a repair. Engineers only.
export async function POST(request: Request) {
  if (!isEngineer(request)) return engineersOnly()
  const body = (await request.json().catch(() => null)) as { machineId?: unknown; startedBy?: unknown } | null
  const machineId = typeof body?.machineId === 'string' ? body.machineId.trim() : ''
  const startedBy = typeof body?.startedBy === 'string' && body.startedBy.trim() ? body.startedBy.trim().slice(0, 40) : 'Unknown'
  if (!machineId) return Response.json({ error: 'machineId is required' }, { status: 400 })
  try {
    const result = await startRepair(machineId, startedBy)
    return Response.json(result, { status: result.created ? 201 : 200 })
  } catch (err) {
    return vaultError(err)
  }
}
