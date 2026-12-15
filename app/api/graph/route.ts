import { connection } from 'next/server'
import { wholeGraph } from '@/lib/ai/graph'
import { vaultError } from '@/lib/http'

// GET /api/graph: the knowledge graph (nodes and links).
export async function GET() {
  await connection()
  try {
    return Response.json(await wholeGraph())
  } catch (err) {
    return vaultError(err)
  }
}
