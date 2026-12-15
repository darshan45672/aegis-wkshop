import { closeRepair } from '@/lib/forge'
import { vaultError } from '@/lib/http'
import { engineersOnly, isEngineer } from '@/lib/auth'

// PATCH /api/jobs/:id  { "status": "done" }  → close a repair. Engineers only.
export async function PATCH(request: Request, ctx: RouteContext<'/api/jobs/[id]'>) {
  if (!isEngineer(request)) return engineersOnly()
  const { id } = await ctx.params
  const jobId = Number(id)
  if (!Number.isInteger(jobId)) return Response.json({ error: 'invalid job id' }, { status: 400 })
  const body = (await request.json().catch(() => null)) as { status?: unknown } | null
  if (body?.status !== 'done') return Response.json({ error: 'only { "status": "done" } is supported' }, { status: 400 })
  try {
    const closed = await closeRepair(jobId)
    return closed ? Response.json({ ok: true }) : Response.json({ error: 'job not found or already closed' }, { status: 404 })
  } catch (err) {
    return vaultError(err)
  }
}
