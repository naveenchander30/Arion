import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '../components/ui/Toast'
import { AppDataProvider } from '../lib/appData'
import { ThemeProvider } from '../lib/theme'
import { ConnectProvider } from '../lib/useConnect'

/** The moment every time-dependent test pretends it is: 27 May 2026, 12:00 UTC. */
export const NOW = Date.UTC(2026, 4, 27, 12, 0, 0)

/** A naive UTC timestamp, the way the backend serialises them: no trailing "Z". */
export const apiTime = (msBeforeNow) => new Date(NOW - msBeforeNow).toISOString().replace('Z', '')

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

/**
 * Render inside the providers every screen expects. Screens that read shared
 * server state also need <AppDataProvider>; pass `appData: false` for
 * components that take everything through props.
 */
export function renderWithProviders(ui, { appData = true, onUnauthorized } = {}) {
  const user = userEvent.setup()
  const tree = appData ? (
    <AppDataProvider onUnauthorized={onUnauthorized}>
      <ConnectProvider>{ui}</ConnectProvider>
    </AppDataProvider>
  ) : (
    ui
  )
  const view = render(
    <ThemeProvider>
      <ToastProvider>{tree}</ToastProvider>
    </ThemeProvider>,
  )
  return { user, ...view }
}

let sequence = 0

/** An entry of GET /api/jobs/user/:id. Finished five minutes after it started unless told otherwise. */
export function makeJob(overrides = {}) {
  sequence += 1
  const { startedAgo = HOUR, ...rest } = overrides
  const active = rest.status === 'running' || rest.status === 'pending'
  return {
    id: `job-${sequence}`,
    status: 'success',
    job_type: 'sync',
    source_service: 'spotify',
    target_service: 'ytmusic',
    progress_percentage: active ? 0 : 100,
    added_tracks: 0,
    failed_tracks: 0,
    already_there: 0,
    dry_run: false,
    started_at: apiTime(startedAgo),
    completed_at: active ? null : apiTime(startedAgo - 5 * MINUTE),
    ...rest,
  }
}

/** An entry of GET /api/sync/review/:jobId for a YouTube Music target. */
export function makeReviewItem(overrides = {}) {
  sequence += 1
  return {
    id: `ft-${sequence}`,
    track_name: 'Paper Planets (Live at Red Rocks)',
    artist_names: 'The Lanterns',
    reason: '64 s longer',
    playlist_name: 'Late Night Drive',
    query_album_name: 'Live at Red Rocks',
    query_isrc: 'XXLT02400311',
    candidates: [
      {
        title: 'Paper Planets (Live)',
        artists: ['The Lanterns'],
        album_name: 'Red Rocks Sessions',
        duration_ms: 318_000,
        thumbnail_url: '',
        videoId: 'pPl4n3tsLv1',
        videoType: 'MUSIC_VIDEO_TYPE_ATV',
        match_score: 0.84,
        reasons: ['64 s longer'],
      },
      {
        title: 'Paper Planets',
        artists: ['The Lanterns'],
        album_name: 'Paper Planets',
        duration_ms: 221_000,
        thumbnail_url: '',
        videoId: 'pPl4n3tsSt2',
        videoType: 'MUSIC_VIDEO_TYPE_ATV',
        match_score: 0.6,
        reasons: ['Not the live version', '33 s shorter'],
      },
    ],
    ...overrides,
  }
}
