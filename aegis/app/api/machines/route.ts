import { connection } from 'next/server'
import { getMachines } from '@/lib/forge'
import { vaultError } from '@/lib/http'

// GET /api/machines: every machine on the forge floor with its live status.
export async function GET() {
  await connection()
  try {
    return Response.json(await getMachines())
  } catch (err) {
    return vaultError(err)
  }
}
