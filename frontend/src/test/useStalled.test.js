import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { stalledReason, useStalled } from '../lib/useStalled'

const NOW = Date.UTC(2026, 4, 27, 12, 0, 0)
const MINUTE = 60_000
const startedAgo = (ms) => new Date(NOW - ms).toISOString().replace('Z', '')

describe('stalledReason', () => {
  it('has nothing to say without a job or once it finished', () => {
    expect(stalledReason(null, NOW, NOW)).toBeNull()
    expect(stalledReason({ status: 'success', started_at: startedAgo(20 * 3600_000) }, NOW - 3600_000, NOW)).toBeNull()
    expect(stalledReason({ status: 'failed', started_at: startedAgo(MINUTE) }, NOW, NOW)).toBeNull()
  })

  it('gives a queued job 90 seconds to be picked up', () => {
    expect(stalledReason({ status: 'pending', started_at: startedAgo(30_000) }, NOW, NOW)).toBeNull()
    expect(stalledReason({ status: 'pending', started_at: startedAgo(2 * MINUTE) }, NOW, NOW)).toBe('queued')
  })

  it('does not judge a queued job whose start time is missing', () => {
    expect(stalledReason({ status: 'pending', started_at: null }, NOW, NOW)).toBeNull()
  })

  it('calls a running job silent after five minutes without news', () => {
    const job = { status: 'running', started_at: startedAgo(20 * MINUTE) }
    expect(stalledReason(job, NOW - MINUTE, NOW)).toBeNull()
    expect(stalledReason(job, NOW - 6 * MINUTE, NOW)).toBe('silent')
  })

  it('calls a running job silent when it is older than any real sync', () => {
    const job = { status: 'running', started_at: startedAgo(13 * 3600_000) }
    expect(stalledReason(job, NOW, NOW)).toBe('silent')
  })
})

describe('useStalled', () => {
  it('restarts the silence clock whenever the job reports something new', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)

    const job = { id: 'job-1', status: 'running', started_at: startedAgo(MINUTE), progress_percentage: 10, added_tracks: 3, failed_tracks: 0 }
    const { result, rerender } = renderHook(({ current, now }) => useStalled(current, now), {
      initialProps: { current: job, now: NOW },
    })
    expect(result.current).toBeNull()

    // Six minutes later nothing has changed: stalled.
    vi.setSystemTime(NOW + 6 * MINUTE)
    rerender({ current: job, now: NOW + 6 * MINUTE })
    expect(result.current).toBe('silent')

    // Then progress moves: no longer stalled.
    act(() => rerender({ current: { ...job, progress_percentage: 11 }, now: NOW + 6 * MINUTE }))
    expect(result.current).toBeNull()
  })
})
