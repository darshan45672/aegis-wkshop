import { decideAction } from '@/lib/ai/harness'
import { vaultError } from '@/lib/http'

// POST /api/ai/actions/:id { approve: true | false, by } : a human decides on an AI proposal.
export async function POST(request: Request, ctx: RouteContext<'/api/ai/actions/[id]'>) {
  const { id } = await ctx.params
  const b = (await request.json().catch(() => null)) as { approve?: boolean; by?: string } | null
  try {
    return Response.json({ ok: await decideAction(Number(id), !!b?.approve, (b?.by ?? 'Ravi').slice(0, 40)) })
  } catch (err) {
    return vaultError(err)
  }
}
