import { connection } from 'next/server'
import { getKpis } from '@/lib/forge'
import { vaultError } from '@/lib/http'

// GET /api/kpis: Line 7 KPIs over the last 30 days, calculated from the data.
export async function GET() {
  await connection()
  try {
    return Response.json(await getKpis())
  } catch (err) {
    return vaultError(err)
  }
}
