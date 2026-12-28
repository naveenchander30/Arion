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

const TOKEN_KEY = 'musync_token'
const USER_ID_KEY = 'musync_user_id'
const USERNAME_KEY = 'musync_username'
const DEMO_KEY = 'musync_demo'
const RETURN_KEY = 'musync_return_to'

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
 *  - /?token=…&user_id=…&username=…    after Google or GitHub sign-in (hosted mode)
 *  - /dashboard?auth=spotify_success   after connecting a music service
 * Returns { signedIn, connected } where `connected` is a service id or null.
 */
export function consumeAuthRedirect() {
  const params = new URLSearchParams(window.location.search)
  const result = { signedIn: false, connected: null }

  const token = params.get('token')
  const userId = params.get('user_id')
  if (token && userId) {
    setStoredAuth(token, userId, params.get('username'))
    result.signedIn = true
  }

  const auth = params.get('auth')
  if (auth === 'spotify_success') result.connected = 'spotify'
  if (auth === 'ytmusic_success') result.connected = 'ytmusic'

  if (result.signedIn || auth) {
    // Go back to the screen the user was on when they left to connect.
    const returnTo = read(sessionStorage, RETURN_KEY)
    write(sessionStorage, RETURN_KEY, null)
    const hash = result.connected && returnTo ? returnTo : window.location.hash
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

const withUser = (path) => `${path}?user_id=${encodeURIComponent(getStoredUserId())}`

const liveEndpoints = {
  health: () => api.get('/api/health'),

  auth: {
    register: (data) => api.post('/auth/register', data),
    login: (data) => api.post('/auth/login', data),
    status: () => api.get(withUser('/api/auth/status')),
    spotifyLogin: () => `${API_BASE}${withUser('/auth/spotify/login')}`,
    ytmusicLogin: () => `${API_BASE}${withUser('/auth/ytmusic/login')}`,
    googleLogin: () => `${API_BASE}/auth/login/google`,
    githubLogin: () => `${API_BASE}/auth/login/github`,
  },

  settings: {
    getSpotify: () => api.get('/api/settings/spotify'),
    saveSpotify: (data) => api.post('/api/settings/spotify', data),
  },

  sync: {
    spotifyToYt: () => api.post('/api/sync/spotify-to-ytmusic', { user_id: getStoredUserId() }),
    ytToSpotify: () => api.post('/api/sync/ytmusic-to-spotify', { user_id: getStoredUserId() }),
    getReview: (jobId) => api.get(`/api/sync/review/${jobId}`),
    resolveMismatch: (failedTrackId, data) => api.post(`/api/sync/resolve/${failedTrackId}`, data),
  },

  jobs: {
    getById: (jobId) => api.get(`/api/jobs/${jobId}`),
    getByUser: () => api.get(`/api/jobs/user/${encodeURIComponent(getStoredUserId())}`),
  },

  scheduler: {
    create: (data) => api.post('/api/scheduler/create', { ...data, user_id: getStoredUserId() }),
    getByUser: () => api.get(`/api/scheduler/jobs/${encodeURIComponent(getStoredUserId())}`),
    update: (jobId, data) => api.put(`/api/scheduler/jobs/${jobId}`, data),
    delete: (jobId) => api.delete(`/api/scheduler/jobs/${jobId}`),
  },
}

const demo = IS_DEMO ? createDemoApi() : null

export const endpoints = demo ? demo.endpoints : liveEndpoints

/** The OAuth redirect URI to register in a Spotify developer app for this deployment. */
export function spotifyRedirectUri() {
  const origin = API_BASE || window.location.origin
  return `${origin}/auth/spotify/callback`
}

/**
 * Begin connecting a music service. In the real app this leaves the page for
 * the provider's consent screen; the returned promise resolves to `false`.
 * In demo mode it flips the simulated connection and resolves to `true` so
 * the caller can refresh in place.
 */
export async function connectService(service) {
  if (demo) {
    demo.controls.setConnected(service, true)
    return true
  }
  const url = service === 'spotify' ? endpoints.auth.spotifyLogin() : endpoints.auth.ytmusicLogin()
  write(sessionStorage, RETURN_KEY, window.location.hash)
  window.location.assign(url)
  return false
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
    return "Can't reach the MuSync server. Check that it is running."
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
