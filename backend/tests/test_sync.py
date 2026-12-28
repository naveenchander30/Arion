"""Whole syncs through the API's job service, against in-memory libraries."""
import pytest

from backend.database import FailedTrack, PlaylistLink, SyncJob, TrackLink, db
from backend.sync import matcher
from backend.sync.errors import ProviderAuthError, ProviderError, ProviderWriteBlocked
from backend.sync.jobs import start_sync
from backend.auth.token_manager import TokenManager


@pytest.fixture
def spotify(services):
    return services['spotify']


@pytest.fixture
def ytmusic(services):
    return services['ytmusic']


def sync(source='spotify', target='ytmusic', **options) -> SyncJob:
    job = start_sync('default_user', source, target, **options)
    db.session.refresh(job)
    return job


def both(spotify, ytmusic, *names):
    """The same songs on both services; returns the Spotify ones."""
    for name in names:
        ytmusic.song(name)
    return [spotify.song(name) for name in names]


class TestFirstSync:
    def test_creates_the_playlist_and_adds_in_order(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Paper Lanterns', 'Tin Roof', 'Quartz'))
        job = sync()
        assert (job.status, job.added_tracks, job.failed_tracks, job.total_tracks) == ('success', 3, 0, 3)
        assert job.progress_percentage == 100
        assert ytmusic.names_in('Evening') == ['Paper Lanterns', 'Tin Roof', 'Quartz']

    def test_works_the_other_way(self, spotify, ytmusic):
        both(spotify, ytmusic, 'Tin Roof')
        ytmusic.playlist('Evening', *ytmusic.catalog)
        assert sync('ytmusic', 'spotify').added_tracks == 1
        assert spotify.names_in('Evening') == ['Tin Roof']

    def test_uses_an_existing_playlist_of_that_name(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Tin Roof'))
        ytmusic.playlist(' evening', ytmusic.song('Something Else'))
        sync()
        assert len(ytmusic.playlists) == 1
        assert ytmusic.names_in(' evening') == ['Something Else', 'Tin Roof']

    def test_never_writes_to_a_playlist_somebody_else_owns(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Tin Roof'))
        theirs = ytmusic.playlist('Evening', owned=False)
        sync()
        assert ytmusic.contents[theirs] == []
        assert len(ytmusic.playlists) == 2

    def test_two_playlists_with_one_name_stay_two(self, spotify, ytmusic):
        songs = both(spotify, ytmusic, 'Tin Roof', 'Quartz')
        spotify.playlist('Mix', songs[0])
        spotify.playlist('Mix', songs[1])
        sync()
        sync()
        assert sorted(len(ids) for ids in ytmusic.contents.values()) == [1, 1]

    def test_does_not_create_a_playlist_with_nothing_to_put_in(self, spotify, ytmusic):
        spotify.playlist('Empty')
        spotify.playlist('Unmatched', spotify.song('Unknown Song'))
        sync()
        assert ytmusic.playlists == {}

    def test_writes_long_playlists_in_batches(self, spotify, ytmusic):
        spotify.playlist('Long', *both(spotify, ytmusic, *[f'Track number {n}' for n in range(120)]))
        assert sync().added_tracks == 120
        assert [len(w[2]) for w in ytmusic.writes if w[0] == 'add'] == [50, 50, 20]


class TestRunningAgain:
    def test_a_second_run_changes_nothing_and_searches_nothing(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Paper Lanterns', 'Tin Roof'))
        sync()
        ytmusic.writes.clear(), ytmusic.searches.clear()
        job = sync()
        assert (job.status, job.added_tracks, job.already_there) == ('success', 0, 2)
        assert ytmusic.writes == [] and ytmusic.searches == []

    def test_adds_only_what_is_new(self, spotify, ytmusic):
        songs = both(spotify, ytmusic, 'Paper Lanterns', 'Tin Roof')
        playlist = spotify.playlist('Evening', songs[0])
        sync()
        spotify.contents[playlist].append(songs[1].id)
        assert sync().added_tracks == 1
        assert ytmusic.names_in('Evening') == ['Paper Lanterns', 'Tin Roof']

    def test_recognises_tracks_the_user_added_by_hand(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Tin Roof'))
        ytmusic.playlist('Evening', ytmusic.catalog[0])
        job = sync()
        assert (job.added_tracks, job.already_there) == (0, 1)
        assert ytmusic.searches == []

    def test_there_and_back_adds_nothing(self, spotify, ytmusic):
        # Two pressings exist on Spotify. Going back must find the one we came from.
        first = spotify.song('Tin Roof', length=200)
        ytmusic.song('Tin Roof', length=203)
        spotify.song('Tin Roof', length=203)
        spotify.playlist('Evening', first)
        sync()
        job = sync('ytmusic', 'spotify')
        assert (job.added_tracks, job.already_there) == (0, 1)
        assert spotify.names_in('Evening') == ['Tin Roof']
        assert len(ytmusic.playlists) == len(spotify.playlists) == 1

    def test_follows_a_renamed_playlist(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Tin Roof'))
        sync()
        (target_id, target), = ytmusic.playlists.items()
        ytmusic.playlists[target_id] = type(target)(target_id, 'Renamed')
        assert sync().added_tracks == 0
        assert len(ytmusic.playlists) == 1

    def test_one_song_twice_in_the_source_is_added_once(self, spotify, ytmusic):
        ytmusic.song('Tin Roof')
        spotify.playlist('Evening', spotify.song('Tin Roof'), spotify.song('Tin Roof - 2011 Remaster'))
        job = sync()
        assert (job.added_tracks, job.already_there) == (1, 1)

    def test_a_better_matcher_looks_again_but_keeps_manual_choices(self, spotify, ytmusic, monkeypatch):
        songs = both(spotify, ytmusic, 'Paper Lanterns', 'Tin Roof')
        spotify.playlist('Evening', *songs)
        sync()
        chosen = TrackLink.query.filter_by(source_track_id=songs[0].id).one()
        chosen.origin, chosen.matcher_version = TrackLink.MANUAL, None
        for ids in ytmusic.contents.values():
            ids.clear()
        ytmusic.searches.clear()
        db.session.commit()
        monkeypatch.setattr(matcher, 'MATCHER_VERSION', matcher.MATCHER_VERSION + 1)
        assert sync().added_tracks == 2
        assert ytmusic.searches == ['Tin Roof Mira Sol']


class TestReviewQueue:
    def test_a_doubtful_track_is_held_back_with_its_reason(self, spotify, ytmusic):
        ytmusic.song('Gravel (Live)')
        spotify.playlist('Evening', spotify.song('Gravel'))
        job = sync()
        assert (job.status, job.added_tracks, job.failed_tracks) == ('success', 0, 1)
        item = FailedTrack.query.one()
        assert item.reason == 'Different version: live'
        assert item.candidates[0]['title'] == 'Gravel (Live)'
        assert item.candidates[0]['videoId'] == ytmusic.catalog[0].id

    def test_running_again_does_not_ask_twice_or_search_twice(self, spotify, ytmusic):
        ytmusic.song('Gravel (Live)')
        spotify.playlist('Evening', spotify.song('Gravel'))
        first = sync()
        ytmusic.searches.clear()
        second = sync()
        db.session.refresh(first)
        assert (first.failed_tracks, second.failed_tracks) == (0, 1)
        assert FailedTrack.query.one().sync_job_id == second.id
        assert ytmusic.searches == []

    def test_a_track_that_left_the_playlist_leaves_the_queue(self, spotify, ytmusic):
        playlist = spotify.playlist('Evening', spotify.song('Unknown Song'))
        sync()
        spotify.contents[playlist].clear()
        sync()
        assert FailedTrack.query.count() == 0
        assert {job.failed_tracks for job in SyncJob.query} == {0}

    def test_a_refused_track_is_reported_not_counted(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Paper Lanterns', 'Tin Roof'))
        ytmusic.refuses.add(ytmusic.catalog[0].id)
        job = sync()
        assert (job.added_tracks, job.failed_tracks) == (1, 1)
        assert FailedTrack.query.one().track_name == 'Paper Lanterns'


class TestPreview:
    def test_writes_nothing_and_says_what_would_happen(self, spotify, ytmusic):
        ytmusic.song('Gravel (Live)')
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Tin Roof'), spotify.song('Gravel'))
        job = sync(dry_run=True)
        assert ytmusic.writes == []
        assert FailedTrack.query.count() == PlaylistLink.query.count() == 0
        assert (job.status, job.added_tracks, job.failed_tracks) == ('success', 1, 1)
        plan, = job.preview
        assert plan['creates_playlist'] is True and plan['to_add'] == 1 and plan['to_review'] == 1
        assert [(t['title'], t['action']) for t in plan['tracks']] == [('Tin Roof', 'add'), ('Gravel', 'review')]

    def test_the_real_run_reuses_what_the_preview_found(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Tin Roof'))
        sync(dry_run=True)
        ytmusic.searches.clear()
        assert sync().added_tracks == 1
        assert ytmusic.searches == []


class TestWhenThingsGoWrong:
    def test_cancelling_keeps_what_was_added_and_a_new_run_finishes(self, spotify, ytmusic):
        spotify.playlist('Long', *both(spotify, ytmusic, *[f'Track number {n}' for n in range(70)]))

        def cancel_late(query):
            if len(ytmusic.searches) == 60:
                SyncJob.query.filter_by(status='running').update({'cancel_requested': True})
                db.session.commit()
        ytmusic.on_search = cancel_late
        job = sync()
        assert (job.status, job.added_tracks) == ('cancelled', 50)
        assert sync().added_tracks == 20
        assert len(ytmusic.names_in('Long')) == 70

    def test_an_expired_sign_in_stops_before_anything_is_read(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Tin Roof'))
        ytmusic.session_error = ProviderAuthError('Connect YouTube Music again.', 'ytmusic')
        job = sync()
        assert (job.status, job.error_message) == ('failed', 'Connect YouTube Music again.')
        assert ytmusic.writes == []
        assert TokenManager.is_connected('default_user', 'ytmusic') is False
        assert TokenManager.is_connected('default_user', 'spotify') is True

    def test_one_failed_search_does_not_stop_the_sync(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Paper Lanterns', 'Tin Roof'))

        def fail_once(query):
            if len(ytmusic.searches) == 1:
                raise ProviderError('timeout')
        ytmusic.on_search = fail_once
        job = sync()
        assert (job.status, job.added_tracks, job.failed_tracks) == ('success', 1, 1)
        # A failed search is no answer, so the next run tries it again.
        ytmusic.on_search = None
        assert sync().added_tracks == 1
        assert FailedTrack.query.count() == 0

    def test_gives_up_when_every_search_fails(self, spotify, ytmusic):
        spotify.playlist('Evening', *both(spotify, ytmusic, *[f'Track number {n}' for n in range(20)]))
        ytmusic.on_search = lambda query: (_ for _ in ()).throw(ProviderError('YouTube Music is down.'))
        job = sync()
        assert (job.status, job.error_message) == ('failed', 'YouTube Music is down.')
        assert len(ytmusic.searches) == 5

    def test_stops_at_once_when_writes_are_blocked(self, spotify, ytmusic, monkeypatch):
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Tin Roof'))

        def blocked(*args):
            raise ProviderWriteBlocked('Confirm in the browser.')
        monkeypatch.setattr(ytmusic, 'add_tracks', blocked)
        job = sync()
        assert (job.status, job.added_tracks, job.error_message) == ('failed', 0, 'Confirm in the browser.')

    def test_skips_a_playlist_it_may_not_read_and_says_so(self, spotify, ytmusic):
        spotify.unreadable.add(spotify.playlist('Locked'))
        spotify.playlist('Evening', *both(spotify, ytmusic, 'Tin Roof'))
        job = sync()
        assert (job.status, job.added_tracks) == ('success', 1)
        assert job.notes == ['"Locked" was skipped: Spotify does not let MuSync read it.']

    def test_a_bug_does_not_leak_its_details_to_the_user(self, spotify, ytmusic, monkeypatch):
        def broken():
            raise RuntimeError('password=hunter2')
        monkeypatch.setattr(spotify, 'get_playlists', broken)
        job = sync()
        assert job.status == 'failed'
        assert 'hunter2' not in job.error_message and job.id in job.error_message

    def test_very_long_names_fit_the_database(self, spotify, ytmusic):
        spotify.playlist('P' * 400, spotify.song('N' * 400, artist='A' * 400, album='B' * 400))
        assert sync().status == 'success'
        assert len(FailedTrack.query.one().track_name) == 255
