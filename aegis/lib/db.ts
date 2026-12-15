// The vault: every database call in AEGIS goes through this one file.
// Swap the database here and nothing else in the app has to change.
import { Pool } from 'pg'

const globalForDb = globalThis as unknown as { aegisPool?: Pool }

export const pool =
  globalForDb.aegisPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL ?? 'postgres://aegis:aegis@localhost:5432/aegis',
    max: 5,
  })

// Reuse one pool across hot reloads in development.
if (process.env.NODE_ENV !== 'production') globalForDb.aegisPool = pool

export async function query<T>(text: string, params: unknown[] = []): Promise<T[]> {
  const result = await pool.query(text, params)
  return result.rows as T[]
}
