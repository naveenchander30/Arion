describe('MuSync E2E Application Flows', () => {
  beforeEach(() => {
    // Intercept auth status check - unauthenticated initially
    cy.intercept('GET', '**/api/auth/status*', {
      statusCode: 200,
      body: {
        user_id: 'default_user',
        spotify: false,
        ytmusic: false
      }
    }).as('getAuthStatus');

    // Intercept loading jobs history
    cy.intercept('GET', '**/api/jobs/user/*', {
      statusCode: 200,
      body: []
    }).as('getJobs');

    // Intercept scheduled jobs list
    cy.intercept('GET', '**/api/scheduler/jobs/*', {
      statusCode: 200,
      body: []
    }).as('getScheduledJobs');
  });

  it('displays the landing page when unauthenticated', () => {
    cy.visit('/');
    cy.wait('@getAuthStatus');
    
    // Assert landing page elements are visible
    cy.get('h1').should('contain', 'Sync your music.');
    cy.contains('Get Started').should('be.visible');
    cy.contains('Connect Spotify').should('be.visible');
    cy.contains('Connect YouTube Music').should('be.visible');
  });

  it('navigates to Dashboard after clicking Get Started', () => {
    cy.visit('/');
    cy.wait('@getAuthStatus');
    cy.contains('Get Started').click();

    // Landing page hidden, Dashboard visible
    cy.get('h1').should('contain', 'Dashboard');
    cy.contains('Total Syncs').should('be.visible');
    cy.contains('Sync History').should('be.visible');
  });

  it('renders active sync jobs and stats correctly on Dashboard', () => {
    // Intercept status to mock active connection
    cy.intercept('GET', '**/api/auth/status*', {
      statusCode: 200,
      body: { user_id: 'default_user', spotify: true, ytmusic: true }
    });

    // Mock sync history with 1 running job and 1 success job
    cy.intercept('GET', '**/api/jobs/user/*', {
      statusCode: 200,
      body: [
        {
          id: 'job-active',
          status: 'running',
          job_type: 'sync',
          source_service: 'spotify',
          target_service: 'ytmusic',
          progress_percentage: 65,
          added_tracks: 12,
          failed_tracks: 1,
          total_tracks: 30,
          started_at: new Date().toISOString()
        },
        {
          id: 'job-success',
          status: 'success',
          job_type: 'sync',
          source_service: 'ytmusic',
          target_service: 'spotify',
          progress_percentage: 100,
          added_tracks: 20,
          failed_tracks: 0,
          total_tracks: 20,
          started_at: new Date(Date.now() - 3600000).toISOString(),
          completed_at: new Date(Date.now() - 3590000).toISOString()
        }
      ]
    }).as('getJobsWithRunning');

    // Mock GET details for the active job (polls every 3s)
    cy.intercept('GET', '**/api/jobs/job-active', {
      statusCode: 200,
      body: {
        id: 'job-active',
        status: 'running',
        job_type: 'sync',
        source_service: 'spotify',
        target_service: 'ytmusic',
        progress_percentage: 65,
        total_playlists: 2,
        total_tracks: 30,
        added_tracks: 12,
        failed_tracks: 1,
        started_at: new Date().toISOString(),
        current_playlist_name: 'Workout Mix',
        current_track_name: 'Eye of the Tiger',
        current_track_artist: 'Survivor',
        current_track_image_url: 'https://example.com/art.jpg'
      }
    }).as('getActiveJobDetail');

    cy.visit('/');
    cy.wait('@getJobsWithRunning');

    // Assert stats values
    cy.contains('Total Syncs').parent().within(() => cy.contains('2'));
    cy.contains('Successful').parent().within(() => cy.contains('1'));
    cy.contains('Running').parent().within(() => cy.contains('1'));

    // Assert live sync banner details
    cy.contains('Sync in Progress').should('be.visible');
    cy.contains('Spotify → YT Music').should('be.visible');
    cy.contains('Playlist: Workout Mix').should('be.visible');
    cy.contains('Now: Eye of the Tiger — Survivor').should('be.visible');
    cy.get('img[alt="Album art"]').should('have.attr', 'src', 'https://example.com/art.jpg');
    cy.contains('65%').should('be.visible');
  });

  it('triggers a manual sync from Sync Panel', () => {
    // Authenticated state
    cy.intercept('GET', '**/api/auth/status*', {
      statusCode: 200,
      body: { user_id: 'default_user', spotify: true, ytmusic: true }
    });

    cy.intercept('POST', '**/api/sync/spotify-to-ytmusic', {
      statusCode: 200,
      body: {
        job_id: 'new-job-123',
        status: 'started',
        message: 'Sync started in background'
      }
    }).as('startSync');

    // Spy on window.alert
    const alertStub = cy.stub();
    cy.on('window:alert', alertStub);

    cy.visit('/');

    // Click Sync tab in Sidebar
    cy.get('nav').contains('Sync').click();

    // Make sure source/target defaults are spotify/ytmusic, then click Start New Sync
    cy.contains('Start New Sync').click();

    // Assert API call fired and alert message was shown
    cy.wait('@startSync');
    cy.wrap(alertStub).should('have.been.calledWith', 'Sync started! Check dashboard for progress.');
  });

  it('manages scheduled jobs in Scheduler panel', () => {
    // Authenticated state
    cy.intercept('GET', '**/api/auth/status*', {
      statusCode: 200,
      body: { user_id: 'default_user', spotify: true, ytmusic: true }
    });

    // Mock scheduled jobs
    cy.intercept('GET', '**/api/scheduler/jobs/*', {
      statusCode: 200,
      body: [
        {
          id: 'schedule-1',
          name: 'Daily Backup',
          source_service: 'spotify',
          target_service: 'ytmusic',
          interval_minutes: 1440,
          enabled: true,
          last_run: new Date(Date.now() - 86400000).toISOString(),
          next_run: new Date(Date.now() + 86400000).toISOString()
        }
      ]
    }).as('getSchedules');

    cy.intercept('PUT', '**/api/scheduler/jobs/schedule-1', {
      statusCode: 200,
      body: {
        id: 'schedule-1',
        enabled: false,
        interval_minutes: 1440
      }
    }).as('updateSchedule');

    cy.intercept('DELETE', '**/api/scheduler/jobs/schedule-1', {
      statusCode: 200,
      body: { message: 'Job deleted' }
    }).as('deleteSchedule');

    cy.intercept('POST', '**/api/scheduler/create', {
      statusCode: 200,
      body: {
        job_id: 'schedule-2',
        name: 'Weekly Sync',
        interval_minutes: 10080,
        enabled: true,
        next_run: new Date().toISOString()
      }
    }).as('createSchedule');

    // Auto-confirm window delete dialog
    cy.on('window:confirm', () => true);

    cy.visit('/');

    // Go to Scheduler tab
    cy.get('nav').contains('Scheduler').click();
    cy.wait('@getSchedules');

    // Assert Daily Backup is visible
    cy.contains('Daily Backup').should('be.visible');
    cy.contains('every 1440m').should('be.visible');

    // Click toggle to disable job
    cy.get('button[class*="relative"]').click();
    cy.wait('@updateSchedule');

    // Test Delete Action
    cy.contains('Delete').click();
    cy.wait('@deleteSchedule');

    // Test Create Action
    cy.contains('Create Schedule').click();
    cy.get('input[placeholder="e.g. Daily Sync"]').type('Weekly Sync');
    cy.get('select').eq(0).select('spotify'); // Source
    cy.get('select').eq(1).select('ytmusic'); // Target
    cy.get('input[type="number"]').clear().type('10080'); // Interval
    cy.contains('Save').click();
    cy.wait('@createSchedule');
  });
});
