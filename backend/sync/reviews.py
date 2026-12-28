"""What happens when the user answers a question from the review queue."""
import re

from backend.database import FailedTrack, PlaylistLink, TrackLink, db
from backend.sync.errors import ProviderError
from backend.sync.jobs import make_client
from backend.utils.time import utcnow

ID_PATTERNS = {'ytmusic': r'[A-Za-z0-9_-]{11}', 'spotify': r'spotify:track:[A-Za-z0-9]{22}'}


def check_track_id(service: str, track_id) -> str:
    if not isinstance(track_id, str) or not re.fullmatch(ID_PATTERNS[service], track_id):
        raise ValueError("That is not a YouTube Music video ID" if service == 'ytmusic' else "That is not a Spotify track URI")
    return track_id


def resolve(review: FailedTrack, target_track_id: str):
    """Add the chosen track to its playlist, unless it is there already, and remember the choice."""
    job = review.sync_job
    client = make_client(job.target_service, job.user_id)
    playlist_id = _target_playlist(review, client)
    if target_track_id not in {track.id for track in client.get_tracks(playlist_id)}:
        result = client.add_tracks(playlist_id, [target_track_id])
        if target_track_id in result.refused:
            raise ProviderError(result.refused[target_track_id])
    _remember(review, target_track_id, TrackLink.MANUAL)
    job.added_tracks += 1
    _answer(review)


def dismiss(review: FailedTrack):
    """Leave the track out of this and every later sync."""
    _remember(review, None, TrackLink.IGNORED)
    _answer(review)


def _answer(review: FailedTrack):
    review.resolved, review.resolved_at = True, utcnow()
    review.sync_job.failed_tracks = max(0, review.sync_job.failed_tracks - 1)
    db.session.commit()


def _remember(review: FailedTrack, target_track_id: str | None, origin: str):
    if not review.source_track_id:
        return  # recorded by an older version, which did not keep the track's id
    job = review.sync_job
    key = dict(user_id=job.user_id, source_service=job.source_service, source_track_id=review.source_track_id,
               target_service=job.target_service)
    link = TrackLink.query.filter_by(**key).first() or TrackLink(**key)
    link.target_track_id, link.origin, link.matcher_version = target_track_id, origin, None
    db.session.add(link)


def _target_playlist(review: FailedTrack, client) -> str:
    """The playlist the sync wrote to, found by its remembered link, else by name, else created."""
    job = review.sync_job
    playlists = {p.id: p for p in client.get_playlists() if p.owned}
    forward = PlaylistLink.query.filter_by(user_id=job.user_id, source_service=job.source_service,
                                           source_playlist_id=review.source_playlist_id,
                                           target_service=job.target_service).first()
    if forward and forward.target_playlist_id in playlists:
        return forward.target_playlist_id
    backward = PlaylistLink.query.filter_by(user_id=job.user_id, source_service=job.target_service,
                                            target_service=job.source_service,
                                            target_playlist_id=review.source_playlist_id).first()
    if backward and backward.source_playlist_id in playlists:
        return backward.source_playlist_id

    name = review.playlist_name or 'MuSync'
    found = next((p.id for p in playlists.values() if p.name.strip().casefold() == name.strip().casefold()), None)
    playlist_id = found or client.create_playlist(name)
    if review.source_playlist_id:
        link = forward or PlaylistLink(user_id=job.user_id, source_service=job.source_service,
                                       source_playlist_id=review.source_playlist_id, target_service=job.target_service)
        link.target_playlist_id = playlist_id
        db.session.add(link)
        db.session.commit()  # keep it even if adding the track fails, or a retry would create a second playlist
    return playlist_id
