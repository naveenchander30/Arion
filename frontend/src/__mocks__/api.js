/**
 * Test double for src/api.js. A test file opts in with `vi.mock('../api')`.
 *
 * The pure helpers (storage, error messages, redirect parsing) stay real.
 * Everything that would hit the network or leave the page is a stub that a
 * test can program, and the build-time mode flags can be switched per test.
 */
import { vi } from 'vitest'

const actual = await vi.importActual('../api')

export const { getStoredToken, getStoredUserId, getStoredUsername, setStoredAuth, consumeAuthRedirect, errorMessage } = actual

export const API_BASE = 'http://arion.test'

// `let` so a test can flip the mode; importers see the change (live bindings).
export let IS_HOSTED = false
export let DEMO_LOCKED = false
export let DEMO_ENTERED = false
export let IS_DEMO = false

export const enterDemo = vi.fn()
export const exitDemo = vi.fn()
export const connectDemo = vi.fn()
export const connectSpotify = vi.fn()
export const loginWithProvider = vi.fn()

export const endpoints = {
  health: vi.fn(),
  auth: {
    register: vi.fn(),
    login: vi.fn(),
    status: vi.fn(),
    providers: vi.fn(),
    googleLogin: vi.fn(),
    githubLogin: vi.fn(),
  },
  connections: { spotifyTicket: vi.fn(), connectYtmusic: vi.fn(), disconnect: vi.fn() },
  settings: { getSpotify: vi.fn(), saveSpotify: vi.fn() },
  sync: { spotifyToYt: vi.fn(), ytToSpotify: vi.fn(), getReview: vi.fn(), resolveMismatch: vi.fn(), dismissMismatch: vi.fn() },
  jobs: { getById: vi.fn(), getByUser: vi.fn(), cancel: vi.fn() },
  scheduler: { create: vi.fn(), getByUser: vi.fn(), update: vi.fn(), delete: vi.fn() },
}

export const api = { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }

const ok = (data) => Promise.resolve({ data })

/**
 * An error shaped like the one axios throws for an HTTP error response.
 * Pass `null` as the message for a response with no JSON body, which is what
 * Flask sends for an unhandled exception.
 */
export function httpError(status, message = 'Request failed') {
  const error = new Error(`Request failed with status code ${status}`)
  error.response = { status, data: message === null ? '<!doctype html><title>Server Error</title>' : { error: message } }
  return error
}

/** An error shaped like the one axios throws when the server cannot be reached. */
export function networkError() {
  const error = new Error('Network Error')
  error.code = 'ERR_NETWORK'
  return error
}

function eachStub(node, visit) {
  for (const value of Object.values(node)) {
    if (vi.isMockFunction(value)) visit(value)
    else if (value && typeof value === 'object') eachStub(value, visit)
  }
}

/**
 * Describe what the server holds; the read endpoints answer from it.
 *   serve({ connections, accounts, ytmusicAllowed, jobs, details, review, schedules, spotifyKeys })
 * `jobs` is what GET /api/jobs/user/:id lists. `details` maps a job id to the
 * fuller GET /api/jobs/:id body and falls back to the list entry.
 */
export function serve({
  connections = { spotify: true, ytmusic: true },
  accounts = { spotify: null, ytmusic: null },
  ytmusicAllowed = true,
  jobs = [],
  details = {},
  review = {},
  schedules = [],
  spotifyKeys = { spotify_client_id: null, has_spotify_client_secret: false },
} = {}) {
  endpoints.auth.status.mockImplementation(() => 
    ok({ user_id: 'default_user', ...connections, accounts, ytmusic_allowed: ytmusicAllowed }),
  )
  endpoints.jobs.getByUser.mockImplementation(() => ok(jobs))
  endpoints.jobs.getById.mockImplementation((jobId) => {
    const job = details[jobId] || jobs.find((item) => item.id === jobId)
    return job ? ok(job) : Promise.reject(httpError(404, 'Job not found'))
  })
  endpoints.sync.getReview.mockImplementation((jobId) => ok(review[jobId] || []))
  endpoints.scheduler.getByUser.mockImplementation(() => ok(schedules))
  endpoints.settings.getSpotify.mockImplementation(() =>
    ok({ ...spotifyKeys, redirect_uri: `${API_BASE}/auth/spotify/callback` }),
  )
}

/** Pretend this build was made with VITE_HOSTED_MODE / VITE_DEMO_MODE, or that the visitor opened the demo. */
export function setMode({ hosted = false, demoLocked = false, demoEntered = false } = {}) {
  IS_HOSTED = hosted
  DEMO_LOCKED = demoLocked
  DEMO_ENTERED = demoEntered
  IS_DEMO = demoLocked || demoEntered
}

/** Back to a connected, empty, self-hosted server. Call in beforeEach. */
export function resetApiMock() {
  eachStub({ endpoints, api, enterDemo, exitDemo, connectDemo, connectSpotify, loginWithProvider }, (stub) => stub.mockReset())
  setMode()
  serve()
  endpoints.health.mockImplementation(() => ok({ status: 'ok' }))
  endpoints.auth.providers.mockImplementation(() => ok({ google: true, github: true }))
  for (const write of [
    endpoints.auth.register,
    endpoints.auth.login,
    endpoints.settings.saveSpotify,
    endpoints.sync.spotifyToYt,
    endpoints.sync.ytToSpotify,
    endpoints.sync.resolveMismatch,
    endpoints.sync.dismissMismatch,
    endpoints.jobs.cancel,
    endpoints.connections.connectYtmusic,
    endpoints.connections.disconnect,
    endpoints.scheduler.create,
    endpoints.scheduler.update,
    endpoints.scheduler.delete,
  ]) {
    write.mockImplementation(() => ok({}))
  }
}

resetApiMock()
