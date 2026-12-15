'use client'

import { useCallback, useEffect, useState } from 'react'
import type { ForgeState } from '@/lib/forge'

type Result = { state: ForgeState } | { error: string }

async function fetchState(): Promise<Result> {
  try {
    const res = await fetch('/api/state', { cache: 'no-store' })
    const json = await res.json()
    return res.ok ? { state: json } : { error: json.hint ?? json.error ?? 'AEGIS error' }
  } catch {
    return { error: 'AEGIS server unreachable' }
  }
}

/** Polls /api/state every second and exposes a helper to POST/PATCH and refresh. */
export function useForge(intervalMs = 1000) {
  const [state, setState] = useState<ForgeState | null>(null)
  const [error, setError] = useState<string | null>(null)

  const apply = useCallback((result: Result) => {
    if ('state' in result) {
      setState(result.state)
      setError(null)
    } else {
      setError(result.error)
    }
  }, [])

  useEffect(() => {
    let alive = true
    const poll = async () => {
      const result = await fetchState()
      if (alive) apply(result)
    }
    const first = setTimeout(poll, 0)
    const id = setInterval(poll, intervalMs)
    return () => {
      alive = false
      clearTimeout(first)
      clearInterval(id)
    }
  }, [apply, intervalMs])

  /** Send an action as the on-duty engineer. Returns false if the server refused it. */
  const send = useCallback(
    async (url: string, body: unknown, opts: { method?: 'POST' | 'PATCH'; engineerKey?: string | null } = {}) => {
      const headers: Record<string, string> = { 'content-type': 'application/json' }
      if (opts.engineerKey) headers['x-aegis-key'] = opts.engineerKey
      const res = await fetch(url, { method: opts.method ?? 'POST', headers, body: JSON.stringify(body) }).catch(() => null)
      apply(await fetchState())
      return !!res?.ok
    },
    [apply],
  )

  return { state, error, send }
}
