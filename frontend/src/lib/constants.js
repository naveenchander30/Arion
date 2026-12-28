import { version } from '../../package.json'

export const APP_VERSION = version
export const REPO_URL = 'https://github.com/naveenchander30/MuSync'

/** The matcher only writes a track automatically at or above this score (ACCEPT_SCORE in backend/sync/matcher.py). */
export const AUTO_MATCH_THRESHOLD = 0.86

export const SERVICES = {
  spotify: { id: 'spotify', name: 'Spotify', short: 'Spotify' },
  ytmusic: { id: 'ytmusic', name: 'YouTube Music', short: 'YT Music' },
}

export const SERVICE_IDS = Object.keys(SERVICES)

export function serviceName(id, { short = false } = {}) {
  const service = SERVICES[id]
  if (!service) return id || 'Unknown'
  return short ? service.short : service.name
}

export function otherService(id) {
  return id === 'spotify' ? 'ytmusic' : 'spotify'
}

/** Intervals offered when scheduling. `short` is for tight spaces such as a segmented control. */
export const SCHEDULE_PRESETS = [
  { minutes: 60, short: 'Hourly' },
  { minutes: 360, short: '6 hours' },
  { minutes: 720, short: '12 hours' },
  { minutes: 1440, short: 'Daily' },
  { minutes: 10080, short: 'Weekly' },
]
