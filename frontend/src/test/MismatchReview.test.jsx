import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { endpoints, httpError, resetApiMock, serve, setMode } from '../api'
import MismatchReview from '../components/MismatchReview'
import { HOUR, makeJob, makeReviewItem, NOW, renderWithProviders } from './utils'

vi.mock('../api')

const paperPlanets = () => makeReviewItem({ id: 'ft-1' })
const hollowCoast = () =>
  makeReviewItem({
    id: 'ft-2',
    track_name: 'Hollow Coast',
    reason: 'Nothing was found',
    artist_names: 'Sable & The Tide',
    playlist_name: 'Sunday Slow',
    query_album_name: 'Hollow Coast EP',
    query_isrc: null,
    candidates: [],
  })
const kaleido = () =>
  makeReviewItem({
    id: 'ft-3',
    track_name: 'Kaleido (feat. Ines Maro)',
    artist_names: 'Orbit Youth, Ines Maro',
    playlist_name: 'Gym',
    query_album_name: 'Kaleido',
    candidates: [
      {
        title: 'Kaleido',
        artists: ['Orbit Youth'],
        album_name: 'Kaleido',
        duration_ms: 187_000,
        thumbnail_url: '',
        videoId: 'kal31d0vid1',
        videoType: 'MUSIC_VIDEO_TYPE_OMV',
        match_score: 0.791,
      },
    ],
  })

const nightly = () => makeJob({ id: 'nightly', job_type: 'scheduled_sync', added_tracks: 412, failed_tracks: 3, startedAgo: 6 * HOUR })

/** A sync with three tracks waiting, opened on its review queue. */
function openQueue(items = [paperPlanets(), hollowCoast(), kaleido()], job = nightly()) {
  serve({ jobs: [job], review: { [job.id]: items } })
  return renderWithProviders(<MismatchReview jobId={job.id} />)
}

const deciding = (name) => screen.getByRole('region', { name: `Deciding ${name}` })

describe('Review index', () => {
  beforeEach(() => {
    resetApiMock()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })

  it('lists only the syncs that still have tracks waiting', async () => {
    serve({
      jobs: [
        nightly(),
        makeJob({ id: 'clean', added_tracks: 50 }),
        makeJob({ id: 'from-yt', source_service: 'ytmusic', target_service: 'spotify', failed_tracks: 1, startedAgo: 26 * HOUR }),
      ],
    })
    renderWithProviders(<MismatchReview />)

    const links = await screen.findAllByRole('link')
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAttribute('href', '#/review/nightly')
    expect(links[0]).toHaveTextContent('Spotify to YouTube Music')
    expect(links[0]).toHaveTextContent('Scheduled sync · 6h ago')
    expect(links[0]).toHaveTextContent('3 to review')
    expect(links[1]).toHaveAttribute('href', '#/review/from-yt')
    expect(links[1]).toHaveTextContent('Manual sync · 1d ago')
  })

  it('says so when nothing needs a decision', async () => {
    serve({ jobs: [makeJob({ added_tracks: 50 })] })
    renderWithProviders(<MismatchReview />)

    expect(await screen.findByText('Nothing to review')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start a sync' })).toHaveAttribute('href', '#/sync')
  })
})

describe('Review queue', () => {
  beforeEach(() => {
    resetApiMock()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })

  it('shows the track, why it was held back and the closest results', async () => {
    openQueue()

    expect(await screen.findByRole('group', { name: 'Review queue, 3 tracks left' })).toBeInTheDocument()
    const card = deciding('Paper Planets (Live at Red Rocks)')
    expect(card).toHaveTextContent('From Spotify')
    expect(card).toHaveTextContent('in Late Night Drive')
    expect(card).toHaveTextContent('The Lanterns · Live at Red Rocks')
    expect(card).toHaveTextContent('ISRC XXLT02400311')
    expect(card).toHaveTextContent('The closest result is not certain: 64 s longer. MuSync only adds on its own at 86% or higher.')
    expect(card).toHaveTextContent('Closest on YouTube Music')

    const candidates = within(card).getAllByRole('listitem')
    expect(candidates).toHaveLength(2)
    expect(candidates[0]).toHaveTextContent('Paper Planets (Live)')
    expect(candidates[0]).toHaveTextContent('Red Rocks Sessions · 5:18 · Official audio')
    expect(candidates[0]).toHaveTextContent('Close')
    expect(candidates[0]).toHaveTextContent('84%')
    expect(candidates[0]).toHaveTextContent('64 s longer')
    expect(candidates[1]).toHaveTextContent('Possible')
    expect(candidates[1]).toHaveTextContent('60%')
    expect(candidates[1]).toHaveTextContent('Not the live version · 33 s shorter')

    const listen = within(candidates[0]).getByRole('link', { name: 'Listen to Paper Planets (Live) on YouTube Music (opens in a new tab)' })
    expect(listen).toHaveAttribute('href', 'https://music.youtube.com/watch?v=pPl4n3tsLv1')
    expect(listen).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('link', { name: 'All reviews' })).toHaveAttribute('href', '#/review')
  })

  it('adds the chosen result, moves to the next track and refreshes the counts', async () => {
    const { user } = openQueue()
    const callsBefore = () => endpoints.jobs.getByUser.mock.calls.length

    await user.click(await screen.findByRole('button', { name: 'Use Paper Planets (Live) by The Lanterns' }))

    expect(endpoints.sync.resolveMismatch).toHaveBeenCalledWith('ft-1', { videoId: 'pPl4n3tsLv1' })
    expect(await screen.findByRole('group', { name: 'Review queue, 2 tracks left' })).toBeInTheDocument()
    expect(deciding('Hollow Coast')).toBeInTheDocument()
    expect(screen.getByText('Added to Late Night Drive')).toBeInTheDocument()
    await waitFor(() => expect(callsBefore()).toBeGreaterThan(1))
  })

  it('sends a Spotify URI when Spotify is the target, and finishes the queue', async () => {
    const job = makeJob({ id: 'from-yt', source_service: 'ytmusic', target_service: 'spotify', failed_tracks: 1 })
    const item = makeReviewItem({
      id: 'ft-9',
      track_name: 'Afterimage (Official Video)',
      artist_names: 'Mira Sol',
      playlist_name: 'Liked on YouTube',
      query_album_name: null,
      query_isrc: null,
      candidates: [
        { title: 'Afterimage', artists: ['Mira Sol'], album_name: 'Soft Machines', duration_ms: 214_000, thumbnail_url: '', uri: 'spotify:track:4aFt3r1mag3MiraSolDm01', match_score: 0.861 },
      ],
    })
    const { user } = openQueue([item], job)

    const card = await screen.findByRole('region', { name: 'Deciding Afterimage (Official Video)' })
    expect(card).toHaveTextContent('From YouTube Music')
    expect(card).toHaveTextContent('Closest on Spotify')
    expect(card).not.toHaveTextContent('ISRC')
    expect(within(card).getByRole('link', { name: /Listen to Afterimage on Spotify/ })).toHaveAttribute(
      'href',
      'https://open.spotify.com/track/4aFt3r1mag3MiraSolDm01',
    )
    // With one track there is nothing to skip to.
    expect(screen.queryByRole('button', { name: /Skip for now/ })).not.toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Use Afterimage by Mira Sol' }))

    expect(endpoints.sync.resolveMismatch).toHaveBeenCalledWith('ft-9', { uri: 'spotify:track:4aFt3r1mag3MiraSolDm01' })
    expect(await screen.findByText('All caught up')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to overview' })).toHaveAttribute('href', '#/')
  })

  it('accepts a pasted link, after checking it is one', async () => {
    const { user } = openQueue()
    const input = await screen.findByLabelText('None of these? Paste the right one')

    await user.type(input, 'not a link')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByText(/does not look like a YouTube Music link/)).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(endpoints.sync.resolveMismatch).not.toHaveBeenCalled()
    // Typing "k" and "j" in the field must not trigger the queue shortcuts.
    expect(deciding('Paper Planets (Live at Red Rocks)')).toBeInTheDocument()

    await user.clear(input)
    expect(screen.queryByText(/does not look like a YouTube Music link/)).not.toBeInTheDocument()
    await user.type(input, 'https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDAMVM')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(endpoints.sync.resolveMismatch).toHaveBeenCalledWith('ft-1', { videoId: 'dQw4w9WgXcQ' })
    expect(await screen.findByText('Added from the link you pasted.')).toBeInTheDocument()
  })

  it('can be worked through from the keyboard', async () => {
    const { user } = openQueue()
    const queue = await screen.findByRole('group', { name: 'Review queue, 3 tracks left' })
    expect(queue).toHaveFocus()

    await user.keyboard('j')
    expect(deciding('Hollow Coast')).toBeInTheDocument()
    await user.keyboard('k')
    expect(deciding('Paper Planets (Live at Red Rocks)')).toBeInTheDocument()
    await user.keyboard('k')
    expect(deciding('Kaleido (feat. Ines Maro)')).toBeInTheDocument()
    await user.keyboard('s')
    expect(deciding('Paper Planets (Live at Red Rocks)')).toBeInTheDocument()

    // A number with no matching result does nothing.
    await user.keyboard('5')
    expect(endpoints.sync.resolveMismatch).not.toHaveBeenCalled()

    await user.keyboard('2')
    expect(endpoints.sync.resolveMismatch).toHaveBeenCalledWith('ft-1', { videoId: 'pPl4n3tsSt2' })
    expect(await screen.findByRole('group', { name: 'Review queue, 2 tracks left' })).toHaveFocus()
  })

  it('lets the user pick a track from the queue or skip ahead', async () => {
    const { user } = openQueue()
    const queue = within(await screen.findByRole('navigation', { name: 'Tracks to review' }))
    expect(queue.getByRole('button', { name: /Paper Planets/ })).toHaveAttribute('aria-current', 'true')

    await user.click(queue.getByRole('button', { name: /Kaleido/ }))
    expect(deciding('Kaleido (feat. Ines Maro)')).toHaveTextContent('MuSync only adds on its own at 86%')
    expect(queue.getByRole('button', { name: /Kaleido/ })).toHaveAttribute('aria-current', 'true')

    await user.click(screen.getByRole('button', { name: /Skip for now/ }))
    expect(deciding('Paper Planets (Live at Red Rocks)')).toBeInTheDocument()
    expect(endpoints.sync.resolveMismatch).not.toHaveBeenCalled()
  })

  it('asks for a link when the search found nothing', async () => {
    openQueue([hollowCoast()])

    expect(await screen.findByText('Nothing was found.')).toBeInTheDocument()
    expect(screen.getByLabelText('Paste a link to the right track')).toBeInTheDocument()
    expect(screen.queryByText(/Closest on/)).not.toBeInTheDocument()
  })

  it('shows the error when the search itself failed', async () => {
    openQueue([makeReviewItem({ id: 'ft-7', reason: 'The search failed: YouTube Music answered HTTP 429', candidates: [] })])

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The search for this track failed')
    expect(alert).toHaveTextContent('YouTube Music answered HTTP 429')
  })

  it('leaves a track out for good, and moves on', async () => {
    const { user } = openQueue()
    await screen.findByRole('group', { name: 'Review queue, 3 tracks left' })

    await user.click(screen.getByRole('button', { name: 'Leave out for good' }))

    expect(endpoints.sync.dismissMismatch).toHaveBeenCalledWith('ft-1')
    expect(endpoints.sync.resolveMismatch).not.toHaveBeenCalled()
    expect(await screen.findByRole('group', { name: 'Review queue, 2 tracks left' })).toBeInTheDocument()
    expect(screen.getByText('Later syncs will leave it out too.')).toBeInTheDocument()
  })

  it('keeps the track in the queue when adding it fails', async () => {
    endpoints.sync.resolveMismatch.mockRejectedValue(httpError(502, 'YouTube Music rejected the request'))
    const { user } = openQueue()

    await user.click(await screen.findByRole('button', { name: 'Use Paper Planets (Live) by The Lanterns' }))

    expect(await screen.findByText('Could not add that track')).toBeInTheDocument()
    expect(screen.getByText('YouTube Music rejected the request')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Review queue, 3 tracks left' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Use Paper Planets (Live) by The Lanterns' })).toBeEnabled()
  })

  it('cannot accept a result that has no id to add', async () => {
    const broken = makeReviewItem({ id: 'ft-8', candidates: [{ title: 'Paper Planets', artists: ['The Lanterns'], match_score: 0.7 }] })
    openQueue([broken])

    expect(await screen.findByRole('button', { name: 'Use Paper Planets by The Lanterns' })).toBeDisabled()
  })

  it('warns that a running sync may still add tracks, and refreshes on request', async () => {
    const live = makeJob({ id: 'live', status: 'running', failed_tracks: 1, startedAgo: 60_000 })
    const { user } = openQueue([paperPlanets()], live)

    expect(await screen.findByText(/This sync is still running/)).toBeInTheDocument()
    expect(endpoints.sync.getReview).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => expect(endpoints.sync.getReview).toHaveBeenCalledTimes(2))
  })

  it('says a sync was not found', async () => {
    serve()
    renderWithProviders(<MismatchReview jobId="gone" />)

    expect(await screen.findByText('That sync was not found')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All reviews' })).toHaveAttribute('href', '#/review')
  })

  it('offers a retry when the queue cannot be loaded', async () => {
    serve({ jobs: [nightly()], review: { nightly: [paperPlanets()] } })
    endpoints.sync.getReview.mockRejectedValueOnce(httpError(500, 'Database is locked'))
    const { user } = renderWithProviders(<MismatchReview jobId="nightly" />)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not load this review')
    expect(alert).toHaveTextContent('Database is locked')

    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('group', { name: 'Review queue, 1 track left' })).toBeInTheDocument()
  })

  it('offers nothing to open in the demo, where the tracks are made up', async () => {
    setMode({ demoEntered: true })
    openQueue()

    await screen.findByRole('group', { name: 'Review queue, 3 tracks left' })
    expect(screen.queryByRole('link', { name: /Listen to/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Use Paper Planets (Live) by The Lanterns' })).toBeEnabled()
  })
})
