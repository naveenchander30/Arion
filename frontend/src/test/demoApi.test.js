import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildScript } from '../demo/data'
import { createDemoApi } from '../demo/mockApi'
import { parseApiDate } from '../lib/format'

/**
 * The demo stands in for the real server, so it has to answer the way
 * backend/api/routes.py does. These tests pin that contract.
 */
const T0 = Date.UTC(2026, 4, 27, 12, 0, 0)

/** The demo replies after a short delay; let it pass and return the response body. */
async function settle(promise) {
  const outcome = promise.then(
    (response) => ({ data: response.data }),
    (error) => ({ error }),
  )
  await vi.advanceTimersByTimeAsync(500)
  return outcome
}

const ok = async (promise) => (await settle(promise)).data
const failure = async (promise) => (await settle(promise)).error

describe('demo API', () => {
  let demo

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(T0)
    demo = createDemoApi()
  })

  it('lists jobs with the same fields as GET /api/jobs/user/:id', async () => {
    const jobs = await ok(demo.endpoints.jobs.getByUser())
    expect(jobs.length).toBeGreaterThan(0)
    for (const job of jobs) {
      expect(Object.keys(job).sort()).toEqual(
        [
          'added_tracks',
          'already_there',
          'completed_at',
          'dry_run',
          'failed_tracks',
          'id',
          'job_type',
          'progress_percentage',
          'source_service',
          'started_at',
          'status',
          'target_service',
        ].sort(),
      )
    }
  })

  it('adds the live fields and the error text on GET /api/jobs/:id', async () => {
    const [first] = await ok(demo.endpoints.jobs.getByUser())
    const detail = await ok(demo.endpoints.jobs.getById(first.id))
    expect(detail).toEqual(
      expect.objectContaining({
        total_playlists: expect.any(Number),
        total_tracks: expect.any(Number),
        error_message: null,
        current_track_name: null,
      }),
    )
  })

  it('serialises times like the backend: UTC without a zone suffix', async () => {
    const [first] = await ok(demo.endpoints.jobs.getByUser())
    expect(first.started_at).not.toMatch(/Z$/)
    expect(parseApiDate(first.started_at).getTime()).toBe(T0 - 6 * 3600_000)
  })

  it('answers 404 for a job that does not exist', async () => {
    expect((await failure(demo.endpoints.jobs.getById('missing'))).response.status).toBe(404)
    expect((await failure(demo.endpoints.sync.getReview('missing'))).response.status).toBe(404)
  })

  it('walks a sync from queued to running to done', async () => {
    const script = buildScript()
    const held = script.filter((step) => step.review).length

    const started = await ok(demo.endpoints.sync.spotifyToYt())
    expect(started).toEqual({ job_id: expect.any(String), status: 'started', dry_run: false, message: expect.any(String) })

    let [job] = await ok(demo.endpoints.jobs.getByUser())
    expect(job).toMatchObject({ id: started.job_id, status: 'pending', progress_percentage: 0, completed_at: null })

    await vi.advanceTimersByTimeAsync(5000)
    const running = await ok(demo.endpoints.jobs.getById(started.job_id))
    expect(running.status).toBe('running')
    expect(running.current_track_name).toEqual(expect.any(String))
    expect(running.current_playlist_name).toEqual(expect.any(String))
    expect(running.progress_percentage).toBeGreaterThan(0)
    expect(running.progress_percentage).toBeLessThan(100)
    expect(running.total_playlists).toBe(3)

    await vi.advanceTimersByTimeAsync(60_000)
    ;[job] = await ok(demo.endpoints.jobs.getByUser())
    expect(job).toMatchObject({ status: 'success', progress_percentage: 100, added_tracks: script.length - held, failed_tracks: held })
    expect(job.completed_at).not.toBeNull()

    const review = await ok(demo.endpoints.sync.getReview(started.job_id))
    expect(review).toHaveLength(held)
    expect(review[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        track_name: expect.any(String),
        artist_names: expect.any(String),
        reason: expect.any(String),
        playlist_name: expect.any(String),
        candidates: expect.any(Array),
      }),
    )
  })

  it('refuses to start a sync while a service is disconnected', async () => {
    demo.controls.setConnected('ytmusic', false)
    const error = await failure(demo.endpoints.sync.spotifyToYt())
    expect(error.response.status).toBe(409)

    expect(await ok(demo.endpoints.auth.status())).toMatchObject({ spotify: true, ytmusic: false, accounts: { ytmusic: null } })
  })

  it('moves a resolved track from "to review" to "matched"', async () => {
    const before = await ok(demo.endpoints.jobs.getById('demo-job-nightly'))
    const [entry] = await ok(demo.endpoints.sync.getReview('demo-job-nightly'))

    const result = await ok(demo.endpoints.sync.resolveMismatch(entry.id, { videoId: entry.candidates[0].videoId }))
    expect(result).toMatchObject({ failed_track_id: entry.id, resolved: true })

    const after = await ok(demo.endpoints.jobs.getById('demo-job-nightly'))
    expect(after.failed_tracks).toBe(before.failed_tracks - 1)
    expect(after.added_tracks).toBe(before.added_tracks + 1)
    const remaining = await ok(demo.endpoints.sync.getReview('demo-job-nightly'))
    expect(remaining.map((item) => item.id)).not.toContain(entry.id)
  })

  it('rejects a resolve with no track or for an unknown record, as the server does', async () => {
    const [entry] = await ok(demo.endpoints.sync.getReview('demo-job-nightly'))
    expect((await failure(demo.endpoints.sync.resolveMismatch(entry.id, {}))).response.status).toBe(400)
    expect((await failure(demo.endpoints.sync.resolveMismatch('nope', { videoId: 'x' }))).response.status).toBe(404)
  })

  it('offers Spotify URIs when Spotify is the target', async () => {
    const [entry] = await ok(demo.endpoints.sync.getReview('demo-job-yt'))
    expect(entry.candidates[0].uri).toMatch(/^spotify:track:[0-9A-Za-z]{22}$/)
    expect(entry.candidates[0].videoId).toBeUndefined()
  })

  it('creates, pauses, re-paces and deletes a schedule', async () => {
    const created = await ok(
      demo.endpoints.scheduler.create({ name: 'Weekly', source_service: 'spotify', target_service: 'ytmusic', interval_minutes: 10080 }),
    )
    expect(created).toMatchObject({ job_id: expect.any(String), name: 'Weekly', interval_minutes: 10080, enabled: true })

    let schedules = await ok(demo.endpoints.scheduler.getByUser())
    // A new record must not reuse the id of a sample one.
    expect(new Set(schedules.map((item) => item.id)).size).toBe(schedules.length)
    const weekly = schedules.find((item) => item.id === created.job_id)
    expect(parseApiDate(weekly.next_run).getTime()).toBeGreaterThan(T0 + 6 * 24 * 3600_000)
    expect(weekly.last_run).toBeNull()

    await ok(demo.endpoints.scheduler.update(weekly.id, { enabled: false }))
    schedules = await ok(demo.endpoints.scheduler.getByUser())
    expect(schedules.find((item) => item.id === weekly.id)).toMatchObject({ enabled: false, next_run: null })

    await ok(demo.endpoints.scheduler.update(weekly.id, { enabled: true, interval_minutes: 60 }))
    schedules = await ok(demo.endpoints.scheduler.getByUser())
    expect(schedules.find((item) => item.id === weekly.id)).toMatchObject({ enabled: true, interval_minutes: 60 })

    await ok(demo.endpoints.scheduler.delete(weekly.id))
    schedules = await ok(demo.endpoints.scheduler.getByUser())
    expect(schedules.map((item) => item.id)).not.toContain(weekly.id)
    expect((await failure(demo.endpoints.scheduler.delete(weekly.id))).response.status).toBe(404)
  })

  it('requires a name and both services for a schedule', async () => {
    expect((await failure(demo.endpoints.scheduler.create({ name: '', source_service: 'spotify', target_service: 'ytmusic' }))).response.status).toBe(400)
  })

  it('clears both Spotify keys when either is missing, as the server does', async () => {
    await ok(demo.endpoints.settings.saveSpotify({ spotify_client_id: 'abc', spotify_client_secret: 's3cret' }))
    expect(await ok(demo.endpoints.settings.getSpotify())).toMatchObject({ spotify_client_id: 'abc', has_spotify_client_secret: true })

    await ok(demo.endpoints.settings.saveSpotify({ spotify_client_id: 'abc', spotify_client_secret: '' }))
    expect(await ok(demo.endpoints.settings.getSpotify())).toMatchObject({ spotify_client_id: null, has_spotify_client_secret: false })
  })

  const finish = () => vi.advanceTimersByTimeAsync(60_000)

  it('previews without changing anything, then adds exactly what it announced', async () => {
    const { job_id: previewId } = await ok(demo.endpoints.sync.spotifyToYt({ dryRun: true }))
    await finish()
    const preview = await ok(demo.endpoints.jobs.getById(previewId))
    expect(preview).toMatchObject({ status: 'success', dry_run: true })
    expect(preview.preview).toHaveLength(3)
    expect(preview.preview.reduce((sum, entry) => sum + entry.to_add, 0)).toBe(preview.added_tracks)
    expect(await ok(demo.endpoints.sync.getReview(previewId))).toEqual([])

    const { job_id: syncId } = await ok(demo.endpoints.sync.spotifyToYt())
    await finish()
    expect((await ok(demo.endpoints.jobs.getById(syncId))).added_tracks).toBe(preview.added_tracks)
  })

  it('adds nothing the second time, and takes over the open questions', async () => {
    const first = await ok(demo.endpoints.sync.spotifyToYt())
    await finish()
    const { added_tracks: added, failed_tracks: held } = await ok(demo.endpoints.jobs.getById(first.job_id))
    // The sample sync had asked about the same tracks.
    expect((await ok(demo.endpoints.jobs.getById('demo-job-nightly'))).failed_tracks).toBe(0)

    const [chosen, dropped] = await ok(demo.endpoints.sync.getReview(first.job_id))
    await ok(demo.endpoints.sync.resolveMismatch(chosen.id, { videoId: 'x' }))
    await ok(demo.endpoints.sync.dismissMismatch(dropped.id))

    const second = await ok(demo.endpoints.sync.spotifyToYt())
    await finish()
    expect(await ok(demo.endpoints.jobs.getById(second.job_id))).toMatchObject({
      added_tracks: 0,
      already_there: added + 1,
      failed_tracks: held - 2,
    })
    expect((await ok(demo.endpoints.jobs.getById(first.job_id))).failed_tracks).toBe(0)
  })

  it('runs one sync at a time, and cancels it on request', async () => {
    const { job_id: id } = await ok(demo.endpoints.sync.spotifyToYt())
    await vi.advanceTimersByTimeAsync(5000)
    expect((await failure(demo.endpoints.sync.ytToSpotify())).response.status).toBe(409)
    expect((await failure(demo.endpoints.connections.disconnect('spotify'))).response.status).toBe(409)

    expect(await ok(demo.endpoints.jobs.cancel(id))).toMatchObject({ cancel_requested: true })
    const job = await ok(demo.endpoints.jobs.getById(id))
    expect(job.status).toBe('cancelled')
    expect(job.added_tracks).toBeGreaterThan(0)
    expect(job.progress_percentage).toBeLessThan(100)
    expect((await failure(demo.endpoints.jobs.cancel(id))).response.status).toBe(409)
  })

  it('renames a schedule', async () => {
    const [schedule] = await ok(demo.endpoints.scheduler.getByUser())
    expect(await ok(demo.endpoints.scheduler.update(schedule.id, { name: 'Mirror' }))).toMatchObject({ name: 'Mirror' })
  })

  it('hands out copies, so a screen cannot change the stored data by accident', async () => {
    const [first] = await ok(demo.endpoints.jobs.getByUser())
    first.added_tracks = -1
    const [again] = await ok(demo.endpoints.jobs.getByUser())
    expect(again.added_tracks).not.toBe(-1)
  })
})
