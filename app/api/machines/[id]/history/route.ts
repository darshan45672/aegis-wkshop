import { connection } from 'next/server'
import { getHistory } from '@/lib/forge'
import { vaultError } from '@/lib/http'

// GET /api/machines/:id/history: failures in the last 30 days and the three most recent repairs.
export async function GET(_request: Request, ctx: RouteContext<'/api/machines/[id]/history'>) {
  await connection()
  const { id } = await ctx.params
  try {
    return Response.json(await getHistory(id))
  } catch (err) {
    return vaultError(err)
  }
}
