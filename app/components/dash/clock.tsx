'use client'

import { useEffect, useState } from 'react'

export function Clock() {
  const [now, setNow] = useState('')
  useEffect(() => {
    const tick = () => setNow(new Date().toLocaleTimeString('en-GB'))
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 1000)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [])
  return (
    <div className="ml-auto flex items-center gap-2 font-mono text-sm tabular-nums">
      <span className="size-2 animate-pulse rounded-full bg-emerald-400" />
      LIVE {now}
    </div>
  )
}
