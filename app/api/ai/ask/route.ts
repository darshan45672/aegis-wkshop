import { askAegis } from '@/lib/ai/harness'
import { vaultError } from '@/lib/http'

// POST /api/ai/ask { question } : Doom asks AEGIS. Grounded in live data; advice only.
export async function POST(request: Request) {
  const b = (await request.json().catch(() => null)) as { question?: string } | null
  if (!b?.question?.trim()) return Response.json({ error: 'question required' }, { status: 400 })
  try {
    return Response.json({ answer: await askAegis(b.question) })
  } catch (err) {
    return vaultError(err)
  }
}
