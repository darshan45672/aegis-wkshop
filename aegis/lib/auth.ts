// The guards: only on-duty engineers can act. Everyone else watches.
// Engineers prove it with a shared key, sent in the `x-aegis-key` header.
// Set AEGIS_KEY to change it (default: "forge").

export const ENGINEER_KEY = process.env.AEGIS_KEY ?? 'forge'

export function isEngineer(request: Request) {
  return request.headers.get('x-aegis-key') === ENGINEER_KEY
}

export function engineersOnly() {
  return Response.json(
    { error: 'engineers_only', hint: 'Only the on-duty engineer can do this. Open the tablet with ?key=…' },
    { status: 403 },
  )
}
