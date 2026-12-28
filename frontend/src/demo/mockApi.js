/**
 * An in-browser stand-in for the MuSync API, used in demo mode.
 *
 * It exposes the same `endpoints` shape as src/api.js and returns the same
 * response bodies as backend/api/routes.py, so every screen can be explored
 * (and a sync watched end to end) without accounts or a server. A "sync" is
 * simulated by advancing through a scripted library based on elapsed time.
 */
import { buildScript, coverArt, reviewEntry, SPOTIFY_REVIEW } from './data'

const STEP_MS = 650
const QUEUE_MS = 1200
const LATENCY_MS = 180

const HOUR = 3600_000
const DAY = 24 * HOUR

/** The backend emits naive UTC ISO strings (no trailing "Z"); do the same. */
const apiDate = (ms) => (ms == null ? null : new Date(ms).toISOString().replace('Z', ''))

function reply(data, delay = LATENCY_MS) {
  return new Promise((resolve) => {
    setTimeout(() => resolve({ data: structuredClone(data) }), delay)
  })
}

function reject(status, error) {
  return new Promise((_, fail) => {
    setTimeout(() => {
      const err = new Error(error)
      err.response = { status, data: { error } }
      fail(err)
    }, LATENCY_MS)
  })
}

export function createDemoApi({ now = () => Date.now() } = {}) {
  const t0 = now()
  let sequence = 0
  const nextId = (prefix) => `demo-${prefix}-${(sequence += 1)}`

  const state = {
    connected: { spotify: true, ytmusic: true },
    spotifyKeys: { spotify_client_id: null, has_spotify_client_secret: false },
    /** Full job records, newest first. */
    jobs: [],
    /** jobId → unresolved review entries. */
    review: {},
    schedules: [],
    /** The simulated in-flight sync, if any. */
    run: null,
  }

  function seedJob({ id, source, target, type, startedAgo, tookMs, added, review, status = 'success', error = null, playlists = 12 }) {
    const started = t0 - startedAgo
    state.jobs.push({
      id,
      status,
      job_type: type,
      source_service: source,
      target_service: target,
      progress_percentage: status === 'failed' ? 34 : 100,
      total_playlists: playlists,
      total_tracks: added + review.length,
      added_tracks: added,
      failed_tracks: review.length,
      started_at: apiDate(started),
      completed_at: apiDate(started + tookMs),
      error_message: error,
      current_playlist_name: null,
      current_track_name: null,
      current_track_artist: null,
      current_track_image_url: null,
    })
    state.review[id] = review
  }

  seedJob({
    id: 'demo-job-nightly',
    source: 'spotify',
    target: 'ytmusic',
    type: 'scheduled_sync',
    startedAgo: 6 * HOUR,
    tookMs: 312_000,
    added: 412,
    review: [
      reviewEntry('demo-ft-1', 'Paper Planets (Live at Red Rocks)', 'Late Night Drive'),
      reviewEntry('demo-ft-2', 'Slow Weather - 2011 Remaster', 'Sunday Slow'),
      reviewEntry('demo-ft-3', 'Hollow Coast', 'Sunday Slow'),
      reviewEntry('demo-ft-4', 'Kaleido (feat. Ines Maro)', 'Gym'),
    ],
  })
  seedJob({
    id: 'demo-job-yt',
    source: 'ytmusic',
    target: 'spotify',
    type: 'sync',
    startedAgo: 26 * HOUR,
    tookMs: 74_000,
    added: 86,
    review: SPOTIFY_REVIEW.map((entry) => ({ ...entry })),
    playlists: 3,
  })
  seedJob({
    id: 'demo-job-failed',
    source: 'spotify',
    target: 'ytmusic',
    type: 'sync',
    startedAgo: 3 * DAY,
    tookMs: 41_000,
    added: 57,
    review: [],
    status: 'failed',
    error: 'YouTube Music API error: Server returned HTTP 429: Too Many Requests.',
  })
  seedJob({
    id: 'demo-job-first',
    source: 'spotify',
    target: 'ytmusic',
    type: 'sync',
    startedAgo: 4 * DAY,
    tookMs: 298_000,
    added: 398,
    review: [],
  })

  state.schedules = [
    {
      id: 'demo-schedule-nightly',
      name: 'Nightly mirror',
      source_service: 'spotify',
      target_service: 'ytmusic',
      interval_minutes: 1440,
      enabled: true,
      last_run: apiDate(t0 - 6 * HOUR),
      next_run: apiDate(t0 + 18 * HOUR),
    },
    {
      id: 'demo-schedule-discoveries',
      name: 'Discoveries back to Spotify',
      source_service: 'ytmusic',
      target_service: 'spotify',
      interval_minutes: 360,
      enabled: false,
      last_run: apiDate(t0 - 26 * HOUR),
      next_run: null,
    },
  ]

  /** Advance the simulated sync to wherever elapsed time says it should be. */
  function tick() {
    const run = state.run
    if (!run) return
    const job = state.jobs.find((item) => item.id === run.jobId)
    const elapsed = now() - run.startedAt
    if (elapsed < QUEUE_MS) return

    const total = run.script.length
    const done = Math.min(total, Math.floor((elapsed - QUEUE_MS) / STEP_MS))
    const processed = run.script.slice(0, done)
    const reviewSteps = processed.filter((step) => step.review)

    // Like the real orchestrator, the track total grows as each playlist is opened.
    const reached = new Set(run.script.slice(0, Math.min(total, done + 1)).map((step) => step.playlist))

    job.status = 'running'
    job.total_playlists = new Set(run.script.map((step) => step.playlist)).size
    job.total_tracks = run.script.filter((step) => reached.has(step.playlist)).length
    job.added_tracks = done - reviewSteps.length
    job.failed_tracks = reviewSteps.length
    job.progress_percentage = Math.round((done / total) * 100)
    state.review[job.id] = reviewSteps.map((step, index) => reviewEntry(`${job.id}-ft-${index + 1}`, step.title, step.playlist))

    if (done >= total) {
      job.status = 'success'
      job.progress_percentage = 100
      job.completed_at = apiDate(run.startedAt + QUEUE_MS + total * STEP_MS)
      job.current_playlist_name = null
      job.current_track_name = null
      job.current_track_artist = null
      job.current_track_image_url = null
      state.run = null
      return
    }

    const current = run.script[done]
    job.current_playlist_name = current.playlist
    job.current_track_name = current.title
    job.current_track_artist = current.artist
    job.current_track_image_url = current.art
  }

  const listItem = (job) => ({
    id: job.id,
    status: job.status,
    job_type: job.job_type,
    source_service: job.source_service,
    target_service: job.target_service,
    progress_percentage: job.progress_percentage,
    added_tracks: job.added_tracks,
    failed_tracks: job.failed_tracks,
    started_at: job.started_at,
    completed_at: job.completed_at,
  })

  function startSync(source, target) {
    tick()
    if (!state.connected[source] || !state.connected[target]) {
      return reject(400, 'Connect both services before starting a sync.')
    }
    const id = nextId('job')
    const startedAt = now()
    state.jobs.unshift({
      id,
      status: 'pending',
      job_type: 'sync',
      source_service: source,
      target_service: target,
      progress_percentage: 0,
      total_playlists: 0,
      total_tracks: 0,
      added_tracks: 0,
      failed_tracks: 0,
      started_at: apiDate(startedAt),
      completed_at: null,
      error_message: null,
      current_playlist_name: null,
      current_track_name: null,
      current_track_artist: null,
      current_track_image_url: null,
    })
    state.review[id] = []
    state.run = { jobId: id, startedAt, script: buildScript() }
    return reply({ job_id: id, status: 'started', message: 'Sync started in background' })
  }

  function findReviewEntry(failedTrackId) {
    for (const [jobId, entries] of Object.entries(state.review)) {
      const index = entries.findIndex((entry) => entry.id === failedTrackId)
      if (index !== -1) return { jobId, entries, index }
    }
    return null
  }

  const endpoints = {
    health: () => reply({ status: 'ok', service: 'MuSync 2.0 (demo)' }),

    auth: {
      register: ({ username }) => reply({ token: 'demo', user_id: 'demo_user', username }),
      login: ({ username }) => reply({ token: 'demo', user_id: 'demo_user', username }),
      status: () => reply({ user_id: 'demo_user', ...state.connected }),
      spotifyLogin: () => '#/settings',
      ytmusicLogin: () => '#/settings',
      googleLogin: () => '#/',
      githubLogin: () => '#/',
    },

    settings: {
      getSpotify: () => reply(state.spotifyKeys),
      saveSpotify: ({ spotify_client_id: clientId, spotify_client_secret: clientSecret }) => {
        state.spotifyKeys =
          clientId && clientSecret
            ? { spotify_client_id: clientId, has_spotify_client_secret: true }
            : { spotify_client_id: null, has_spotify_client_secret: false }
        return reply({ message: 'Spotify credentials updated successfully' })
      },
    },

    sync: {
      spotifyToYt: () => startSync('spotify', 'ytmusic'),
      ytToSpotify: () => startSync('ytmusic', 'spotify'),
      getReview: (jobId) => {
        tick()
        if (!state.jobs.some((job) => job.id === jobId)) return reject(404, 'Job not found')
        return reply(state.review[jobId] || [])
      },
      resolveMismatch: (failedTrackId, payload) => {
        const found = findReviewEntry(failedTrackId)
        if (!found) return reject(404, 'Failed track record not found')
        if (!payload?.videoId && !payload?.uri) return reject(400, 'Must provide videoId or uri')
        found.entries.splice(found.index, 1)
        const job = state.jobs.find((item) => item.id === found.jobId)
        if (job) {
          job.failed_tracks = Math.max(0, job.failed_tracks - 1)
          job.added_tracks += 1
        }
        return reply({ message: 'Track resolved and added successfully', failed_track_id: failedTrackId, resolved: true }, 420)
      },
    },

    jobs: {
      getById: (jobId) => {
        tick()
        const job = state.jobs.find((item) => item.id === jobId)
        return job ? reply(job) : reject(404, 'Job not found')
      },
      getByUser: () => {
        tick()
        return reply(state.jobs.map(listItem))
      },
    },

    scheduler: {
      create: ({ name, source_service: source, target_service: target, interval_minutes: interval = 60 }) => {
        if (!name || !source || !target) return reject(400, 'Missing required fields')
        const schedule = {
          id: nextId('schedule'),
          name,
          source_service: source,
          target_service: target,
          interval_minutes: interval,
          enabled: true,
          last_run: null,
          next_run: apiDate(now() + interval * 60_000),
        }
        state.schedules.push(schedule)
        return reply({
          job_id: schedule.id,
          name: schedule.name,
          interval_minutes: schedule.interval_minutes,
          enabled: true,
          next_run: schedule.next_run,
        })
      },
      getByUser: () => reply(state.schedules),
      update: (scheduleId, { enabled, interval_minutes: interval }) => {
        const schedule = state.schedules.find((item) => item.id === scheduleId)
        if (!schedule) return reject(404, 'Job not found')
        if (interval != null) schedule.interval_minutes = interval
        if (enabled != null) schedule.enabled = enabled
        schedule.next_run = schedule.enabled ? apiDate(now() + schedule.interval_minutes * 60_000) : null
        return reply({ id: schedule.id, enabled: schedule.enabled, interval_minutes: schedule.interval_minutes })
      },
      delete: (scheduleId) => {
        const index = state.schedules.findIndex((item) => item.id === scheduleId)
        if (index === -1) return reject(404, 'Job not found')
        state.schedules.splice(index, 1)
        return reply({ message: 'Job deleted' })
      },
    },
  }

  /** Demo-only controls that have no API equivalent (OAuth happens off-site in the real app). */
  const controls = {
    setConnected(service, value) {
      state.connected[service] = value
    },
  }

  return { endpoints, controls }
}

export { coverArt }
