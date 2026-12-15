'use client'

import { useEffect, useSyncExternalStore } from 'react'

const STORE = 'aegis-key'

function readKey(): string | null {
  try {
    return new URLSearchParams(window.location.search).get('key') ?? window.localStorage.getItem(STORE)
  } catch {
    return null
  }
}

const subscribe = () => () => {}

/**
 * The engineer key: open any page once with ?key=… and this device remembers it.
 * Audience phones never have it, so they can watch but not act.
 */
export function useEngineerKey() {
  const key = useSyncExternalStore(subscribe, readKey, () => null)
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('key')
    if (fromUrl) {
      try {
        window.localStorage.setItem(STORE, fromUrl)
      } catch {}
    }
  }, [])
  return key
}
