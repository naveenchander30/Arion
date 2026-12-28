import { useEffect, useRef } from 'react'

/**
 * Call `callback` now and then every `intervalMs` while `enabled`.
 *
 * - The next run is scheduled only after the previous one settles, so a slow
 *   server never causes overlapping requests.
 * - Polling pauses while the tab is hidden and refreshes as soon as it is
 *   visible again.
 */
export function usePolling(callback, intervalMs, { enabled = true } = {}) {
  const saved = useRef(callback)

  useEffect(() => {
    saved.current = callback
  })

  useEffect(() => {
    if (!enabled) return undefined

    let timer = null
    let stopped = false
    let running = false

    const run = async () => {
      if (stopped || running) return
      if (document.visibilityState === 'hidden') {
        timer = setTimeout(run, intervalMs)
        return
      }
      running = true
      try {
        await saved.current()
      } catch {
        // The callback owns its error handling; polling just keeps going.
      }
      running = false
      if (!stopped) timer = setTimeout(run, intervalMs)
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !running) {
        clearTimeout(timer)
        run()
      }
    }

    run()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [intervalMs, enabled])
}
