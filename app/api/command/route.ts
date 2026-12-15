import { connection } from 'next/server'
import { getCommand } from '@/lib/forge'
import { vaultError } from '@/lib/http'

// GET /api/command: everything the sponsor's command view needs, in one call.
export async function GET() {
  await connection()
  try {
    return Response.json(await getCommand(), { headers: { 'cache-control': 'no-store' } })
  } catch (err) {
    return vaultError(err)
  }
}
