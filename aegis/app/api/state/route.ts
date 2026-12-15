import { connection } from 'next/server'
import { getState } from '@/lib/forge'
import { vaultError } from '@/lib/http'

// GET /api/state: everything the dashboards need, in one call (polled every second).
export async function GET() {
  await connection()
  try {
    return Response.json(await getState(), { headers: { 'cache-control': 'no-store' } })
  } catch (err) {
    return vaultError(err)
  }
}
