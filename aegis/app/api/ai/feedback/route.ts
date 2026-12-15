import { giveFeedback } from '@/lib/ai/harness'
import { vaultError } from '@/lib/http'

// POST /api/ai/feedback { insightId, verdict: "real" | "false", by } : the engineer teaches AEGIS.
export async function POST(request: Request) {
  const b = (await request.json().catch(() => null)) as { insightId?: number; verdict?: string; by?: string } | null
  if (!b?.insightId || (b.verdict !== 'real' && b.verdict !== 'false')) return Response.json({ error: 'insightId and verdict required' }, { status: 400 })
  try {
    return Response.json({ ok: true, learned: await giveFeedback(b.insightId, b.verdict, (b.by ?? 'Asha').slice(0, 40)) })
  } catch (err) {
    return vaultError(err)
  }
}
