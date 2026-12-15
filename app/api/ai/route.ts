import { connection } from 'next/server'
import { getAiState, maybeRunHarness } from '@/lib/ai/harness'
import { vaultError } from '@/lib/http'

// GET /api/ai: signals, AI insights, agent actions, Gemini call log, learned thresholds.
export async function GET() {
  await connection()
  try {
    maybeRunHarness()
    return Response.json(await getAiState(), { headers: { 'cache-control': 'no-store' } })
  } catch (err) {
    return vaultError(err)
  }
}
