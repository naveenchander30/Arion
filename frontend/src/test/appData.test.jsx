import { act, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { endpoints, httpError, networkError, resetApiMock, serve } from '../api'
import { AppDataProvider, isActive, summarizeJobs, useAppData } from '../lib/appData'
import { makeJob } from './utils'

vi.mock('../api')

/** Shows what the provider holds, and hands the test its context value. */
function Probe({ onValue }) {
  const data = useAppData()
  onValue?.(data)
  return (
    <dl>
      <dt>connections</dt>
      <dd data-testid="connections">{data.connectionsLoaded ? JSON.stringify(data.connections) : 'loading'}</dd>
      <dt>jobs</dt>
      <dd data-testid="jobs">{data.jobsLoaded ? data.jobs.map((job) => `${job.id}:${job.progress_percentage}`).join(',') || 'none' : 'loading'}</dd>
      <dt>active</dt>
      <dd data-testid="active">{data.activeJob ? `${data.activeJob.id}:${data.activeJob.progress_percentage}:${data.activeJob.current_track_name ?? ''}` : 'none'}</dd>
      <dt>unreachable</dt>
      <dd data-testid="unreachable">{String(data.unreachable)}</dd>
    </dl>
  )
}

const text = (id) => screen.getByTestId(id).textContent

describe('summarizeJobs and isActive', () => {
  it('adds up added and waiting tracks across the list', () => {
    const jobs = [makeJob({ added_tracks: 412, failed_tracks: 4 }), makeJob({ added_tracks: 86, failed_tracks: 1 }), makeJob({ status: 'failed' })]
    expect(summarizeJobs(jobs)).toEqual({ syncs: 3, added: 498, toReview: 5 })
    expect(summarizeJobs([])).toEqual({ syncs: 0, added: 0, toReview: 0 })
  })

  it('leaves previews out: they changed nothing', () => {
    const jobs = [makeJob({ added_tracks: 3 }), makeJob({ added_tracks: 90, failed_tracks: 7, dry_run: true })]
    expect(summarizeJobs(jobs)).toEqual({ syncs: 1, added: 3, toReview: 0 })
  })

  it('counts queued and running jobs as active', () => {
    expect(isActive({ status: 'pending' })).toBe(true)
    expect(isActive({ status: 'running' })).toBe(true)
    expect(isActive({ status: 'success' })).toBe(false)
    expect(isActive({ status: 'failed' })).toBe(false)
    expect(isActive(null)).toBe(false)
  })
})

describe('AppDataProvider', () => {
  beforeEach(() => {
    resetApiMock()
  })

  it('loads connections and jobs', async () => {
    const done = makeJob({ id: 'done' })
    serve({ connections: { spotify: true, ytmusic: false }, jobs: [done] })
    render(
      <AppDataProvider>
        <Probe />
      </AppDataProvider>,
    )

    expect(text('connections')).toBe('loading')
    await waitFor(() => expect(text('connections')).toBe('{"spotify":true,"ytmusic":false}'))
    expect(text('jobs')).toBe('done:100')
    expect(text('active')).toBe('none')
    expect(endpoints.jobs.getById).not.toHaveBeenCalled()
  })

  it('shows one set of numbers for the job in flight: the detail overrides the list', async () => {
    const listEntry = makeJob({ id: 'live', status: 'running', progress_percentage: 31, added_tracks: 9 })
    serve({
      jobs: [listEntry, makeJob({ id: 'older' })],
      details: { live: { ...listEntry, progress_percentage: 35, added_tracks: 11, current_track_name: 'Sodium' } },
    })
    render(
      <AppDataProvider>
        <Probe />
      </AppDataProvider>,
    )

    await waitFor(() => expect(text('active')).toBe('live:35:Sodium'))
    expect(text('jobs')).toBe('live:35,older:100')
  })

  it('falls back to the list entry when the detail request fails', async () => {
    const listEntry = makeJob({ id: 'live', status: 'pending' })
    serve({ jobs: [listEntry] })
    endpoints.jobs.getById.mockRejectedValue(httpError(500, 'boom'))
    render(
      <AppDataProvider>
        <Probe />
      </AppDataProvider>,
    )

    await waitFor(() => expect(text('active')).toBe('live:0:'))
  })

  it('treats an unexpected body as an empty list', async () => {
    endpoints.jobs.getByUser.mockResolvedValue({ data: { error: 'nope' } })
    render(
      <AppDataProvider>
        <Probe />
      </AppDataProvider>,
    )

    await waitFor(() => expect(text('jobs')).toBe('none'))
  })

  it('reports a 401 so the app can ask the user to sign in', async () => {
    endpoints.auth.status.mockRejectedValue(httpError(401, 'Authentication token is missing'))
    const onUnauthorized = vi.fn()
    render(
      <AppDataProvider onUnauthorized={onUnauthorized}>
        <Probe />
      </AppDataProvider>,
    )

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalled())
    expect(text('unreachable')).toBe('false')
  })

  it('flags an unreachable server and clears the flag when it answers again', async () => {
    endpoints.auth.status.mockRejectedValue(networkError())
    endpoints.jobs.getByUser.mockRejectedValue(networkError())
    let latest
    render(
      <AppDataProvider>
        <Probe onValue={(value) => (latest = value)} />
      </AppDataProvider>,
    )
    await waitFor(() => expect(text('unreachable')).toBe('true'))

    serve()
    await act(() => latest.refresh())
    expect(text('unreachable')).toBe('false')
    expect(text('jobs')).toBe('none')
  })

  it('does not call a server error "unreachable"', async () => {
    endpoints.jobs.getByUser.mockRejectedValue(httpError(500, 'Internal error'))
    render(
      <AppDataProvider>
        <Probe />
      </AppDataProvider>,
    )

    await waitFor(() => expect(text('connections')).not.toBe('loading'))
    expect(text('unreachable')).toBe('false')
  })
})
