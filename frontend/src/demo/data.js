/**
 * Sample data for demo mode. Every artist, track and playlist here is made up.
 * Shapes mirror what backend/api/routes.py returns so the UI is exercised
 * exactly as it would be against a real server.
 */

function hash(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** A deterministic gradient "album cover" as an inline SVG, so the demo needs no network. */
export function coverArt(seed) {
  const h = hash(seed)
  const hueA = h % 360
  const hueB = (hueA + 40 + ((h >> 9) % 80)) % 360
  const cx = 60 + ((h >> 4) % 180)
  const cy = 60 + ((h >> 12) % 180)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hueA} 70% 46%)"/><stop offset="1" stop-color="hsl(${hueB} 75% 30%)"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="${cx}" cy="${cy}" r="92" fill="hsl(${hueB} 90% 70% / 0.28)"/><circle cx="${300 - cx}" cy="${300 - cy}" r="54" fill="hsl(${hueA} 90% 80% / 0.2)"/></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

/** [title, artist, album, outcome]. `review` marks tracks the simulated matcher will not auto-accept. */
export const LIBRARY = [
  {
    playlist: 'Late Night Drive',
    tracks: [
      ['Glass Harbor', 'Nova Aster', 'Glass Harbor'],
      ['Midnight Static', 'Neon Harbor', 'Static Bloom'],
      ['Low Tide Lights', 'Juno Vale', 'Afterglow Motel'],
      ['Paper Planets (Live at Red Rocks)', 'The Lanterns', 'Live at Red Rocks', 'review'],
      ['Sodium', 'Kite Season', 'Sodium'],
      ['Afterimage', 'Mira Sol', 'Soft Machines'],
      ['Violet Hour', 'Orbit Youth', 'Kaleido'],
      ['Highway Hypnosis', 'Slow Comet', 'Night Geometry'],
      ['Tunnel Vision', 'Neon Harbor', 'Static Bloom'],
      ['Exit Signs', 'Nova Aster', 'Glass Harbor'],
    ],
  },
  {
    playlist: 'Sunday Slow',
    tracks: [
      ['Hollow Coast', 'Sable & The Tide', 'Hollow Coast EP', 'review'],
      ['Linen', 'Faye Okoro', 'Linen'],
      ['Porchlight', 'The Lanterns', 'Paper Planets'],
      ['Small Hours', 'Juno Vale', 'Afterglow Motel'],
      ['Kettle Song', 'Marlowe Finch', 'Rooms'],
      ['Blue Enamel', 'Faye Okoro', 'Linen'],
      ['Slow Weather - 2011 Remaster', 'Marlowe Finch', 'Rooms (Deluxe)', 'review'],
      ['Wool', 'Sable & The Tide', 'Hollow Coast EP'],
    ],
  },
  {
    playlist: 'Gym',
    tracks: [
      ['Overclock', 'KLYN', 'Overclock'],
      ['Redline', 'Slow Comet', 'Night Geometry'],
      ['Kaleido (feat. Ines Maro)', 'Orbit Youth', 'Kaleido', 'review'],
      ['Pressure Drop', 'KLYN', 'Overclock'],
      ['Lift', 'Orbit Youth', 'Kaleido'],
      ['Second Wind', 'Kite Season', 'Sodium'],
      ['Sprint', 'KLYN', 'Overclock'],
      ['Iron Bloom', 'Nova Aster', 'Glass Harbor'],
    ],
  },
]

/** Flatten the library into the ordered steps a sync walks through. */
export function buildScript() {
  const steps = []
  LIBRARY.forEach(({ playlist, tracks }) => {
    tracks.forEach(([title, artist, album, outcome]) => {
      steps.push({ playlist, title, artist, album, art: coverArt(`${album}${artist}`), review: outcome === 'review' })
    })
  })
  return steps
}

const ytCandidate = (title, artists, album, seconds, score, videoType, id, reasons) => ({
  title,
  artists,
  album_name: album,
  duration_ms: seconds * 1000,
  thumbnail_url: album ? coverArt(`${album}${artists[0]}`) : '',
  videoId: id,
  videoType,
  match_score: score,
  reasons,
})

const spotifyCandidate = (title, artists, album, seconds, score, id, reasons) => ({
  title,
  artists,
  album_name: album,
  duration_ms: seconds * 1000,
  thumbnail_url: coverArt(`${album}${artists[0]}`),
  uri: `spotify:track:${id}`,
  match_score: score,
  reasons,
})

/**
 * Review-queue entries keyed by the track title that produces them. Each one
 * shows a different reason a match is held back: another length, a studio take,
 * a remix, a cover, and nothing found at all.
 */
export const REVIEW_TEMPLATES = {
  'Paper Planets (Live at Red Rocks)': {
    artist_names: 'The Lanterns',
    query_album_name: 'Live at Red Rocks',
    query_isrc: 'XXLT02400311',
    candidates: [
      ytCandidate('Paper Planets (Live)', ['The Lanterns'], 'Red Rocks Sessions', 318, 0.84, 'MUSIC_VIDEO_TYPE_ATV', 'pPl4n3tsLv1', ['64 s longer']),
      ytCandidate('Paper Planets', ['The Lanterns'], 'Paper Planets', 221, 0.6, 'MUSIC_VIDEO_TYPE_ATV', 'pPl4n3tsSt2', ['Not the live version', '33 s shorter']),
      ytCandidate('Paper Planets (Acoustic Cover)', ['Mira Sol'], '', 198, 0.52, 'MUSIC_VIDEO_TYPE_UGC', 'pPl4n3tsCv3', ['Different version: acoustic, cover', 'Different artist']),
    ],
  },
  'Hollow Coast': {
    artist_names: 'Sable & The Tide',
    query_album_name: 'Hollow Coast EP',
    query_isrc: null,
    candidates: [],
  },
  'Slow Weather - 2011 Remaster': {
    artist_names: 'Marlowe Finch',
    query_album_name: 'Rooms (Deluxe)',
    query_isrc: 'XXMF01100094',
    candidates: [
      ytCandidate('Slow Weather', ['Marlowe Finch'], 'Rooms', 291, 0.84, 'MUSIC_VIDEO_TYPE_ATV', 'sl0wWthr001', ['48 s longer']),
      ytCandidate('Slow Weather (Remix)', ['Marlowe Finch', 'KLYN'], 'Rooms Remixed', 301, 0.6, 'MUSIC_VIDEO_TYPE_ATV', 'sl0wWthr002', ['Different version: remix', '58 s longer']),
    ],
  },
  'Kaleido (feat. Ines Maro)': {
    artist_names: 'Orbit Youth, Ines Maro',
    query_album_name: 'Kaleido',
    query_isrc: 'XXOY02500178',
    candidates: [
      ytCandidate('Kaleido', ['Orbit Youth'], 'Kaleido', 226, 0.84, 'MUSIC_VIDEO_TYPE_OMV', 'kal31d0vid1', ['39 s longer']),
      ytCandidate('Kaleido (Instrumental)', ['Orbit Youth'], 'Kaleido (Instrumentals)', 187, 0.6, 'MUSIC_VIDEO_TYPE_ATV', 'kal31d0ins2', ['Different version: instrumental']),
    ],
  },
}

export function reviewEntry(id, title, playlist) {
  const template = REVIEW_TEMPLATES[title]
  return {
    id,
    track_name: title,
    artist_names: template.artist_names,
    reason: template.candidates[0]?.reasons[0] || 'Nothing was found',
    playlist_name: playlist,
    query_album_name: template.query_album_name,
    query_isrc: template.query_isrc,
    candidates: template.candidates.map((candidate) => ({ ...candidate })),
  }
}

/** A YouTube Music → Spotify review entry, to show the other direction's candidate shape. */
export const SPOTIFY_REVIEW = [
  {
    id: 'demo-ft-sp-1',
    track_name: 'Afterimage (Official Video)',
    artist_names: 'Mira Sol',
    reason: '17 s shorter',
    playlist_name: 'Liked on YouTube',
    query_album_name: null,
    query_isrc: null,
    candidates: [
      spotifyCandidate('Afterimage', ['Mira Sol'], 'Soft Machines', 214, 0.84, '4aFt3r1mag3MiraSolDm01', ['17 s shorter']),
      spotifyCandidate('Afterimage - Live', ['Mira Sol'], 'Soft Machines (Live)', 262, 0.6, '4aFt3r1mag3MiraSolDm02', ['Different version: live', '31 s longer']),
    ],
  },
]
