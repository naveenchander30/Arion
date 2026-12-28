"""One sync, in either direction, that is safe to run again.

For every playlist: read both sides, work out which tracks are missing, add only those. Nothing
is ever removed. A second run finds nothing to add, so a sync that was cancelled or crashed is
resumed by simply starting it again.
"""
import logging
from datetime import timedelta

from backend.database import FailedTrack, PlaylistLink, SyncJob, TrackLink, db
from backend.sync import matcher
from backend.sync.cover_art import settle_close_call
from backend.sync.errors import ProviderAuthError, ProviderError, ProviderNotFound, ProviderWriteBlocked
from backend.sync.types import Playlist, Track
from backend.utils.time import utcnow

logger = logging.getLogger(__name__)

WRITE_EVERY = 50  # tracks; small enough that progress and cancelling stay responsive
MAX_CANDIDATES = 5
MAX_SEARCH_FAILURES_IN_A_ROW = 5
PREVIEW_TRACKS_PER_PLAYLIST = 200
SEARCH_AGAIN_AFTER = timedelta(days=7)  # how long an unanswered review item is taken as is
SERVICE_NAMES = {'spotify': 'Spotify', 'ytmusic': 'YouTube Music'}


class SyncStopped(Exception):
    """The user cancelled, or the job was closed from outside while this worker was busy."""


class SyncOrchestrator:
    """Runs one SyncJob with a client for each side. See the module docstring for the approach."""

    def __init__(self, job: SyncJob, source, target, settle=settle_close_call):
        self.job = job
        self.source = source
        self.target = target
        self.settle = settle
        self.search_failures = 0

    # --- The run as a whole ------------------------------------------------------------------

    def run(self):
        try:
            self._sync_library()
            self._finish('success')
        except SyncStopped:
            self._finish('cancelled')
        except ProviderAuthError as error:
            self._finish('failed', str(error))
            raise
        except ProviderError as error:
            self._finish('failed', str(error))
        except Exception:
            logger.exception('Sync %s crashed', self.job.id)
            self._finish('failed', f'MuSync ran into an unexpected problem. The server log has the details (sync {self.job.id}).')

    def _finish(self, status: str, error: str = None):
        db.session.rollback()  # drop whatever half-finished change caused the error
        db.session.refresh(self.job)
        if self.job.status != 'running':
            return  # already closed from outside
        self.job.status = status
        self.job.error_message = error
        self.job.completed_at = utcnow()
        if status == 'success':
            self.job.progress_percentage = 100
        db.session.commit()

    def _sync_library(self):
        job = self.job
        # An expired sign-in can look like an empty library, so prove both before reading anything.
        self.source.check_session()
        self.target.check_session()

        playlists = self.source.get_playlists()
        self.target_playlists = {p.id: p for p in self.target.get_playlists() if p.owned}
        self.playlist_links = self._load_playlist_links()
        job.total_playlists = len(playlists)
        job.preview = [] if job.dry_run else None
        db.session.commit()

        for position, playlist in enumerate(playlists):
            self._pulse(current_playlist_name=playlist.name[:255], current_track_name=None,
                        current_track_artist=None, current_track_image_url=None,
                        progress_percentage=int(position / len(playlists) * 100))
            try:
                tracks = self.source.get_tracks(playlist.id)
            except ProviderNotFound:
                self._note(f'"{playlist.name}" was skipped: {SERVICE_NAMES[job.source_service]} does not let MuSync read it.')
                continue
            self._sync_playlist(playlist, tracks, position / len(playlists), 1 / len(playlists))

    def _pulse(self, **changes):
        """Show progress, prove the worker is alive and notice a request to stop."""
        for name, value in changes.items():
            setattr(self.job, name, value)
        self.job.heartbeat_at = utcnow()
        db.session.commit()
        db.session.refresh(self.job, ['status', 'cancel_requested'])
        if self.job.cancel_requested or self.job.status != 'running':
            raise SyncStopped

    def _note(self, text: str):
        self.job.notes = [*(self.job.notes or []), text]
        db.session.commit()

    # --- One playlist ------------------------------------------------------------------------

    def _sync_playlist(self, playlist: Playlist, tracks: list, start: float, share: float):
        job = self.job
        tracks = list({track.id: track for track in tracks}.values())
        job.total_tracks += len(tracks)

        target_id = self._find_target_playlist(playlist)
        existing = self.target.get_tracks(target_id) if target_id else []
        self.present = {track.id for track in existing}
        self.present_by_title = {}
        for track in existing:
            self.present_by_title.setdefault(matcher.parse_title(track.name).core, []).append(track)
        self.links, self.reverse_links = self._load_track_links([track.id for track in tracks])
        waiting = self._load_waiting_reviews(playlist)
        preview = {'playlist': playlist.name, 'creates_playlist': target_id is None, 'already_there': 0,
                   'to_add': 0, 'to_review': 0, 'left_out': 0, 'tracks': []}

        to_add = {}  # target id -> source track, in playlist order
        for index, track in enumerate(tracks):
            self._pulse(current_track_name=track.name[:255], current_track_artist=track.artist_line[:255],
                        current_track_image_url=track.image_url,
                        progress_percentage=int((start + share * index / len(tracks)) * 100))
            old_review = waiting.pop(track.id, None)
            match_id, review = self._decide(track, old_review)

            if match_id is None and review is None:
                preview['left_out'] += 1
            elif match_id in self.present or match_id in to_add:
                job.already_there += 1
                preview['already_there'] += 1
            elif match_id:
                to_add[match_id] = track
                preview['to_add'] += 1
                self._preview_track(preview, track, 'add')
            else:
                job.failed_tracks += 1
                preview['to_review'] += 1
                self._preview_track(preview, track, 'review', review['reason'])

            if not job.dry_run:
                self._store_review(playlist, track, review, old_review)
                if len(to_add) >= WRITE_EVERY:
                    target_id = self._write(playlist, target_id, to_add)
                    to_add = {}

        if job.dry_run:
            job.added_tracks += len(to_add)
            job.preview = [*job.preview, preview]
        else:
            if to_add:
                self._write(playlist, target_id, to_add)
            # Whatever is still waiting belongs to tracks that have left the playlist.
            for review in waiting.values():
                self._drop_review(review)
        db.session.commit()

    @staticmethod
    def _preview_track(preview: dict, track: Track, action: str, reason: str = None):
        if len(preview['tracks']) < PREVIEW_TRACKS_PER_PLAYLIST:
            preview['tracks'].append({'title': track.name, 'artists': track.artist_line, 'action': action, 'reason': reason})

    def _write(self, playlist: Playlist, target_id: str | None, to_add: dict) -> str:
        """Add tracks, creating the playlist if needed, and count only what the service confirmed."""
        if target_id is None:
            target_id = self.target.create_playlist(playlist.name, playlist.description)
            self.target_playlists[target_id] = Playlist(target_id, playlist.name)
            self._remember_playlist(playlist.id, target_id)
        result = self.target.add_tracks(target_id, list(to_add))
        self.present.update(result.added)
        self.job.added_tracks += len(result.added)
        for match_id, reason in result.refused.items():
            self.job.failed_tracks += 1
            self._store_review(playlist, to_add[match_id], {'reason': reason, 'candidates': [], 'version': None}, None)
        db.session.commit()
        return target_id

    # --- Which playlist ----------------------------------------------------------------------

    def _load_playlist_links(self) -> dict:
        """Source playlist id -> target playlist id, learned from syncs in either direction."""
        job, links = self.job, {}
        for link in PlaylistLink.query.filter_by(user_id=job.user_id):
            if (link.source_service, link.target_service) == (job.source_service, job.target_service):
                links[link.source_playlist_id] = link.target_playlist_id
            elif (link.source_service, link.target_service) == (job.target_service, job.source_service):
                links.setdefault(link.target_playlist_id, link.source_playlist_id)
        return links

    def _find_target_playlist(self, playlist: Playlist) -> str | None:
        linked = self.playlist_links.get(playlist.id)
        if linked in self.target_playlists:
            return linked
        taken = set(self.playlist_links.values())
        wanted = playlist.name.strip().casefold()
        for candidate in self.target_playlists.values():
            if candidate.name.strip().casefold() == wanted and candidate.id not in taken:
                if self.job.dry_run:
                    self.playlist_links[playlist.id] = candidate.id
                else:
                    self._remember_playlist(playlist.id, candidate.id)
                return candidate.id
        return None

    def _remember_playlist(self, source_id: str, target_id: str):
        job = self.job
        key = dict(user_id=job.user_id, source_service=job.source_service, source_playlist_id=source_id,
                   target_service=job.target_service)
        link = PlaylistLink.query.filter_by(**key).first() or PlaylistLink(**key)
        link.target_playlist_id = target_id
        db.session.add(link)
        db.session.commit()
        self.playlist_links[source_id] = target_id

    # --- Which track -------------------------------------------------------------------------

    def _load_track_links(self, track_ids: list) -> tuple:
        job, links, reverse = self.job, {}, {}
        for start in range(0, len(track_ids), 500):
            ids = track_ids[start:start + 500]
            for link in TrackLink.query.filter(
                    TrackLink.user_id == job.user_id, TrackLink.source_service == job.source_service,
                    TrackLink.target_service == job.target_service, TrackLink.source_track_id.in_(ids)):
                links[link.source_track_id] = link
            # Syncing back must return to the track it came from, not to a third version of it.
            for link in TrackLink.query.filter(
                    TrackLink.user_id == job.user_id, TrackLink.source_service == job.target_service,
                    TrackLink.target_service == job.source_service, TrackLink.target_track_id.in_(ids)):
                reverse.setdefault(link.target_track_id, []).append(link.source_track_id)
        return links, reverse

    def _decide(self, track: Track, old_review) -> tuple:
        """(target track id, None) for a match, (None, review) to ask, (None, None) to leave out."""
        link = self.links.get(track.id)
        if link and link.origin == TrackLink.IGNORED:
            return None, None
        if link and (link.origin == TrackLink.MANUAL or link.matcher_version == matcher.MATCHER_VERSION):
            return link.target_track_id, None

        came_from = self.reverse_links.get(track.id)
        if came_from:
            return next((i for i in came_from if i in self.present), came_from[0]), None

        # Often the track is already there, added by hand. Finding it costs no search.
        there = matcher.rank(track, self.present_by_title.get(matcher.parse_title(track.name).core, []))
        if there and there[0].accepted:
            self._remember_track(track.id, there[0].track.id)
            return there[0].track.id, None

        if old_review and self._still_current(old_review):
            return None, {'reason': old_review.reason, 'candidates': old_review.candidates or [],
                          'version': old_review.matcher_version, 'searched_at': old_review.last_attempted_at}
        return self._search(track)

    @staticmethod
    def _still_current(review: FailedTrack) -> bool:
        return (review.matcher_version == matcher.MATCHER_VERSION and review.last_attempted_at is not None
                and review.last_attempted_at > utcnow() - SEARCH_AGAIN_AFTER)

    def _search(self, track: Track) -> tuple:
        found, ranked = [], []
        try:
            for query in self._queries(track):
                found += self.target.search(query)
                ranked = matcher.rank(track, found)
                if ranked:
                    ranked[0] = self.settle(track, ranked[0])
                    if ranked[0].accepted:
                        self._remember_track(track.id, ranked[0].track.id)
                        self.search_failures = 0
                        return ranked[0].track.id, None
            self.search_failures = 0
        except (ProviderAuthError, ProviderWriteBlocked):
            raise
        except ProviderError as error:
            self.search_failures += 1
            if self.search_failures >= MAX_SEARCH_FAILURES_IN_A_ROW:
                raise
            return None, {'reason': f'The search failed: {error}', 'candidates': [], 'version': None}
        ranked.sort(key=lambda match: match.score, reverse=True)
        return None, {
            'reason': matcher.review_reason(ranked),
            'candidates': [self._candidate(match) for match in ranked[:MAX_CANDIDATES]],
            'version': matcher.MATCHER_VERSION,
        }

    def _queries(self, track: Track):
        """Searches to try in turn; later ones run only if no earlier result was good enough."""
        spotify = self.target.service == 'spotify'
        if track.isrc and spotify:
            yield f'isrc:{track.isrc}'
        artist = track.artists[0] if track.artists else ''
        yield f'{track.name} {artist}'.strip()
        if track.isrc and not spotify:
            yield track.isrc  # undocumented, but YouTube Music often finds a recording by its code
        if track.album:
            yield f'{track.name} {track.album}'

    def _candidate(self, match: matcher.Match) -> dict:
        track = match.track
        return {
            'title': track.name, 'artists': list(track.artists), 'album_name': track.album or '',
            'duration_ms': track.duration_ms, 'thumbnail_url': track.image_url or '',
            'videoId' if self.target.service == 'ytmusic' else 'uri': track.id,
            'videoType': track.video_type or '', 'match_score': match.score, 'reasons': list(match.reasons),
        }

    def _remember_track(self, source_id: str, target_id: str):
        link = self.links.get(source_id)
        if link is None:
            link = TrackLink(user_id=self.job.user_id, source_service=self.job.source_service,
                             source_track_id=source_id, target_service=self.job.target_service)
            self.links[source_id] = link
            db.session.add(link)
        link.target_track_id, link.origin = target_id, TrackLink.AUTO
        link.matcher_version = matcher.MATCHER_VERSION

    # --- The review queue --------------------------------------------------------------------

    def _load_waiting_reviews(self, playlist: Playlist) -> dict:
        """Unanswered items earlier syncs left for this playlist, by source track."""
        if self.job.dry_run:
            return {}
        job = self.job
        rows = FailedTrack.query.join(SyncJob).filter(
            SyncJob.user_id == job.user_id, SyncJob.source_service == job.source_service,
            SyncJob.target_service == job.target_service, SyncJob.id != job.id,
            FailedTrack.source_playlist_id == playlist.id, FailedTrack.resolved.is_(False)).all()
        waiting = {}
        for row in rows:
            if row.source_track_id in waiting:
                self._drop_review(row)
            else:
                waiting[row.source_track_id] = row
        return waiting

    @staticmethod
    def _drop_review(review: FailedTrack):
        review.sync_job.failed_tracks = max(0, (review.sync_job.failed_tracks or 0) - 1)
        db.session.delete(review)

    def _store_review(self, playlist: Playlist, track: Track, review: dict | None, old: FailedTrack | None):
        """Keep one open question per track: a new sync takes over what an older one left."""
        if old:
            self._drop_review(old)
        if review is None:
            return
        db.session.add(FailedTrack(
            sync_job_id=self.job.id, track_name=track.name[:255], artist_names=track.artist_line,
            reason=review['reason'][:255], playlist_name=playlist.name[:255], query_isrc=track.isrc,
            query_album_name=(track.album or '')[:255] or None, candidates=review['candidates'],
            source_track_id=track.id, source_playlist_id=playlist.id, matcher_version=review['version'],
            last_attempted_at=review.get('searched_at') or utcnow(),
        ))
