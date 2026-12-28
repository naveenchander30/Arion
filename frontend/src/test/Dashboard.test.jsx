import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { connectSpotify as goToSpotify, endpoints, httpError, resetApiMock, serve } from '../api'
import Dashboard from '../components/Dashboard'
import { DAY, HOUR, makeJob, MINUTE, NOW, renderWithProviders } from './utils'

vi.mock('../api')

const nightly = () =>
  makeJob({ id: 'nightly', job_type: 'scheduled_sync', added_tracks: 412, failed_tracks: 4, startedAgo: 6 * HOUR })
const fromYouTube = () =>
  makeJob({ id: 'from-yt', source_service: 'ytmusic', target_service: 'spotify', added_tracks: 86, failed_tracks: 1, startedAgo: 26 * HOUR })
const failed = () => makeJob({ id: 'failed', status: 'failed', added_tracks: 57, startedAgo: 3 * DAY })

describe('Overview', () => {
  beforeEach(() => {
    resetApiMock()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })

  it('shows a placeholder while the first answers are on their way', async () => {
    renderWithProviders(<Dashboard />)
    expect(screen.getByLabelText('Loading your syncs')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByLabelText('Loading your syncs')).not.toBeInTheDocument())
  })

  describe('before the first sync', () => {
    it('walks a new user through connecting both services', async () => {
      serve({ connections: { spotify: false, ytmusic: false } })
      const { user } = renderWithProviders(<Dashboard />)

      const setup = await screen.findByRole('region', { name: 'Get set up' })
      expect(within(setup).getByText('0 of 3 done')).toBeInTheDocument()
      expect(within(setup).getByText('Available once both services are connected.')).toBeInTheDocument()
      expect(within(setup).queryByRole('link', { name: /Start a sync/ })).not.toBeInTheDocument()

      const [connectSpotify, connectYouTube] = within(setup).getAllByRole('button', { name: 'Connect' })
      await user.click(connectSpotify)
      expect(goToSpotify).toHaveBeenCalledTimes(1)
      await user.click(connectYouTube)
      expect(screen.getByRole('dialog', { name: 'Connect YouTube Music' })).toBeInTheDocument()
    })

    it('points to the sync screen once both are connected', async () => {
      renderWithProviders(<Dashboard />)

      const setup = await screen.findByRole('region', { name: 'Get set up' })
      expect(within(setup).getByText('2 of 3 done')).toBeInTheDocument()
      expect(within(setup).getByRole('link', { name: /Start a sync/ })).toHaveAttribute('href', '#/sync')
      expect(within(setup).queryByRole('button', { name: 'Connect' })).not.toBeInTheDocument()
      // No totals or history to show yet, and no second "New sync" button competing with the checklist.
      expect(screen.queryByRole('link', { name: /New sync/ })).not.toBeInTheDocument()
      expect(screen.queryByText('Recent syncs')).not.toBeInTheDocument()
    })
  })

  describe('with history', () => {
    beforeEach(() => {
      serve({ jobs: [nightly(), fromYouTube(), failed()] })
    })

    it('adds up the totals', async () => {
      renderWithProviders(<Dashboard />)
      const totals = await screen.findByRole('region', { name: 'Totals' })

      // 412 + 86 + 57 added, 4 + 1 held back.
      expect(within(totals).getByText('555')).toBeInTheDocument()
      expect(within(totals).getByText('Across your recent syncs')).toBeInTheDocument()
      expect(within(totals).getByText('5')).toBeInTheDocument()
      expect(within(totals).getByRole('link', { name: /Review them/ })).toHaveAttribute('href', '#/review')
      expect(within(totals).getByText('3')).toBeInTheDocument()
      expect(within(totals).getByText('2 completed · 1 failed')).toBeInTheDocument()
    })

    it('says when the last good sync ran and offers a new one', async () => {
      renderWithProviders(<Dashboard />)
      expect(await screen.findByText('Last successful sync started 6h ago.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /New sync/ })).toHaveAttribute('href', '#/sync')
      expect(screen.queryByRole('region', { name: 'Get set up' })).not.toBeInTheDocument()
    })

    it('lists each sync with its direction, origin, age and outcome', async () => {
      renderWithProviders(<Dashboard />)
      await screen.findByText('Recent syncs')
      const rows = screen.getAllByRole('listitem')
      expect(rows).toHaveLength(3)

      expect(rows[0]).toHaveTextContent('Completed')
      expect(rows[0]).toHaveTextContent('Spotify to YouTube Music')
      expect(rows[0]).toHaveTextContent('Scheduled · 6h ago · took 5m')
      expect(rows[0]).toHaveTextContent('412 added')
      expect(within(rows[0]).getByRole('link', { name: '4 to review' })).toHaveAttribute('href', '#/review/nightly')

      expect(rows[1]).toHaveTextContent('Manual · 1d ago · took 5m')
      expect(within(rows[1]).getByRole('link', { name: '1 to review' })).toHaveAttribute('href', '#/review/from-yt')

      expect(rows[2]).toHaveTextContent('Failed')
      expect(rows[2]).toHaveTextContent('Manual · 3d ago')
      expect(within(rows[2]).queryByRole('link')).not.toBeInTheDocument()
    })

    it('labels previews and keeps them out of the totals', async () => {
      serve({ jobs: [makeJob({ id: 'p', dry_run: true, added_tracks: 30, failed_tracks: 2 }), nightly()] })
      renderWithProviders(<Dashboard />)
      await screen.findByText('Recent syncs')

      const [preview] = screen.getAllByRole('listitem')
      expect(preview).toHaveTextContent('Preview')
      expect(preview).toHaveTextContent('30 to add')
      expect(within(preview).queryByRole('link')).not.toBeInTheDocument()
      expect(within(screen.getByRole('region', { name: 'Totals' })).getByText('412')).toBeInTheDocument()
    })

    it('says when a sync had nothing to add, and when one was cancelled', async () => {
      serve({ jobs: [makeJob({ already_there: 470 }), makeJob({ status: 'cancelled', added_tracks: 8 })] })
      renderWithProviders(<Dashboard />)
      await screen.findByText('Recent syncs')

      const rows = screen.getAllByRole('listitem')
      expect(rows[0]).toHaveTextContent('Already up to date')
      expect(rows[1]).toHaveTextContent('Cancelled')
      expect(rows[1]).toHaveTextContent('8 added')
    })

    it('filters the history', async () => {
      const { user } = renderWithProviders(<Dashboard />)
      const filter = await screen.findByRole('radiogroup', { name: 'Filter syncs' })
      expect(within(filter).getByRole('radio', { name: 'All 3' })).toBeChecked()

      await user.click(within(filter).getByRole('radio', { name: 'Failed 1' }))
      expect(screen.getAllByRole('listitem')).toHaveLength(1)
      expect(screen.getByRole('listitem')).toHaveTextContent('3d ago')

      await user.click(within(filter).getByRole('radio', { name: 'To review 2' }))
      expect(screen.getAllByRole('listitem')).toHaveLength(2)

      await user.click(within(filter).getByRole('radio', { name: 'Completed 2' }))
      expect(screen.getAllByRole('listitem')).toHaveLength(2)
    })

    it('fetches the reason for a failure only when asked, and only once', async () => {
      serve({
        jobs: [nightly(), failed()],
        details: { failed: { ...failed(), error_message: 'YouTube Music API error: HTTP 429 Too Many Requests' } },
      })
      const { user } = renderWithProviders(<Dashboard />)
      const why = await screen.findByRole('button', { name: 'Why?' })
      expect(endpoints.jobs.getById).not.toHaveBeenCalled()
      expect(why).toHaveAttribute('aria-expanded', 'false')

      await user.click(why)
      expect(await screen.findByText('YouTube Music API error: HTTP 429 Too Many Requests')).toBeInTheDocument()
      expect(why).toHaveAttribute('aria-expanded', 'true')
      expect(endpoints.jobs.getById).toHaveBeenCalledWith('failed')

      await user.click(why)
      expect(screen.queryByText(/HTTP 429/)).not.toBeInTheDocument()
      await user.click(why)
      expect(screen.getByText(/HTTP 429/)).toBeInTheDocument()
      expect(endpoints.jobs.getById).toHaveBeenCalledTimes(1)
    })

    it('is honest when the server kept no reason, or the reason cannot be loaded', async () => {
      const { user, unmount } = renderWithProviders(<Dashboard />)
      await user.click(await screen.findByRole('button', { name: 'Why?' }))
      expect(await screen.findByText('The server did not record a reason for this failure.')).toBeInTheDocument()
      unmount()

      endpoints.jobs.getById.mockRejectedValue(httpError(500, 'Database is locked'))
      const second = renderWithProviders(<Dashboard />)
      await second.user.click(await screen.findByRole('button', { name: 'Why?' }))
      expect(await screen.findByText('Database is locked')).toBeInTheDocument()
    })
  })

  it('says which filter came up empty instead of showing a blank list', async () => {
    serve({ jobs: [makeJob({ added_tracks: 10 })] })
    const { user } = renderWithProviders(<Dashboard />)

    await user.click(await screen.findByRole('radio', { name: 'Failed 0' }))
    expect(screen.getByText('No syncs match this filter.')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Totals' })).getByText('Nothing needs your attention')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Totals' })).getByText('1 completed')).toBeInTheDocument()
  })

  it('warns when a service has dropped off and reconnects it', async () => {
    serve({ connections: { spotify: true, ytmusic: false }, jobs: [nightly()] })
    const { user } = renderWithProviders(<Dashboard />)

    expect(await screen.findByText('YouTube Music is not connected')).toBeInTheDocument()
    expect(screen.queryByText('Spotify is not connected')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reconnect' }))
    expect(screen.getByRole('dialog', { name: 'Connect YouTube Music' })).toBeInTheDocument()
  })

  it('shows the sync in flight with the track it is on', async () => {
    const live = makeJob({ id: 'live', status: 'running', progress_percentage: 31, added_tracks: 9, startedAgo: MINUTE })
    serve({
      jobs: [live, nightly()],
      details: {
        live: {
          ...live,
          progress_percentage: 35,
          added_tracks: 11,
          failed_tracks: 1,
          total_playlists: 3,
          current_track_name: 'Sodium',
          current_track_artist: 'Kite Season',
          current_playlist_name: 'Late Night Drive',
        },
      },
    })
    renderWithProviders(<Dashboard />)

    const card = await screen.findByRole('region', { name: 'Sync in progress' })
    expect(within(card).getByText('Sodium')).toBeInTheDocument()
    expect(within(card).getByText('Kite Season')).toBeInTheDocument()
    expect(within(card).getByText('Late Night Drive')).toBeInTheDocument()
    expect(within(card).getByRole('progressbar', { name: 'Sync progress' })).toHaveAttribute('aria-valuenow', '35')
    expect(screen.getByText(/A sync is running/)).toBeInTheDocument()

    // The history row agrees with the card rather than with the slightly older list response.
    const liveRow = screen.getAllByRole('listitem')[0]
    expect(liveRow).toHaveTextContent('35%')
    expect(liveRow).not.toHaveTextContent('took')
  })

  it('shows a queued sync as waiting, with no percentage', async () => {
    serve({ jobs: [makeJob({ id: 'queued', status: 'pending', startedAgo: 5000 })] })
    renderWithProviders(<Dashboard />)

    const card = await screen.findByRole('region', { name: 'Sync in progress' })
    expect(within(card).getByText('Waiting for a worker')).toBeInTheDocument()
    expect(within(card).getByRole('progressbar')).not.toHaveAttribute('aria-valuenow')
  })

  it('keeps a long history short until asked for all of it', async () => {
    serve({ jobs: Array.from({ length: 12 }, (_, index) => makeJob({ added_tracks: index, startedAgo: (index + 1) * HOUR })) })
    const { user } = renderWithProviders(<Dashboard />)

    await screen.findByText('Recent syncs')
    expect(screen.getAllByRole('listitem')).toHaveLength(8)

    await user.click(screen.getByRole('button', { name: 'Show all 12' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(12)

    await user.click(screen.getByRole('button', { name: 'Show fewer' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(8)
  })

  it('admits that totals only cover what the server sends', async () => {
    serve({ jobs: Array.from({ length: 50 }, () => makeJob({ added_tracks: 1 })) })
    renderWithProviders(<Dashboard />)
    expect(await screen.findByText('Totals cover your 50 most recent syncs.')).toBeInTheDocument()
  })
})
