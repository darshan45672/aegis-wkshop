// Shared helpers for the route handlers (the guards at the castle gate).

/** Turn a database failure into a clear 503 instead of a crash. */
export function vaultError(err: unknown) {
  const code = (err as { code?: string })?.code
  const offline = code === 'ECONNREFUSED' || code === '57P03' || code === '3D000'
  console.error('[aegis]', err)
  return Response.json(
    { error: offline ? 'vault_offline' : 'server_error', hint: offline ? 'Start the database: npm run db:up' : undefined },
    { status: offline ? 503 : 500 },
  )
}
