import { useEffect, useState } from 'react'

/** The current time, re-rendering every `intervalMs` so relative times and timers stay fresh. */
export function useNow(intervalMs = 1000, { enabled = true } = {}) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) return undefined
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs, enabled])

  return now
}
