import axios from 'axios'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5001'
export const IS_HOSTED = import.meta.env.VITE_HOSTED_MODE === 'true'

export const getStoredToken = () => localStorage.getItem('musync_token')

export const getStoredUserId = () => localStorage.getItem('musync_user_id') || 'default_user'
export const setStoredAuth = (token, userId) => {
  if (token) {
    localStorage.setItem('musync_token', token)
  } else {
    localStorage.removeItem('musync_token')
  }
  if (userId) {
    localStorage.setItem('musync_user_id', userId)
  } else {
    localStorage.removeItem('musync_user_id')
  }
}

export const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Inject JWT token into requests if available
api.interceptors.request.use(
  (config) => {
    const token = getStoredToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

export const endpoints = {
  health: () => api.get('/api/health'),
  
  auth: {
    register: (data) => api.post('/auth/register', data),
    login: (data) => api.post('/auth/login', data),
    status: () => api.get(`/api/auth/status?user_id=${getStoredUserId()}`),
    spotifyLogin: () => `${API_BASE}/auth/spotify/login?user_id=${getStoredUserId()}`,
    ytmusicLogin: () => `${API_BASE}/auth/ytmusic/login?user_id=${getStoredUserId()}`,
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
    getByUser: () => api.get(`/api/jobs/user/${getStoredUserId()}`),
  },
  
  scheduler: {
    create: (data) => api.post('/api/scheduler/create', { ...data, user_id: getStoredUserId() }),
    getByUser: () => api.get(`/api/scheduler/jobs/${getStoredUserId()}`),
    update: (jobId, data) => api.put(`/api/scheduler/jobs/${jobId}`, data),
    delete: (jobId) => api.delete(`/api/scheduler/jobs/${jobId}`),
  },
}

export { API_BASE }
export const USER_ID = getStoredUserId() // For backwards compatibility
