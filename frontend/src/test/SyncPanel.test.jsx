import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { connectService, endpoints, httpError, resetApiMock, serve } from '../api'
import SyncPanel from '../components/SyncPanel'
import { apiTime, makeJob, MINUTE, NOW, renderWithProviders } from './utils'

vi.mock('../api')

const startButton = () => screen.getByRole('button', { name: 'Start sync' })

describe('Sync', () => {
  beforeEach(() => {
    resetApiMock()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })

  it('cannot start until both services are connected', async () => {
    serve({ connections: { spotify: true, ytmusic: false } })
    const { user } = renderWithProviders(<SyncPanel />)

    expect(startButton()).toBeDisabled()
    expect(await screen.findByText('Connect both services to start.')).toBeInTheDocument()
    expect(startButton()).toBeDisabled()
    expect(screen.getByText('Not connected')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Connect' }))
    expect(connectService).toHaveBeenCalledWith('ytmusic')
  })

  it('starts a Spotify to YouTube Music sync by default', async () => {
    endpoints.sync.spotifyToYt.mockResolvedValue({ data: { job_id: 'job-new', status: 'started' } })
    const { user } = renderWithProviders(<SyncPanel />)

    expect(await screen.findByText('Ready to copy Spotify playlists to YouTube Music.')).toBeInTheDocument()
    await user.click(startButton())

    expect(endpoints.sync.spotifyToYt).toHaveBeenCalledTimes(1)
    expect(endpoints.sync.ytToSpotify).not.toHaveBeenCalled()
    expect(await screen.findByText('Sync started')).toBeInTheDocument()
  })

  it('swaps the direction, and says so in the steps', async () => {
    endpoints.sync.ytToSpotify.mockResolvedValue({ data: { job_id: 'job-new', status: 'started' } })
    const { user } = renderWithProviders(<SyncPanel />)
    await screen.findByText('Ready to copy Spotify playlists to YouTube Music.')

    await user.click(screen.getByRole('button', { name: 'Swap direction. Currently Spotify to YouTube Music' }))

    expect(screen.getByText('Ready to copy YouTube Music playlists to Spotify.')).toBeInTheDocument()
    const steps = screen.getByRole('region', { name: 'What happens' })
    expect(steps).toHaveTextContent('Reads every playlist in your YouTube Music library.')
    expect(steps).toHaveTextContent('Searches Spotify for each track')
    expect(steps).toHaveTextContent('Adds matches that score 90% or higher')

    await user.click(startButton())
    expect(endpoints.sync.ytToSpotify).toHaveBeenCalledTimes(1)
    expect(endpoints.sync.spotifyToYt).not.toHaveBeenCalled()
  })

  it('tells the user what sync does not do yet', async () => {
    renderWithProviders(<SyncPanel />)
    expect(await screen.findByText(/running the same sync twice can leave duplicates/)).toBeInTheDocument()
  })

  it('explains a refused start and lets the user try again', async () => {
    endpoints.sync.spotifyToYt.mockRejectedValue(httpError(400, 'Spotify is not connected'))
    const { user } = renderWithProviders(<SyncPanel />)
    await screen.findByText('Ready to copy Spotify playlists to YouTube Music.')

    await user.click(startButton())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The sync did not start')
    expect(alert).toHaveTextContent('Spotify is not connected')
    expect(startButton()).toBeEnabled()
    expect(sessionStorage.getItem('musync_started_job')).toBeNull()
  })

  it('keeps the reason on screen when the server recorded the sync but could not queue it', async () => {
    // What the backend does when its job queue is down: the sync exists as "pending", the request fails.
    endpoints.sync.spotifyToYt.mockImplementation(() => {
      serve({ jobs: [makeJob({ id: 'orphan', status: 'pending', startedAgo: 20_000 })] })
      return Promise.reject(httpError(500, null))
    })
    const { user } = renderWithProviders(<SyncPanel />)
    await screen.findByText('Ready to copy Spotify playlists to YouTube Music.')

    await user.click(startButton())

    expect(await screen.findByText('Waiting for a worker')).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('The sync did not start')
    expect(alert).toHaveTextContent('Could not start the sync. The server ran into an error (HTTP 500). Its log has the details.')
    expect(screen.queryByRole('button', { name: 'Start sync' })).not.toBeInTheDocument()
  })

  it('shows the running sync in place of the form', async () => {
    const live = makeJob({ id: 'live', status: 'running', progress_percentage: 40, startedAgo: MINUTE })
    serve({ jobs: [live], details: { live: { ...live, current_track_name: 'Sodium', current_track_artist: 'Kite Season' } } })
    renderWithProviders(<SyncPanel />)

    expect(await screen.findByRole('region', { name: 'Sync in progress' })).toHaveTextContent('Sodium')
    expect(screen.queryByRole('button', { name: 'Start sync' })).not.toBeInTheDocument()
    expect(screen.getByText(/You can start another sync when this one finishes/)).toBeInTheDocument()
    expect(screen.queryByText(/has gone quiet|No worker/)).not.toBeInTheDocument()
  })

  it('shows the outcome when a sync started here finishes', async () => {
    const finished = makeJob({ id: 'job-new', added_tracks: 20, failed_tracks: 2, startedAgo: 74_000, completed_at: apiTime(0) })
    endpoints.sync.spotifyToYt.mockImplementation(async () => {
      serve({ jobs: [finished] })
      return { data: { job_id: 'job-new', status: 'started' } }
    })
    const { user } = renderWithProviders(<SyncPanel />)
    await screen.findByText('Ready to copy Spotify playlists to YouTube Music.')

    await user.click(startButton())

    const result = await screen.findByRole('region', { name: 'Sync result' })
    expect(result).toHaveTextContent('Sync complete')
    expect(result).toHaveTextContent('20 matched · 2 to review · took 1m 14s')
    expect(within(result).getByRole('link', { name: 'Review 2 tracks' })).toHaveAttribute('href', '#/review/job-new')

    await user.click(within(result).getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('region', { name: 'Sync result' })).not.toBeInTheDocument()
    expect(sessionStorage.getItem('musync_started_job')).toBeNull()
  })

  it('still shows the outcome after the user left the page and came back', async () => {
    const failed = makeJob({ id: 'job-old', status: 'failed', added_tracks: 3 })
    sessionStorage.setItem('musync_started_job', 'job-old')
    serve({ jobs: [failed], details: { 'job-old': { ...failed, error_message: 'Spotify API error: 401 Unauthorized' } } })
    renderWithProviders(<SyncPanel />)

    const result = await screen.findByRole('region', { name: 'Sync result' })
    expect(result).toHaveTextContent('Sync failed')
    expect(result).toHaveTextContent('Spotify API error: 401 Unauthorized')
    expect(within(result).getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()
    expect(within(result).queryByRole('link')).not.toBeInTheDocument()
    // The form is back, ready for another attempt.
    expect(startButton()).toBeEnabled()
  })

  it('warns when no worker picks a sync up, and lets the user start another', async () => {
    serve({ jobs: [makeJob({ id: 'stuck', status: 'pending', startedAgo: 5 * MINUTE })] })
    const { user } = renderWithProviders(<SyncPanel />)

    expect(await screen.findByText('No worker has picked this sync up')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start sync' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start another' }))
    expect(screen.queryByText('No worker has picked this sync up')).not.toBeInTheDocument()
    expect(startButton()).toBeEnabled()
  })

  it('does not cry wolf about a sync that was queued a moment ago', async () => {
    serve({ jobs: [makeJob({ id: 'fresh', status: 'pending', startedAgo: 10_000 })] })
    renderWithProviders(<SyncPanel />)

    expect(await screen.findByText('Waiting for a worker')).toBeInTheDocument()
    expect(screen.queryByText('No worker has picked this sync up')).not.toBeInTheDocument()
  })
})
