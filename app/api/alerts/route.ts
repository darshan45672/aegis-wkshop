import { connection } from 'next/server'
import { getOpenAlerts } from '@/lib/forge'
import { vaultError } from '@/lib/http'

// GET /api/alerts: alerts that are open or being handled.
export async function GET() {
  await connection()
  try {
    return Response.json(await getOpenAlerts())
  } catch (err) {
    return vaultError(err)
  }
}
