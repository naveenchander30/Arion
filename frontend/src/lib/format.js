/**
 * Formatting helpers. Everything here is pure so it can be unit-tested
 * without rendering anything.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/**
 * Parse a timestamp from the API.
 *
 * The backend stores naive UTC datetimes and serialises them with
 * `isoformat()`, so they arrive without a timezone ("2026-05-27T10:00:00").
 * `new Date()` would read that as *local* time and every relative time would
 * be off by the viewer's UTC offset. Treat a missing zone as UTC.
 */
export function parseApiDate(value) {
  if (value == null || value === '') return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'number') return new Date(value)
  const text = String(value).trim()
  const hasZone = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(text)
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text)
  const date = new Date(hasZone || isDateOnly ? text : `${text}Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

export function timeAgo(value, now = Date.now()) {
  const date = parseApiDate(value)
  if (!date) return '—'
  const diff = now - date.getTime()
  if (diff < 45_000) return 'just now'
  if (diff < HOUR) return `${Math.max(1, Math.floor(diff / MINUTE))}m ago`
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`
  if (diff < 30 * DAY) return `${Math.floor(diff / DAY)}d ago`
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function timeUntil(value, now = Date.now()) {
  const date = parseApiDate(value)
  if (!date) return '—'
  const diff = date.getTime() - now
  if (diff <= 0) return 'due now'
  const totalMinutes = Math.max(1, Math.round(diff / MINUTE))
  if (totalMinutes < 60) return `in ${totalMinutes}m`
  if (totalMinutes < 24 * 60) {
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    return minutes ? `in ${hours}h ${minutes}m` : `in ${hours}h`
  }
  return `in ${Math.round(totalMinutes / (24 * 60))}d`
}

export function formatDateTime(value) {
  const date = parseApiDate(value)
  if (!date) return ''
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/** Track length: 239000 → "3:59". */
export function formatTrackLength(ms) {
  if (!ms || ms <= 0) return null
  const totalSeconds = Math.round(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** How long something took: 74000 → "1m 14s". */
export function formatElapsedMs(ms) {
  if (ms == null || Number.isNaN(ms) || ms < 0) return null
  const totalSeconds = Math.round(ms / 1000)
  if (totalSeconds < 60) return `${totalSeconds}s`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const restMinutes = minutes % 60
  return restMinutes ? `${hours}h ${restMinutes}m` : `${hours}h`
}

export function elapsedBetween(start, end, now = Date.now()) {
  const from = parseApiDate(start)
  if (!from) return null
  const to = parseApiDate(end)
  return formatElapsedMs((to ? to.getTime() : now) - from.getTime())
}

function plural(count, unit) {
  return count === 1 ? unit : `${unit}s`
}

/** 360 → "Every 6 hours", 1440 → "Every day", 45 → "Every 45 minutes". */
export function humanizeInterval(minutes) {
  const value = Number(minutes)
  if (!Number.isFinite(value) || value <= 0) return '—'
  if (value % 10080 === 0) {
    const weeks = value / 10080
    return weeks === 1 ? 'Every week' : `Every ${weeks} weeks`
  }
  if (value % 1440 === 0) {
    const days = value / 1440
    return days === 1 ? 'Every day' : `Every ${days} days`
  }
  if (value % 60 === 0) {
    const hours = value / 60
    return hours === 1 ? 'Every hour' : `Every ${hours} hours`
  }
  return `Every ${value} ${plural(value, 'minute')}`
}

export function formatCount(value) {
  return Number(value || 0).toLocaleString('en-US')
}

/**
 * Share of processed tracks that were matched automatically, as a whole percent.
 * Rounding never claims a clean sweep (or a total miss) that did not happen:
 * 469 of 471 is 99%, not 100%.
 */
export function matchRate(matched, unmatched) {
  const hits = matched || 0
  const misses = unmatched || 0
  const total = hits + misses
  if (!total) return null
  const rate = Math.round((hits / total) * 100)
  if (rate === 100 && misses > 0) return 99
  if (rate === 0 && hits > 0) return 1
  return rate
}

/** Bucket a 0–1 matcher score for colour and wording. */
export function confidenceLevel(score) {
  if (score >= 0.8) return 'high'
  if (score >= 0.6) return 'medium'
  return 'low'
}

/** A link the user can open to listen to a candidate before accepting it. */
export function candidateUrl(targetService, candidate) {
  if (!candidate) return null
  if (targetService === 'ytmusic' && candidate.videoId) {
    return `https://music.youtube.com/watch?v=${encodeURIComponent(candidate.videoId)}`
  }
  if (targetService === 'spotify' && candidate.uri) {
    const id = String(candidate.uri).split(':').pop()
    return id ? `https://open.spotify.com/track/${encodeURIComponent(id)}` : null
  }
  return null
}

const YT_ID = /^[\w-]{11}$/
const SPOTIFY_ID = /^[0-9A-Za-z]{22}$/

/**
 * Turn whatever the user pasted (share link, URI or bare id) into the payload
 * the resolve endpoint expects: { videoId } for YouTube Music, { uri } for Spotify.
 * Returns { payload } on success or { error } with a message to show.
 */
export function parseTargetInput(targetService, raw) {
  const value = String(raw || '').trim()
  if (!value) return { error: 'Paste a link or ID first.' }

  if (targetService === 'ytmusic') {
    let id = value
    try {
      const url = new URL(value)
      if (url.hostname === 'youtu.be') id = url.pathname.slice(1).split('/')[0]
      else if (url.searchParams.get('v')) id = url.searchParams.get('v')
      else {
        const match = url.pathname.match(/\/(?:embed|shorts|v)\/([\w-]{11})/)
        id = match ? match[1] : ''
      }
    } catch {
      // Not a URL: treat it as a bare video id.
    }
    if (!YT_ID.test(id)) return { error: 'That does not look like a YouTube Music link or an 11-character video ID.' }
    return { payload: { videoId: id } }
  }

  if (targetService === 'spotify') {
    let id = ''
    if (value.startsWith('spotify:track:')) id = value.slice('spotify:track:'.length)
    else {
      try {
        const url = new URL(value)
        const match = url.pathname.match(/\/track\/([0-9A-Za-z]+)/)
        id = match ? match[1] : ''
      } catch {
        id = value
      }
    }
    if (!SPOTIFY_ID.test(id)) return { error: 'That does not look like a Spotify track link, URI or ID.' }
    return { payload: { uri: `spotify:track:${id}` } }
  }

  return { error: `Unsupported target service: ${targetService}` }
}

/** "MUSIC_VIDEO_TYPE_ATV" → a short label for what kind of YouTube Music result this is. */
export function videoTypeLabel(videoType) {
  switch (videoType) {
    case 'MUSIC_VIDEO_TYPE_ATV':
      return 'Official audio'
    case 'MUSIC_VIDEO_TYPE_OMV':
      return 'Music video'
    case 'MUSIC_VIDEO_TYPE_UGC':
      return 'User upload'
    default:
      return null
  }
}

export function initials(name) {
  const text = String(name || '').trim()
  if (!text) return '?'
  const parts = text.split(/[\s@._-]+/).filter(Boolean)
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase()
}
