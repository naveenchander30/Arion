import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePolling } from '../lib/usePolling'

function setVisibility(state) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('usePolling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    // Remove the override so the document reports its own state again.
    delete document.visibilityState
  })

  it('runs straight away and then once per interval', async () => {
    const callback = vi.fn().mockResolvedValue()
    renderHook(() => usePolling(callback, 1000))
    expect(callback).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1000)
    expect(callback).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(3000)
    expect(callback).toHaveBeenCalledTimes(5)
  })

  it('waits for a slow request to finish before scheduling the next one', async () => {
    let finish
    const callback = vi.fn(() => new Promise((resolve) => (finish = resolve)))
    renderHook(() => usePolling(callback, 1000))

    await vi.advanceTimersByTimeAsync(10_000)
    expect(callback).toHaveBeenCalledTimes(1)

    finish()
    await vi.advanceTimersByTimeAsync(1000)
    expect(callback).toHaveBeenCalledTimes(2)
  })

  it('keeps going after a request fails', async () => {
    const callback = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue()
    renderHook(() => usePolling(callback, 1000))

    await vi.advanceTimersByTimeAsync(1000)
    expect(callback).toHaveBeenCalledTimes(2)
  })

  it('pauses while the tab is hidden and refreshes the moment it is shown again', async () => {
    setVisibility('hidden')
    const callback = vi.fn().mockResolvedValue()
    renderHook(() => usePolling(callback, 1000))

    await vi.advanceTimersByTimeAsync(5000)
    expect(callback).not.toHaveBeenCalled()

    setVisibility('visible')
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('stops when the component goes away', async () => {
    const callback = vi.fn().mockResolvedValue()
    const { unmount } = renderHook(() => usePolling(callback, 1000))
    unmount()

    await vi.advanceTimersByTimeAsync(5000)
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('does nothing while disabled', async () => {
    const callback = vi.fn().mockResolvedValue()
    renderHook(() => usePolling(callback, 1000, { enabled: false }))

    await vi.advanceTimersByTimeAsync(5000)
    expect(callback).not.toHaveBeenCalled()
  })

  it('always calls the latest callback without restarting the timer', async () => {
    const first = vi.fn().mockResolvedValue()
    const second = vi.fn().mockResolvedValue()
    const { rerender } = renderHook(({ callback }) => usePolling(callback, 1000), { initialProps: { callback: first } })

    rerender({ callback: second })
    await vi.advanceTimersByTimeAsync(1000)

    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })
})
