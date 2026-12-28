import { describe, expect, it } from 'vitest'
import {
  candidateUrl,
  confidenceLevel,
  elapsedBetween,
  formatCount,
  formatElapsedMs,
  formatTrackLength,
  humanizeInterval,
  initials,
  matchRate,
  parseApiDate,
  parseTargetInput,
  timeAgo,
  timeUntil,
  videoTypeLabel,
} from '../lib/format'

const NOW = Date.UTC(2026, 4, 27, 12, 0, 0)
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const before = (ms) => new Date(NOW - ms).toISOString()
const after = (ms) => new Date(NOW + ms).toISOString()

describe('parseApiDate', () => {
  it('reads a timestamp without a zone as UTC, because that is what the backend stores', () => {
    expect(parseApiDate('2026-05-27T10:00:00').toISOString()).toBe('2026-05-27T10:00:00.000Z')
  })

  it('keeps the microseconds Python adds', () => {
    expect(parseApiDate('2026-05-27T10:00:00.482913').toISOString()).toBe('2026-05-27T10:00:00.482Z')
  })

  it('respects an explicit zone', () => {
    expect(parseApiDate('2026-05-27T10:00:00Z').toISOString()).toBe('2026-05-27T10:00:00.000Z')
    expect(parseApiDate('2026-05-27T12:00:00+02:00').toISOString()).toBe('2026-05-27T10:00:00.000Z')
    expect(parseApiDate('2026-05-27T05:30:00-0430').toISOString()).toBe('2026-05-27T10:00:00.000Z')
  })

  it('accepts a bare date, a Date and a millisecond number', () => {
    expect(parseApiDate('2026-05-27').toISOString()).toBe('2026-05-27T00:00:00.000Z')
    expect(parseApiDate(new Date(NOW)).getTime()).toBe(NOW)
    expect(parseApiDate(NOW).getTime()).toBe(NOW)
  })

  it('returns null for anything it cannot read', () => {
    for (const value of [null, undefined, '', 'yesterday', new Date('nope')]) {
      expect(parseApiDate(value)).toBeNull()
    }
  })
})

describe('timeAgo', () => {
  it.each([
    [10_000, 'just now'],
    [44_000, 'just now'],
    [50_000, '1m ago'],
    [5 * MINUTE, '5m ago'],
    [59 * MINUTE + 59_000, '59m ago'],
    [3 * HOUR, '3h ago'],
    [23 * HOUR + 59 * MINUTE, '23h ago'],
    [2 * DAY, '2d ago'],
    [29 * DAY, '29d ago'],
  ])('%i ms ago reads "%s"', (elapsed, expected) => {
    expect(timeAgo(before(elapsed), NOW)).toBe(expected)
  })

  it('switches to a calendar date after a month', () => {
    const text = timeAgo(before(40 * DAY), NOW)
    expect(text).toMatch(/2026/)
    expect(text).not.toMatch(/ago/)
  })

  it('treats a timestamp slightly in the future (clock skew) as just now', () => {
    expect(timeAgo(after(20_000), NOW)).toBe('just now')
  })

  it('shows a dash when there is no timestamp', () => {
    expect(timeAgo(null, NOW)).toBe('—')
  })
})

describe('timeUntil', () => {
  it.each([
    [-MINUTE, 'due now'],
    [0, 'due now'],
    [20_000, 'in 1m'],
    [30 * MINUTE, 'in 30m'],
    [90 * MINUTE, 'in 1h 30m'],
    [2 * HOUR, 'in 2h'],
    [18 * HOUR, 'in 18h'],
    [3 * DAY, 'in 3d'],
  ])('%i ms ahead reads "%s"', (ahead, expected) => {
    expect(timeUntil(after(ahead), NOW)).toBe(expected)
  })

  it('shows a dash when nothing is scheduled', () => {
    expect(timeUntil(null, NOW)).toBe('—')
  })
})

describe('formatTrackLength', () => {
  it('formats milliseconds as m:ss', () => {
    expect(formatTrackLength(239_000)).toBe('3:59')
    expect(formatTrackLength(5_000)).toBe('0:05')
    expect(formatTrackLength(59_600)).toBe('1:00')
    expect(formatTrackLength(3_725_000)).toBe('62:05')
  })

  it('returns null when the length is unknown', () => {
    for (const value of [0, null, undefined, -5]) expect(formatTrackLength(value)).toBeNull()
  })
})

describe('formatElapsedMs', () => {
  it.each([
    [0, '0s'],
    [45_000, '45s'],
    [74_000, '1m 14s'],
    [120_000, '2m'],
    [HOUR, '1h'],
    [90 * MINUTE, '1h 30m'],
  ])('%i ms reads "%s"', (ms, expected) => {
    expect(formatElapsedMs(ms)).toBe(expected)
  })

  it('returns null for a missing or negative duration', () => {
    for (const value of [null, undefined, Number.NaN, -1]) expect(formatElapsedMs(value)).toBeNull()
  })
})

describe('elapsedBetween', () => {
  it('measures between two API timestamps', () => {
    expect(elapsedBetween('2026-05-27T10:00:00', '2026-05-27T10:05:12')).toBe('5m 12s')
  })

  it('counts up to now while there is no end', () => {
    expect(elapsedBetween(before(42_000), null, NOW)).toBe('42s')
  })

  it('returns null without a start', () => {
    expect(elapsedBetween(null, '2026-05-27T10:05:12')).toBeNull()
  })
})

describe('humanizeInterval', () => {
  it.each([
    [1, 'Every 1 minute'],
    [45, 'Every 45 minutes'],
    [60, 'Every hour'],
    [360, 'Every 6 hours'],
    [1440, 'Every day'],
    [2880, 'Every 2 days'],
    [10080, 'Every week'],
    [20160, 'Every 2 weeks'],
    ['720', 'Every 12 hours'],
  ])('%s minutes reads "%s"', (minutes, expected) => {
    expect(humanizeInterval(minutes)).toBe(expected)
  })

  it('shows a dash for a value that is not an interval', () => {
    for (const value of [0, -30, 'soon', null]) expect(humanizeInterval(value)).toBe('—')
  })
})

describe('formatCount and matchRate', () => {
  it('groups thousands and treats a missing count as zero', () => {
    expect(formatCount(1_234_567)).toBe('1,234,567')
    expect(formatCount(null)).toBe('0')
  })

  it('gives the share of processed tracks that needed no help', () => {
    expect(matchRate(90, 10)).toBe(90)
    expect(matchRate(1, 2)).toBe(33)
    expect(matchRate(5, undefined)).toBe(100)
  })

  it('has no rate before any track was processed', () => {
    expect(matchRate(0, 0)).toBeNull()
  })

  it('never rounds to a perfect score, or to zero, that did not happen', () => {
    expect(matchRate(469, 2)).toBe(99)
    expect(matchRate(1000, 0)).toBe(100)
    expect(matchRate(1, 999)).toBe(1)
    expect(matchRate(0, 12)).toBe(0)
  })
})

describe('confidenceLevel', () => {
  it.each([
    [0.95, 'high'],
    [0.8, 'high'],
    [0.79, 'medium'],
    [0.6, 'medium'],
    [0.59, 'low'],
    [0, 'low'],
  ])('%f is %s', (score, level) => {
    expect(confidenceLevel(score)).toBe(level)
  })
})

describe('candidateUrl', () => {
  it('links a YouTube Music candidate by video id', () => {
    expect(candidateUrl('ytmusic', { videoId: 'dQw4w9WgXcQ' })).toBe('https://music.youtube.com/watch?v=dQw4w9WgXcQ')
  })

  it('links a Spotify candidate by the id in its URI', () => {
    expect(candidateUrl('spotify', { uri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC' })).toBe(
      'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
    )
  })

  it('returns null when the candidate has no id for that service', () => {
    expect(candidateUrl('ytmusic', { uri: 'spotify:track:x' })).toBeNull()
    expect(candidateUrl('spotify', { videoId: 'dQw4w9WgXcQ' })).toBeNull()
    expect(candidateUrl('ytmusic', null)).toBeNull()
  })
})

describe('parseTargetInput', () => {
  const VIDEO = 'dQw4w9WgXcQ'
  const TRACK = '4uLU6hMCjMI75M1A2tKUQC'

  it.each([
    `https://music.youtube.com/watch?v=${VIDEO}&list=RDAMVM`,
    `https://www.youtube.com/watch?v=${VIDEO}`,
    `https://youtu.be/${VIDEO}?t=42`,
    `https://www.youtube.com/shorts/${VIDEO}`,
    VIDEO,
    `  ${VIDEO}  `,
  ])('reads the video id out of %s', (input) => {
    expect(parseTargetInput('ytmusic', input)).toEqual({ payload: { videoId: VIDEO } })
  })

  it.each([
    `https://open.spotify.com/track/${TRACK}?si=abc123`,
    `https://open.spotify.com/intl-de/track/${TRACK}`,
    `spotify:track:${TRACK}`,
    TRACK,
  ])('reads the Spotify track out of %s', (input) => {
    expect(parseTargetInput('spotify', input)).toEqual({ payload: { uri: `spotify:track:${TRACK}` } })
  })

  it('asks for input when the field is empty', () => {
    expect(parseTargetInput('ytmusic', '   ')).toEqual({ error: 'Paste a link or ID first.' })
  })

  it('rejects text that is not a YouTube link or id', () => {
    for (const input of ['paper planets live', `https://open.spotify.com/track/${TRACK}`, 'https://music.youtube.com/playlist?list=PL123']) {
      expect(parseTargetInput('ytmusic', input).error).toMatch(/YouTube Music link/)
    }
  })

  it('rejects text that is not a Spotify track', () => {
    for (const input of ['short', 'spotify:album:1DFixLWuPkv3KT3TnV35m3', `https://open.spotify.com/album/${TRACK}`, `https://youtu.be/${VIDEO}`]) {
      expect(parseTargetInput('spotify', input).error).toMatch(/Spotify track/)
    }
  })

  it('rejects a service it does not know', () => {
    expect(parseTargetInput('tidal', TRACK).error).toMatch(/Unsupported/)
  })
})

describe('videoTypeLabel', () => {
  it('names the kinds of YouTube Music result', () => {
    expect(videoTypeLabel('MUSIC_VIDEO_TYPE_ATV')).toBe('Official audio')
    expect(videoTypeLabel('MUSIC_VIDEO_TYPE_OMV')).toBe('Music video')
    expect(videoTypeLabel('MUSIC_VIDEO_TYPE_UGC')).toBe('User upload')
    expect(videoTypeLabel(undefined)).toBeNull()
  })
})

describe('initials', () => {
  it.each([
    ['neo', 'N'],
    ['jane doe', 'JD'],
    ['jane.doe@example.com', 'JD'],
    ['', '?'],
    [null, '?'],
  ])('%s becomes %s', (name, expected) => {
    expect(initials(name)).toBe(expected)
  })
})
