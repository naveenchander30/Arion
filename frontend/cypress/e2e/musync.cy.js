/**
 * End-to-end flows through the real UI in a real browser.
 *
 * The API is stubbed with the response shapes of backend/api/routes.py, so
 * these run without a server, Spotify or Google. The last block runs demo
 * mode, which needs no stubs at all.
 *
 * Run with:  npm run dev   (in one terminal)
 *            npm run test:e2e
 */

const HOUR = 3600_000
/** The backend sends UTC timestamps without a zone suffix. */
const ago = (ms) => new Date(Date.now() - ms).toISOString().replace('Z', '')

const job = (overrides = {}) => ({
  id: 'job-1',
  status: 'success',
  job_type: 'sync',
  source_service: 'spotify',
  target_service: 'ytmusic',
  progress_percentage: 100,
  added_tracks: 0,
  failed_tracks: 0,
  already_there: 0,
  dry_run: false,
  started_at: ago(HOUR),
  completed_at: ago(HOUR - 5 * 60_000),
  ...overrides,
})

const NIGHTLY = job({ id: 'nightly', job_type: 'scheduled_sync', added_tracks: 412, failed_tracks: 2, started_at: ago(6 * HOUR), completed_at: ago(6 * HOUR - 312_000) })
const FAILED = job({ id: 'failed', status: 'failed', added_tracks: 57, started_at: ago(72 * HOUR), completed_at: ago(72 * HOUR - 41_000) })

const REVIEW = [
  {
    id: 101,
    track_name: 'Paper Planets (Live at Red Rocks)',
    artist_names: 'The Lanterns',
    reason: '64 s longer',
    playlist_name: 'Late Night Drive',
    query_album_name: 'Live at Red Rocks',
    query_isrc: 'XXLT02400311',
    candidates: [
      { title: 'Paper Planets (Live)', artists: ['The Lanterns'], album_name: 'Red Rocks Sessions', duration_ms: 318000, thumbnail_url: '', videoId: 'pPl4n3tsLv1', videoType: 'MUSIC_VIDEO_TYPE_ATV', match_score: 0.84, reasons: ['64 s longer'] },
      { title: 'Paper Planets', artists: ['The Lanterns'], album_name: 'Paper Planets', duration_ms: 221000, thumbnail_url: '', videoId: 'pPl4n3tsSt2', videoType: 'MUSIC_VIDEO_TYPE_ATV', match_score: 0.6, reasons: ['Not the live version'] },
    ],
  },
  {
    id: 102,
    track_name: 'Hollow Coast',
    artist_names: 'Sable & The Tide',
    reason: 'Nothing was found',
    playlist_name: 'Sunday Slow',
    query_album_name: 'Hollow Coast EP',
    query_isrc: null,
    candidates: [],
  },
]

/** Stub the endpoints every screen polls. Individual tests add what they need. */
function stubServer({ connections = { spotify: true, ytmusic: true }, jobs = [], schedules = [] } = {}) {
  cy.intercept('GET', '**/api/auth/status*', { user_id: 'default_user', ...connections }).as('status')
  cy.intercept('GET', '**/api/jobs/user/*', jobs).as('jobs')
  cy.intercept('GET', '**/api/scheduler/jobs/*', schedules).as('schedules')
  cy.intercept('GET', '**/api/settings/spotify', {
    spotify_client_id: null,
    has_spotify_client_secret: false,
    redirect_uri: 'http://127.0.0.1:5001/auth/spotify/callback',
  }).as('spotifyKeys')
}

const sidebar = () => cy.get('aside')
/** The sidebar's screen links. Scoped to the nav so that "Sync" does not match the "MuSync" logo link. */
const sidebarNav = () => cy.get('aside nav[aria-label="Main"]')
const pageTitle = (text) => cy.contains('main h1', text)

describe('First run', () => {
  it('walks a new user through setup instead of showing an empty dashboard', () => {
    stubServer({ connections: { spotify: false, ytmusic: false } })
    cy.visit('/')
    cy.wait(['@status', '@jobs'])

    pageTitle('Overview')
    cy.contains('h2', 'Get set up').should('be.visible')
    cy.contains('0 of 3 done')
    cy.contains('li', 'Connect Spotify').contains('button', 'Connect').should('be.visible')
    cy.contains('li', 'Connect YouTube Music').contains('button', 'Connect').should('be.visible')
    cy.contains('Available once both services are connected.')
    sidebar().contains('button', 'Connect')
  })

  it('confirms the connection when the user comes back from the provider', () => {
    stubServer({ connections: { spotify: true, ytmusic: false } })
    // The confirmation is a toast that leaves after a few seconds. Hold the page's timers so a
    // slow machine cannot miss it; everything asserted here comes from the first load.
    cy.clock(null, ['setTimeout', 'clearTimeout'])
    cy.visit('/?auth=spotify_success')

    cy.contains('[role="status"]', 'Spotify connected').should('be.visible')
    cy.location('pathname').should('eq', '/')
    cy.location('search').should('eq', '')
    cy.contains('1 of 3 done')
  })
})

describe('Overview', () => {
  beforeEach(() => {
    stubServer({ jobs: [NIGHTLY, FAILED] })
    cy.intercept('GET', '**/api/jobs/failed', { ...FAILED, error_message: 'YouTube Music API error: HTTP 429 Too Many Requests' }).as('failedDetail')
  })

  it('adds up what the recent syncs did', () => {
    cy.visit('/')
    cy.wait('@jobs')

    cy.get('section[aria-label="Totals"]').within(() => {
      cy.contains('469') // 412 + 57 added
      cy.contains('a', 'Review them').should('have.attr', 'href', '#/review')
      cy.contains('1 completed · 1 failed')
    })
    cy.contains('Last successful sync started 6h ago.')
    sidebar().contains('a', 'Review').should('contain', '2')
  })

  it('filters the history and explains a failure on demand', () => {
    cy.visit('/')
    cy.wait('@jobs')

    cy.get('[role="radiogroup"][aria-label="Filter syncs"]').contains('button', 'Failed').click()
    cy.get('main ul > li').should('have.length', 1).and('contain', 'Failed')

    cy.contains('button', 'Why?').click()
    cy.wait('@failedDetail')
    cy.contains('YouTube Music API error: HTTP 429 Too Many Requests').should('be.visible')
  })
})

describe('Sync', () => {
  it('starts a sync, follows it live and reports the outcome', () => {
    let phase = 'idle'
    const running = job({ id: 'job-new', status: 'running', progress_percentage: 35, added_tracks: 9, failed_tracks: 1, started_at: ago(8000), completed_at: null })
    const done = job({ id: 'job-new', added_tracks: 20, failed_tracks: 2, started_at: ago(74_000), completed_at: ago(0) })

    stubServer()
    cy.intercept('GET', '**/api/jobs/user/*', (req) => req.reply(phase === 'idle' ? [] : phase === 'running' ? [running] : [done])).as('jobs')
    cy.intercept('GET', '**/api/jobs/job-new', (req) =>
      req.reply(
        phase === 'running'
          ? { ...running, total_playlists: 3, current_playlist_name: 'Late Night Drive', current_track_name: 'Sodium', current_track_artist: 'Kite Season', current_track_image_url: null }
          : { ...done, total_playlists: 3, error_message: null },
      ),
    )
    cy.intercept('POST', '**/api/sync/spotify-to-ytmusic', (req) => {
      phase = 'running'
      req.reply({ job_id: 'job-new', status: 'started', message: 'Sync started in background' })
    }).as('start')

    cy.visit('/#/sync')
    pageTitle('Sync')
    cy.contains('Ready to copy Spotify playlists to YouTube Music.')
    cy.contains('button', 'Start sync').click()
    cy.wait('@start').its('request.body').should('deep.equal', { dry_run: false })

    cy.get('section[aria-label="Sync in progress"]').within(() => {
      cy.contains('Sodium')
      cy.contains('Kite Season')
      cy.contains('35%')
    })
    cy.contains('button', 'Start sync').should('not.exist')

    cy.then(() => {
      phase = 'done'
    })
    cy.get('section[aria-label="Sync result"]', { timeout: 10000 }).within(() => {
      cy.contains('Sync complete')
      cy.contains('20 added')
      cy.contains('a', 'Review 2 tracks').should('have.attr', 'href', '#/review/job-new')
    })
  })

  it('will not start while a service is disconnected, and swaps direction', () => {
    stubServer({ connections: { spotify: true, ytmusic: false } })
    cy.visit('/#/sync')
    cy.wait('@status')

    cy.contains('Connect both services to start.')
    cy.contains('button', 'Start sync').should('be.disabled')

    cy.get('button[title="Swap direction"]').click()
    cy.get('section[aria-label="Direction"]').within(() => {
      cy.contains('From').parent().should('contain', 'YouTube Music')
      cy.contains('To').parent().should('contain', 'Spotify')
    })
  })
})

describe('Review', () => {
  beforeEach(() => {
    stubServer({ jobs: [NIGHTLY] })
    cy.intercept('GET', '**/api/jobs/nightly', { ...NIGHTLY, total_playlists: 12, error_message: null })
    cy.intercept('GET', '**/api/sync/review/nightly', REVIEW).as('review')
    cy.intercept('POST', '**/api/sync/resolve/*', { message: 'Track resolved and added successfully', resolved: true }).as('resolve')
  })

  it('opens the queue from the list of syncs and adds the chosen version', () => {
    cy.visit('/#/review')
    cy.contains('a', '2 to review').click()
    cy.wait('@review')

    cy.get('[role="group"][aria-label="Review queue, 2 tracks left"]').should('be.visible')
    cy.contains('h2', 'Paper Planets (Live at Red Rocks)')
    cy.contains('MuSync only adds on its own at 86% or higher.')
    cy.contains('li', 'Red Rocks Sessions').should('contain', '64 s longer')

    cy.contains('li', 'Red Rocks Sessions').contains('button', 'Use this').click()
    cy.wait('@resolve').then(({ request }) => {
      expect(request.url).to.match(/\/api\/sync\/resolve\/101$/)
      expect(request.body).to.deep.equal({ videoId: 'pPl4n3tsLv1' })
    })

    cy.get('[role="group"][aria-label="Review queue, 1 track left"]')
    cy.contains('h2', 'Hollow Coast')
    cy.contains('Nothing was found.')
  })

  it('moves through the queue with the keyboard and accepts a pasted link', () => {
    cy.visit('/#/review/nightly')
    cy.wait('@review')

    cy.get('[role="group"][aria-label^="Review queue"]').should('be.focused').type('j')
    cy.contains('h2', 'Hollow Coast')

    cy.get('input[placeholder^="https://music.youtube.com"]').type('nonsense')
    cy.contains('button', 'Add').click()
    cy.contains('does not look like a YouTube Music link')

    cy.get('input[placeholder^="https://music.youtube.com"]').clear().type('https://music.youtube.com/watch?v=dQw4w9WgXcQ')
    cy.contains('button', 'Add').click()
    cy.wait('@resolve').then(({ request }) => {
      expect(request.url).to.match(/\/api\/sync\/resolve\/102$/)
      expect(request.body).to.deep.equal({ videoId: 'dQw4w9WgXcQ' })
    })
  })
})

describe('Schedules', () => {
  it('creates, pauses and deletes a schedule', () => {
    let schedules = []
    stubServer()
    cy.intercept('GET', '**/api/scheduler/jobs/*', (req) => req.reply(schedules)).as('schedules')
    cy.intercept('POST', '**/api/scheduler/create', (req) => {
      schedules = [{ id: 'sched-1', ...req.body, enabled: true, last_run: null, next_run: ago(-24 * HOUR) }]
      req.reply({ job_id: 'sched-1', name: req.body.name, interval_minutes: req.body.interval_minutes, enabled: true })
    }).as('create')
    cy.intercept('PUT', '**/api/scheduler/jobs/sched-1', (req) => {
      schedules = [{ ...schedules[0], ...req.body, next_run: null }]
      req.reply({ id: 'sched-1', enabled: req.body.enabled, interval_minutes: 1440 })
    }).as('update')
    cy.intercept('DELETE', '**/api/scheduler/jobs/sched-1', (req) => {
      schedules = []
      req.reply({ message: 'Job deleted' })
    }).as('remove')

    cy.visit('/#/schedules')
    cy.contains('No schedules yet')
    cy.contains('button', 'New schedule').click()

    cy.get('[role="dialog"]').within(() => {
      cy.contains('button', 'Create schedule').click()
      cy.contains('Give the schedule a name.')
      cy.get('input').type('Nightly mirror')
      cy.contains('button', 'Create schedule').click()
    })
    cy.wait('@create').its('request.body').should('deep.equal', {
      name: 'Nightly mirror',
      source_service: 'spotify',
      target_service: 'ytmusic',
      interval_minutes: 1440,
    })
    cy.get('[role="dialog"]').should('not.exist')
    cy.contains('li', 'Nightly mirror').should('contain', 'Next run in')

    cy.get('[role="switch"][aria-label="Nightly mirror schedule"]').click()
    cy.wait('@update').its('request.body').should('deep.equal', { enabled: false })
    cy.contains('li', 'Nightly mirror').should('contain', 'Paused')

    cy.get('button[aria-label="Delete Nightly mirror"]').click()
    cy.get('[role="dialog"]').contains('button', 'Delete schedule').click()
    cy.wait('@remove')
    cy.contains('No schedules yet')
  })
})

describe('Settings', () => {
  it('saves a Spotify app and switches theme', () => {
    let keys = { spotify_client_id: null, has_spotify_client_secret: false }
    stubServer()
    cy.intercept('GET', '**/api/settings/spotify', (req) => req.reply({ ...keys, redirect_uri: 'http://127.0.0.1:5001/auth/spotify/callback' })).as('spotifyKeys')
    cy.intercept('POST', '**/api/settings/spotify', (req) => {
      keys = { spotify_client_id: req.body.spotify_client_id, has_spotify_client_secret: true }
      req.reply({ message: 'Spotify credentials updated successfully' })
    }).as('save')

    cy.visit('/#/settings')
    cy.wait('@spotifyKeys')
    cy.contains("Using the server's default Spotify app.")
    cy.contains('code', '/auth/spotify/callback')

    cy.contains('label', 'Client ID').parent().find('input').type('abc123')
    cy.contains('label', 'Client secret').parent().find('input').type('s3cret')
    cy.contains('button', 'Save').click()
    cy.wait('@save').its('request.body').should('deep.equal', { spotify_client_id: 'abc123', spotify_client_secret: 's3cret' })
    cy.contains('Using your own Spotify app.')
    cy.contains('label', 'Client secret').parent().find('input').should('have.value', '')

    cy.get('html').should('have.class', 'dark')
    cy.get('[role="radiogroup"][aria-label="Theme"]').contains('button', 'Light').click()
    cy.get('html').should('not.have.class', 'dark')
    cy.reload()
    cy.get('html').should('not.have.class', 'dark')
  })
})

describe('Connections', () => {
  it('connects YouTube Music from pasted headers and disconnects Spotify', () => {
    const connections = { spotify: true, ytmusic: false }
    stubServer()
    cy.intercept('GET', '**/api/auth/status*', (req) =>
      req.reply({ user_id: 'default_user', ...connections, accounts: { spotify: 'neo', ytmusic: connections.ytmusic ? 'Neo' : null }, ytmusic_allowed: true }),
    )
    cy.intercept('POST', '**/api/connections/ytmusic', (req) => {
      connections.ytmusic = true
      req.reply({ connected: true, account_name: 'Neo' })
    }).as('connect')
    cy.intercept('DELETE', '**/api/connections/spotify', (req) => {
      connections.spotify = false
      req.reply({ connected: false })
    }).as('disconnect')

    cy.visit('/#/settings')
    cy.get('button[aria-label="Connect YouTube Music"]').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('full access to your Google account')
      cy.get('textarea').type('cookie: __Secure-3PAPISID=x')
      cy.contains('button', 'Connect').click()
    })
    cy.wait('@connect').its('request.body').should('deep.equal', { headers: 'cookie: __Secure-3PAPISID=x' })
    cy.contains('Connected as Neo')

    cy.get('button[aria-label="Disconnect Spotify"]').click()
    cy.get('[role="dialog"]').contains('button', 'Disconnect').click()
    cy.wait('@disconnect')
    cy.get('button[aria-label="Connect Spotify"]').should('be.visible')
  })
})

describe('Navigation and failure states', () => {
  it('moves between screens from the sidebar and with the back button', () => {
    stubServer({ jobs: [NIGHTLY] })
    cy.visit('/')
    pageTitle('Overview')

    sidebarNav().contains('a', 'Schedules').click()
    pageTitle('Schedules')
    cy.location('hash').should('eq', '#/schedules')
    sidebarNav().contains('a', 'Schedules').should('have.attr', 'aria-current', 'page')

    sidebar().contains('a', 'Settings').click()
    pageTitle('Settings')
    cy.go('back')
    pageTitle('Schedules')

    cy.visit('/#/no-such-page')
    pageTitle('Page not found')
    cy.contains('a', 'Back to overview').click()
    pageTitle('Overview')
  })

  it('says when the server cannot be reached', () => {
    cy.intercept('**/api/**', { forceNetworkError: true })
    cy.visit('/')
    cy.contains('[role="alert"]', "Can't reach the MuSync server").should('be.visible')
  })

  it('asks for sign-in when the server requires it', () => {
    cy.intercept('**/api/**', { statusCode: 401, body: { error: 'Authentication token is missing' } })
    cy.visit('/')
    cy.contains('h1', 'Sign in to MuSync').should('be.visible')
    cy.contains('button', 'Sign in').click()
    cy.contains('Enter your username.')
  })

  it('fits a phone: tab bar instead of sidebar', () => {
    stubServer({ jobs: [NIGHTLY] })
    cy.viewport(390, 844)
    cy.visit('/')
    pageTitle('Overview')

    sidebar().should('not.be.visible')
    cy.get('nav[aria-label="Main"]').filter(':visible').contains('a', 'Sync').click()
    pageTitle('Sync')
    cy.document().then((doc) => {
      expect(doc.documentElement.scrollWidth, 'no sideways scroll').to.be.at.most(390)
    })
  })
})

describe('Demo mode', () => {
  it('previews a sync, and cancels one', () => {
    cy.visit('/#/sync', { onBeforeLoad: (win) => win.sessionStorage.setItem('musync_demo', '1') })
    cy.contains('button', 'Preview').click()
    cy.get('section[aria-label="Preview result"]', { timeout: 60000 }).within(() => {
      cy.contains('Nothing has been changed.')
      cy.contains('summary', 'Gym').click()
      cy.contains('li', 'Redline').should('contain', 'Add')
      cy.contains('button', 'Run this sync').click()
    })
    cy.get('section[aria-label="Sync in progress"]').contains('dt', 'Added').next().should('not.have.text', '0')
    cy.contains('button', 'Cancel').click()
    cy.get('section[aria-label="Sync result"]').should('contain', 'Sync cancelled')
  })

  it('runs a whole simulated sync and review in the browser, with no server', () => {
    const network = cy.spy().as('network')
    cy.intercept('**/api/**', (req) => {
      network(req.url)
      req.reply({ statusCode: 500, body: { error: 'the demo must not call the server' } })
    })
    cy.visit('/', {
      onBeforeLoad(win) {
        win.sessionStorage.setItem('musync_demo', '1')
      },
    })

    cy.contains('Demo mode')
    pageTitle('Overview')
    cy.contains('Recent syncs')

    sidebarNav().contains('a', 'Sync').click()
    pageTitle('Sync')
    cy.contains('button', 'Start sync').click()
    cy.get('section[aria-label="Sync in progress"]').should('be.visible')

    cy.get('section[aria-label="Sync result"]', { timeout: 60000 }).within(() => {
      cy.contains('Sync complete')
      cy.contains('a', /Review 4 tracks/).click()
    })

    cy.get('[role="group"][aria-label="Review queue, 4 tracks left"]')
    cy.contains('button', 'Use this').first().click()
    cy.get('[role="group"][aria-label="Review queue, 3 tracks left"]')

    cy.get('@network').should('not.have.been.called')
  })
})
