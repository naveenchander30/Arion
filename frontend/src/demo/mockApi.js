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
    /** What is already in each target library, so that a second sync has nothing left to add. */
    present: { spotify: new Set(), ytmusic: new Set() },
    /** Tracks the visitor chose to leave out. */
    ignored: new Set(),
    /** The simulated in-flight sync, if any. */
    run: null,
  }
  const keyOf = (playlist, title) => `${playlist}|${title}`
  const entryKey = (entry) => keyOf(entry.playlist_name, entry.track_name)

  function seedJob({ id, source, target, type, startedAgo, tookMs, added, there = 0, review, status = 'success', error = null, playlists = 12 }) {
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
      already_there: there,
      dry_run: false,
      cancel_requested: false,
      preview: null,
      notes: [],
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
    added: 12,
    there: 455,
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
    error: 'YouTube Music stopped accepting requests (HTTP 429). Start the sync again later; it continues where this one ended.',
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
    const count = (outcome) => processed.filter((step) => step.outcome === outcome).length

    // Like the real orchestrator, the track total grows as each playlist is opened.
    const reached = new Set(run.script.slice(0, Math.min(total, done + 1)).map((step) => step.playlist))

    job.status = 'running'
    job.total_playlists = new Set(run.script.map((step) => step.playlist)).size
    job.total_tracks = run.script.filter((step) => reached.has(step.playlist)).length
    job.already_there = count('there')
    job.added_tracks = count('add')
    job.failed_tracks = count('review')
    job.progress_percentage = Math.round((done / total) * 100)

    if (!job.dry_run) {
      const present = state.present[job.target_service]
      processed.filter((step) => step.outcome === 'add').forEach((step) => present.add(keyOf(step.playlist, step.title)))

      // A new sync takes over the questions an earlier one left open.
      const reviews = processed.filter((step) => step.outcome === 'review')
      const open = new Set(reviews.map((step) => keyOf(step.playlist, step.title)))
      for (const other of state.jobs) {
        if (other === job || other.source_service !== job.source_service) continue
        const kept = state.review[other.id].filter((entry) => !open.has(entryKey(entry)))
        other.failed_tracks -= state.review[other.id].length - kept.length
        state.review[other.id] = kept
      }
      // Some may have been answered while the sync was still running.
      const answered = (step) => present.has(keyOf(step.playlist, step.title)) || state.ignored.has(keyOf(step.playlist, step.title))
      job.added_tracks += reviews.filter((step) => present.has(keyOf(step.playlist, step.title))).length
      state.review[job.id] = reviews
        .map((step, index) => ({ step, entry: reviewEntry(`${job.id}-ft-${index + 1}`, step.title, step.playlist) }))
        .filter(({ step }) => !answered(step))
        .map(({ entry }) => entry)
      job.failed_tracks = state.review[job.id].length
    }

    if (done >= total || job.cancel_requested) {
      if (job.dry_run && done >= total) job.preview = buildPreview(run.script)
      if (done >= total) job.progress_percentage = 100
      finish(job, done >= total ? 'success' : 'cancelled')
      return
    }

    const current = run.script[done]
    job.current_playlist_name = current.playlist
    job.current_track_name = current.title
    job.current_track_artist = current.artist
    job.current_track_image_url = current.art
  }

  function finish(job, status) {
    job.status = status
    job.completed_at = apiDate(Math.min(now(), state.run.startedAt + QUEUE_MS + state.run.script.length * STEP_MS))
    job.current_playlist_name = null
    job.current_track_name = null
    job.current_track_artist = null
    job.current_track_image_url = null
    state.run = null
  }

  function buildPreview(script) {
    return [...new Set(script.map((step) => step.playlist))].map((playlist) => {
      const steps = script.filter((step) => step.playlist === playlist)
      const count = (outcome) => steps.filter((step) => step.outcome === outcome).length
      return {
        playlist,
        creates_playlist: count('there') === 0,
        already_there: count('there'),
        to_add: count('add'),
        to_review: count('review'),
        left_out: count('left_out'),
        tracks: steps
          .filter((step) => step.outcome === 'add' || step.outcome === 'review')
          .map((step) => ({
            title: step.title,
            artists: step.artist,
            action: step.outcome,
            reason: step.outcome === 'review' ? reviewEntry('', step.title, playlist).reason : null,
          })),
      }
    })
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
    already_there: job.already_there,
    dry_run: job.dry_run,
    started_at: job.started_at,
    completed_at: job.completed_at,
  })

  function startSync(source, target, dryRun = false) {
    tick()
    if (!state.connected[source] || !state.connected[target]) {
      return reject(409, 'Connect both services before starting a sync.')
    }
    if (state.run) return reject(409, 'A sync is already running. Wait for it to finish or cancel it first.')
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
      already_there: 0,
      dry_run: dryRun,
      cancel_requested: false,
      preview: null,
      notes: [],
      started_at: apiDate(startedAt),
      completed_at: null,
      error_message: null,
      current_playlist_name: null,
      current_track_name: null,
      current_track_artist: null,
      current_track_image_url: null,
    })
    state.review[id] = []
    const outcome = (step) => {
      const key = keyOf(step.playlist, step.title)
      if (state.ignored.has(key)) return 'left_out'
      if (state.present[target].has(key)) return 'there'
      return step.review ? 'review' : 'add'
    }
    state.run = { jobId: id, startedAt, script: buildScript().map((step) => ({ ...step, outcome: outcome(step) })) }
    return reply({ job_id: id, status: 'started', dry_run: dryRun, message: dryRun ? 'Preview started' : 'Sync started in background' })
  }

  function findReviewEntry(failedTrackId) {
    for (const [jobId, entries] of Object.entries(state.review)) {
      const index = entries.findIndex((entry) => entry.id === failedTrackId)
      if (index !== -1) return { jobId, entries, index, entry: entries[index] }
    }
    return null
  }

  /** Take a review entry off its sync's list. */
  function close({ jobId, entries, index }) {
    entries.splice(index, 1)
    const job = state.jobs.find((item) => item.id === jobId)
    job.failed_tracks = Math.max(0, job.failed_tracks - 1)
    return job
  }

  const endpoints = {
    health: () => reply({ status: 'ok', service: 'MuSync 2.0 (demo)' }),

    auth: {
      register: ({ username }) => reply({ token: 'demo', user_id: 'demo_user', username }),
      login: ({ username }) => reply({ token: 'demo', user_id: 'demo_user', username }),
      status: () =>
        reply({
          user_id: 'demo_user',
          ...state.connected,
          accounts: {
            spotify: state.connected.spotify ? 'Demo listener' : null,
            ytmusic: state.connected.ytmusic ? 'Demo listener' : null,
          },
          ytmusic_allowed: true,
        }),
      googleLogin: () => '#/',
      githubLogin: () => '#/',
    },

    connections: {
      disconnect: (service) => {
        tick()
        if (state.run) return reject(409, 'A sync is running. Cancel it before you disconnect.')
        state.connected[service] = false
        return reply({ connected: false })
      },
    },

    settings: {
      getSpotify: () => reply({ ...state.spotifyKeys, redirect_uri: `${window.location.origin}/auth/spotify/callback` }),
      saveSpotify: ({ spotify_client_id: clientId, spotify_client_secret: clientSecret }) => {
        state.spotifyKeys =
          clientId && clientSecret
            ? { spotify_client_id: clientId, has_spotify_client_secret: true }
            : { spotify_client_id: null, has_spotify_client_secret: false }
        return reply({ message: 'Spotify credentials updated successfully' })
      },
    },

    sync: {
      spotifyToYt: (options) => startSync('spotify', 'ytmusic', options?.dryRun),
      ytToSpotify: (options) => startSync('ytmusic', 'spotify', options?.dryRun),
      getReview: (jobId) => {
        tick()
        if (!state.jobs.some((job) => job.id === jobId)) return reject(404, 'Job not found')
        return reply(state.review[jobId] || [])
      },
      resolveMismatch: (failedTrackId, payload) => {
        const found = findReviewEntry(failedTrackId)
        if (!found) return reject(404, 'Failed track record not found')
        if (!payload?.videoId && !payload?.uri) return reject(400, 'Must provide videoId or uri')
        const job = close(found)
        job.added_tracks += 1
        state.present[job.target_service].add(entryKey(found.entry))
        return reply({ message: 'Track resolved and added successfully', failed_track_id: failedTrackId, resolved: true }, 420)
      },
      dismissMismatch: (failedTrackId) => {
        const found = findReviewEntry(failedTrackId)
        if (!found) return reject(404, 'Failed track record not found')
        close(found)
        state.ignored.add(entryKey(found.entry))
        return reply({ failed_track_id: failedTrackId, dismissed: true })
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
      cancel: (jobId) => {
        tick()
        const job = state.jobs.find((item) => item.id === jobId)
        if (!job) return reject(404, 'Job not found')
        if (state.run?.jobId !== jobId) return reject(409, 'This sync has already ended.')
        if (job.status === 'pending') finish(job, 'cancelled')
        else job.cancel_requested = true
        return reply({ id: job.id, status: job.status, cancel_requested: job.cancel_requested })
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
      update: (scheduleId, { name, enabled, interval_minutes: interval }) => {
        const schedule = state.schedules.find((item) => item.id === scheduleId)
        if (!schedule) return reject(404, 'Job not found')
        if (name != null) schedule.name = name
        if (interval != null) schedule.interval_minutes = interval
        if (enabled != null) schedule.enabled = enabled
        schedule.next_run = schedule.enabled ? apiDate(now() + schedule.interval_minutes * 60_000) : null
        return reply(schedule)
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
