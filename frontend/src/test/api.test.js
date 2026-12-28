import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  api,
  API_BASE,
  connectSpotify,
  consumeAuthRedirect,
  endpoints,
  errorMessage,
  getStoredToken,
  getStoredUserId,
  getStoredUsername,
  loginWithProvider,
  setStoredAuth,
} from '../api'

// This file exercises the real module: no vi.mock('../api') here.

/** Answer every request locally and remember what was asked. */
function captureRequests() {
  const seen = []
  api.defaults.adapter = async (config) => {
    seen.push(config)
    return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
  }
  return seen
}

describe('stored sign-in', () => {
  it('falls back to the single self-hosted user when nobody is signed in', () => {
    expect(getStoredToken()).toBeNull()
    expect(getStoredUserId()).toBe('default_user')
    expect(getStoredUsername()).toBeNull()
  })

  it('remembers and forgets a session', () => {
    setStoredAuth('jwt-1', 'user-42', 'neo')
    expect(getStoredToken()).toBe('jwt-1')
    expect(getStoredUserId()).toBe('user-42')
    expect(getStoredUsername()).toBe('neo')

    setStoredAuth(null, null, null)
    expect(getStoredToken()).toBeNull()
    expect(getStoredUserId()).toBe('default_user')
    expect(getStoredUsername()).toBeNull()
  })
})

describe('consumeAuthRedirect', () => {
  it('leaves an ordinary address alone', () => {
    window.history.replaceState({}, '', '/?utm=x#/sync')
    expect(consumeAuthRedirect()).toEqual({ signedIn: false, auth: null })
    expect(window.location.search).toBe('?utm=x')
    expect(window.location.hash).toBe('#/sync')
  })

  it('stores the session a Google or GitHub sign-in hands back and removes it from the address bar', () => {
    window.history.replaceState({}, '', '/#token=jwt-1&user_id=user-42&username=neo')
    expect(consumeAuthRedirect()).toEqual({ signedIn: true, auth: null })
    expect(getStoredToken()).toBe('jwt-1')
    expect(getStoredUserId()).toBe('user-42')
    expect(getStoredUsername()).toBe('neo')
    expect(window.location.hash).toBe('')
    expect(window.location.pathname).toBe('/')
  })

  it('ignores a token without a user id', () => {
    window.history.replaceState({}, '', '/#token=jwt-1')
    expect(consumeAuthRedirect().signedIn).toBe(false)
    expect(getStoredToken()).toBeNull()
  })

  it('does not accept a session from the query string, which ends up in server logs', () => {
    window.history.replaceState({}, '', '/?token=jwt-1&user_id=user-42')
    expect(consumeAuthRedirect().signedIn).toBe(false)
    expect(getStoredToken()).toBeNull()
  })

  it.each(['spotify_success', 'spotify_failed'])('recognises the return from Spotify (%s)', (auth) => {
    window.history.replaceState({}, '', `/?auth=${auth}`)
    expect(consumeAuthRedirect()).toEqual({ signedIn: false, auth })
    expect(window.location.pathname).toBe('/')
    expect(window.location.search).toBe('')
  })

  it('returns to the screen the user left from', () => {
    sessionStorage.setItem('musync_return_to', '#/settings')
    window.history.replaceState({}, '', '/?auth=spotify_success')
    consumeAuthRedirect()
    expect(window.location.hash).toBe('#/settings')
    expect(sessionStorage.getItem('musync_return_to')).toBeNull()
  })

  it('goes to Settings when the server has no Spotify app yet', () => {
    sessionStorage.setItem('musync_return_to', '#/')
    window.history.replaceState({}, '', '/?auth=spotify_setup')
    expect(consumeAuthRedirect().auth).toBe('spotify_setup')
    expect(window.location.hash).toBe('#/settings')
  })

  it('ignores a result it does not know, and still tidies the address', () => {
    window.history.replaceState({}, '', '/?auth=something_else')
    expect(consumeAuthRedirect()).toEqual({ signedIn: false, auth: null })
    expect(window.location.search).toBe('')
  })
})

describe('requests', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('names the self-hosted user and sends no credentials when signed out', async () => {
    const seen = captureRequests()
    await endpoints.auth.status()
    await endpoints.jobs.getByUser()

    expect(seen[0].url).toBe('/api/auth/status')
    expect(seen[0].headers.Authorization).toBeUndefined()
    expect(seen[1].url).toBe('/api/jobs/user/default_user')
  })

  it('sends the bearer token; the server knows the user from it', async () => {
    setStoredAuth('jwt-1', 'user 42', 'neo')
    const seen = captureRequests()
    await endpoints.auth.status()
    await endpoints.sync.spotifyToYt()
    await endpoints.scheduler.create({ name: 'Nightly', source_service: 'spotify', target_service: 'ytmusic', interval_minutes: 1440 })

    expect(seen[0].url).toBe('/api/auth/status')
    expect(seen[0].headers.Authorization).toBe('Bearer jwt-1')
    expect(JSON.parse(seen[1].data)).toEqual({ dry_run: false })
    expect(JSON.parse(seen[2].data)).toEqual({
      name: 'Nightly',
      source_service: 'spotify',
      target_service: 'ytmusic',
      interval_minutes: 1440,
    })
  })

  it('addresses review and schedule records by id', async () => {
    const seen = captureRequests()
    await endpoints.sync.getReview('job-1')
    await endpoints.sync.resolveMismatch(7, { videoId: 'dQw4w9WgXcQ' })
    await endpoints.scheduler.update('sched-1', { enabled: false })
    await endpoints.scheduler.delete('sched-1')
    await endpoints.sync.dismissMismatch(8)
    await endpoints.jobs.cancel('job-1')
    await endpoints.connections.disconnect('ytmusic')
    await endpoints.connections.connectYtmusic('cookie: x')
    await endpoints.sync.ytToSpotify({ dryRun: true })

    expect(seen.map((config) => `${config.method} ${config.url}`)).toEqual([
      'get /api/sync/review/job-1',
      'post /api/sync/resolve/7',
      'put /api/scheduler/jobs/sched-1',
      'delete /api/scheduler/jobs/sched-1',
      'post /api/sync/dismiss/8',
      'post /api/jobs/job-1/cancel',
      'delete /api/connections/ytmusic',
      'post /api/connections/ytmusic',
      'post /api/sync/ytmusic-to-spotify',
    ])
    expect(JSON.parse(seen[1].data)).toEqual({ videoId: 'dQw4w9WgXcQ' })
    expect(JSON.parse(seen[7].data)).toEqual({ headers: 'cookie: x' })
    expect(JSON.parse(seen[8].data)).toEqual({ dry_run: true })
  })
})

describe('leaving for a provider', () => {
  it('remembers the current screen and goes to Spotify', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { hash: '#/settings', origin: 'http://localhost:3000', assign })

    await connectSpotify()

    expect(assign).toHaveBeenCalledWith(`${API_BASE}/auth/spotify/login`)
    expect(sessionStorage.getItem('musync_return_to')).toBe('#/settings')
  })

  it('takes a short-lived ticket along when signed in, never the session token', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { hash: '', origin: 'http://localhost:3000', assign })
    setStoredAuth('jwt-1', 'user-42', 'neo')
    api.defaults.adapter = async (config) => ({ data: { ticket: 'a.b/c' }, status: 200, headers: {}, config })

    await connectSpotify()

    expect(assign).toHaveBeenCalledWith(`${API_BASE}/auth/spotify/login?ticket=a.b%2Fc`)
  })

  it('goes to the identity provider for sign-in', () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { hash: '', origin: 'http://localhost:3000', assign })

    loginWithProvider('github')
    loginWithProvider('google')

    expect(assign.mock.calls).toEqual([[`${API_BASE}/auth/login/github`], [`${API_BASE}/auth/login/google`]])
  })
})

describe('errorMessage', () => {
  it("prefers the server's own explanation", () => {
    expect(errorMessage({ response: { status: 400, data: { error: 'Spotify is not connected' } }, message: 'Request failed' })).toBe(
      'Spotify is not connected',
    )
  })

  it('explains an unreachable server in plain words', () => {
    expect(errorMessage({ code: 'ERR_NETWORK', message: 'Network Error' })).toMatch(/Can't reach the MuSync server/)
  })

  it('says so when the server fails without giving a reason', () => {
    // Flask answers an unhandled exception with an HTML page, not JSON.
    const crashed = { response: { status: 500, data: '<!doctype html><title>500 Internal Server Error</title>' }, message: 'Request failed with status code 500' }
    expect(errorMessage(crashed, 'Could not start the sync.')).toBe(
      'Could not start the sync. The server ran into an error (HTTP 500). Its log has the details.',
    )
    expect(errorMessage(crashed)).toBe('The server ran into an error (HTTP 500). Its log has the details.')

    const missing = { response: { status: 404, data: '' }, message: 'Request failed with status code 404' }
    expect(errorMessage(missing, 'Could not load this review.')).toBe('Could not load this review. The server answered HTTP 404.')
  })

  it('ignores an empty or non-text "error" field', () => {
    expect(errorMessage({ response: { status: 400, data: { error: '   ' } } }, 'Could not save.')).toBe('Could not save. The server answered HTTP 400.')
    expect(errorMessage({ response: { status: 400, data: { error: { code: 7 } } } }, 'Could not save.')).toBe(
      'Could not save. The server answered HTTP 400.',
    )
  })

  it('falls back to the error text, then to a generic line', () => {
    expect(errorMessage(new Error('timeout of 5000ms exceeded'))).toBe('timeout of 5000ms exceeded')
    expect(errorMessage(null, 'Could not save.')).toBe('Could not save.')
    expect(errorMessage({})).toBe('Something went wrong. Please try again.')
  })
})
