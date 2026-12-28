import axios from 'axios'
import { createDemoApi } from './demo/mockApi'

/**
 * Where the API lives.
 * - VITE_API_URL wins when set (e.g. frontend on Vercel, API elsewhere).
 * - `npm run dev` talks to a local backend on :5001.
 * - A production build with no VITE_API_URL uses the page's own origin, which
 *   is right whenever Flask serves the built frontend (the Docker image), on
 *   localhost or on a real domain.
 */
const API_BASE = (import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:5001' : '')).replace(/\/$/, '')

export const IS_HOSTED = import.meta.env.VITE_HOSTED_MODE === 'true'

const TOKEN_KEY = 'arion_token'
const USER_ID_KEY = 'arion_user_id'
const USERNAME_KEY = 'arion_username'
const DEMO_KEY = 'arion_demo'
const RETURN_KEY = 'arion_return_to'

function read(storage, key) {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

function write(storage, key, value) {
  try {
    if (value) storage.setItem(key, value)
    else storage.removeItem(key)
  } catch {
    // Storage may be blocked; the app still works for this page load.
  }
}

export const getStoredToken = () => read(localStorage, TOKEN_KEY)
export const getStoredUserId = () => read(localStorage, USER_ID_KEY) || 'default_user'
export const getStoredUsername = () => read(localStorage, USERNAME_KEY)

export const setStoredAuth = (token, userId, username) => {
  write(localStorage, TOKEN_KEY, token)
  write(localStorage, USER_ID_KEY, userId)
  write(localStorage, USERNAME_KEY, token ? username : null)
}

/**
 * Demo mode swaps the network layer for an in-browser simulation with sample
 * data. It is on for a whole deployment when VITE_DEMO_MODE=true, or for one
 * browser tab after the visitor chooses "Try the demo".
 */
export const DEMO_LOCKED = import.meta.env.VITE_DEMO_MODE === 'true'
/** True once the visitor has opened the demo in this tab. */
export const DEMO_ENTERED = read(sessionStorage, DEMO_KEY) === '1'
export const IS_DEMO = DEMO_LOCKED || DEMO_ENTERED

export function enterDemo() {
  write(sessionStorage, DEMO_KEY, '1')
  window.location.hash = '#/'
  window.location.reload()
}

export function exitDemo() {
  write(sessionStorage, DEMO_KEY, null)
  window.location.hash = ''
  window.location.reload()
}

/**
 * Read what an OAuth redirect left in the address bar, store it and tidy the
 * URL. Call once, before the first render.
 *  - /#token=…&user_id=…&username=…   after Google or GitHub sign-in (hosted mode)
 *  - /?auth=spotify_success           after connecting Spotify; also spotify_failed,
 *                                     and spotify_setup when the server has no Spotify app
 * Returns { signedIn, auth } where `auth` is one of those values or null.
 */
export function consumeAuthRedirect() {
  const params = new URLSearchParams(window.location.search)
  const result = { signedIn: false, auth: null }

  // The session arrives in the fragment, which browsers never send to a server or a log.
  const session = new URLSearchParams(window.location.hash.slice(1))
  const token = session.get('token')
  const userId = session.get('user_id')
  if (token && userId) {
    setStoredAuth(token, userId, session.get('username'))
    result.signedIn = true
  }

  const auth = params.get('auth')
  if (['spotify_success', 'spotify_failed', 'spotify_setup'].includes(auth)) result.auth = auth

  if (result.signedIn || auth) {
    // Go back to the screen the user was on when they left to connect.
    const returnTo = read(sessionStorage, RETURN_KEY)
    write(sessionStorage, RETURN_KEY, null)
    let hash = window.location.hash
    if (result.signedIn) hash = ''
    else if (auth === 'spotify_setup') hash = '#/settings'
    else if (returnTo) hash = returnTo
    window.history.replaceState({}, document.title, `${import.meta.env.BASE_URL}${hash}`)
  }

  return result
}

export const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
})

// Attach the JWT (hosted mode) to every request.
api.interceptors.request.use((config) => {
  const token = getStoredToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

const liveEndpoints = {
  health: () => api.get('/api/health'),

  auth: {
    register: (data) => api.post('/auth/register', data),
    login: (data) => api.post('/auth/login', data),
    status: () => api.get('/api/auth/status'),
    providers: () => api.get('/auth/login/providers'),
    googleLogin: () => `${API_BASE}/auth/login/google`,
    githubLogin: () => `${API_BASE}/auth/login/github`,
  },

  connections: {
    spotifyTicket: () => api.post('/api/connections/spotify/ticket'),
    connectYtmusic: (headers) => api.post('/api/connections/ytmusic', { headers }),
    disconnect: (service) => api.delete(`/api/connections/${service}`),
  },

  settings: {
    getSpotify: () => api.get('/api/settings/spotify'),
    saveSpotify: (data) => api.post('/api/settings/spotify', data),
  },

  sync: {
    spotifyToYt: (options) => api.post('/api/sync/spotify-to-ytmusic', { dry_run: Boolean(options?.dryRun) }),
    ytToSpotify: (options) => api.post('/api/sync/ytmusic-to-spotify', { dry_run: Boolean(options?.dryRun) }),
    getReview: (jobId) => api.get(`/api/sync/review/${jobId}`),
    resolveMismatch: (failedTrackId, data) => api.post(`/api/sync/resolve/${failedTrackId}`, data),
    dismissMismatch: (failedTrackId) => api.post(`/api/sync/dismiss/${failedTrackId}`),
  },

  jobs: {
    getById: (jobId) => api.get(`/api/jobs/${jobId}`),
    getByUser: () => api.get(`/api/jobs/user/${encodeURIComponent(getStoredUserId())}`),
    cancel: (jobId) => api.post(`/api/jobs/${jobId}/cancel`),
  },

  scheduler: {
    create: (data) => api.post('/api/scheduler/create', data),
    getByUser: () => api.get(`/api/scheduler/jobs/${encodeURIComponent(getStoredUserId())}`),
    update: (jobId, data) => api.put(`/api/scheduler/jobs/${jobId}`, data),
    delete: (jobId) => api.delete(`/api/scheduler/jobs/${jobId}`),
  },
}

const demo = IS_DEMO ? createDemoApi() : null

export const endpoints = demo ? demo.endpoints : liveEndpoints

/** Demo mode: flip the simulated connection. */
export function connectDemo(service) {
  demo.controls.setConnected(service, true)
}

/** Leave the page for Spotify's consent screen. */
export async function connectSpotify() {
  let query = ''
  if (getStoredToken()) {
    // A page load cannot carry the Authorization header, so take a one-minute ticket along.
    const { data } = await endpoints.connections.spotifyTicket()
    query = `?ticket=${encodeURIComponent(data.ticket)}`
  }
  write(sessionStorage, RETURN_KEY, window.location.hash)
  window.location.assign(`${API_BASE}/auth/spotify/login${query}`)
}

/** Sign-in with an identity provider (hosted mode). Leaves the page. */
export function loginWithProvider(provider) {
  const url = provider === 'google' ? endpoints.auth.googleLogin() : endpoints.auth.githubLogin()
  window.location.assign(url)
}

/**
 * Pull a human-readable message out of an axios error.
 * `fallback` says what was being attempted ("Could not start the sync.").
 */
export function errorMessage(error, fallback) {
  const fromServer = error?.response?.data?.error
  if (typeof fromServer === 'string' && fromServer.trim()) return fromServer.trim()
  if (error?.code === 'ERR_NETWORK' || error?.message === 'Network Error') {
    return "Can't reach the Arion server. Check that it is running."
  }
  // The server answered but gave no reason. An unhandled error there sends an
  // HTML page rather than JSON, and "Request failed with status code 500" helps nobody.
  const status = error?.response?.status
  if (status) {
    const reason =
      status >= 500 ? `The server ran into an error (HTTP ${status}). Its log has the details.` : `The server answered HTTP ${status}.`
    return fallback ? `${fallback} ${reason}` : reason
  }
  return error?.message || fallback || 'Something went wrong. Please try again.'
}

export { API_BASE }
