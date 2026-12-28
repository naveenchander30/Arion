from flask import Blueprint, jsonify, request

from backend import config
from backend.auth.auth_middleware import get_current_user_id, token_required
from backend.auth.encryption import encryptor
from backend.auth.routes import make_connect_ticket
from backend.auth.token_manager import TokenManager
from backend.database import FailedTrack, ScheduledJob, SyncJob, User, db
from backend.scheduler import manager as scheduler
from backend.sync import jobs, reviews
from backend.sync.errors import ProviderAuthError, ProviderError
from backend.sync.ytmusic_client import YTMusicClient, parse_browser_headers
from backend.utils.url import get_auth_base_url

api_bp = Blueprint('api', __name__, url_prefix='/api')

SERVICES = jobs.SERVICES


def body() -> dict:
    """The JSON object sent with the request, or an empty one."""
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def problem(message: str, status: int):
    return jsonify({"error": message}), status


def owned(model, record_id: str):
    """A record of the signed-in user, or None. Somebody else's is reported as missing, not forbidden."""
    record = db.session.get(model, record_id)
    if record is None:
        return None
    owner = record.sync_job.user_id if model is FailedTrack else record.user_id
    return record if owner == get_current_user_id() else None


def iso(moment):
    return moment.isoformat() if moment else None


@api_bp.route('/health', methods=['GET'])
def health():
    """Is this process up? Used to decide whether to restart it, so it checks nothing else."""
    return jsonify({"status": "ok", "service": "MuSync 2.0"})


@api_bp.route('/ready', methods=['GET'])
def ready():
    """Can it do its work? Checks the database and the queue."""
    from backend.app import database_ready
    from backend.sync.queue import queue_ready
    checks = {"database": database_ready(), "queue": queue_ready()}
    return jsonify({"ready": all(checks.values()), "checks": checks}), 200 if all(checks.values()) else 503


# --- Connections ---------------------------------------------------------------------------------

@api_bp.route('/auth/status', methods=['GET'])
@token_required
def auth_status():
    """Which services are connected"""
    user_id = get_current_user_id()
    accounts = {}
    for service in SERVICES:
        credential = TokenManager.get_credential(user_id, service)
        accounts[service] = credential.account_name if credential else None
    return jsonify({
        "user_id": user_id,
        **{service: TokenManager.is_connected(user_id, service) for service in SERVICES},
        "accounts": accounts,
        "ytmusic_allowed": config.ALLOW_YTMUSIC_BROWSER_LOGIN,
    })


@api_bp.route('/connections/spotify/ticket', methods=['POST'])
@token_required
def spotify_ticket():
    """A one-minute ticket that lets the next page load connect Spotify for this user"""
    return jsonify({"ticket": make_connect_ticket(get_current_user_id())})


@api_bp.route('/connections/ytmusic', methods=['POST'])
@token_required
def connect_ytmusic():
    """Connect YouTube Music with request headers copied from the user's browser"""
    if not config.ALLOW_YTMUSIC_BROWSER_LOGIN:
        return problem("This server does not accept YouTube Music sign-ins. Run your own MuSync to use it.", 403)
    try:
        headers = parse_browser_headers(str(body().get('headers') or ''))
        user_id = get_current_user_id()
        account = YTMusicClient(user_id, headers=headers).check_session()
    except ValueError as error:
        return problem(str(error), 400)
    except ProviderAuthError:
        return problem("YouTube Music did not accept that sign-in. Copy the headers again from a signed-in page.", 400)
    except ProviderError as error:
        return problem(str(error), 502)
    TokenManager.save_ytmusic_headers(user_id, headers, account)
    return jsonify({"connected": True, "account_name": account})


@api_bp.route('/connections/<service>', methods=['DELETE'])
@token_required
def disconnect(service):
    """Forget the sign-in for a service. Playlists, history and remembered matches stay."""
    if service not in SERVICES:
        return problem("Unknown service", 404)
    if jobs.active_job(get_current_user_id()):
        return problem("A sync is running. Cancel it before you disconnect.", 409)
    TokenManager.disconnect(get_current_user_id(), service)
    return jsonify({"connected": False})


# --- Settings ------------------------------------------------------------------------------------

@api_bp.route('/settings/spotify', methods=['GET'])
@token_required
def get_spotify_settings():
    """Get custom Spotify credentials status"""
    user_id = get_current_user_id()
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
        
    return jsonify({
        "spotify_client_id": user.spotify_client_id,
        "has_spotify_client_secret": bool(user.spotify_client_secret_encrypted),
        "redirect_uri": f"{get_auth_base_url()}/auth/spotify/callback"
    })


@api_bp.route('/settings/spotify', methods=['POST'])
@token_required
def save_spotify_settings():
    """Save or clear custom Spotify credentials"""
    user_id = get_current_user_id()
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
        
    data = body()
    client_id = data.get('spotify_client_id')
    client_secret = data.get('spotify_client_secret')
    
    if not client_id or not client_secret:
        # Clear custom settings (fallback to global default)
        user.spotify_client_id = None
        user.spotify_client_secret_encrypted = None
    else:
        user.spotify_client_id = client_id.strip()
        user.spotify_client_secret_encrypted = encryptor.encrypt(client_secret.strip())
        
    db.session.commit()
    return jsonify({"message": "Spotify credentials updated successfully"})


# --- Syncs ---------------------------------------------------------------------------------------

def start(source: str, target: str):
    user_id = get_current_user_id()
    names = {'spotify': 'Spotify', 'ytmusic': 'YouTube Music'}
    for service in (source, target):
        if not TokenManager.is_connected(user_id, service):
            return problem(f"Connect {names[service]} first.", 409)
    dry_run = body().get('dry_run') is True
    try:
        job = jobs.start_sync(user_id, source, target, dry_run=dry_run)
    except jobs.SyncAlreadyRunning as error:
        return problem(str(error), 409)
    except jobs.QueueUnavailable as error:
        return problem(str(error), 503)
    return jsonify({"job_id": job.id, "status": "started", "dry_run": dry_run,
                    "message": "Preview started" if dry_run else "Sync started in background"})


@api_bp.route('/sync/spotify-to-ytmusic', methods=['POST'])
@token_required
def sync_spotify_to_ytmusic():
    """Start Spotify → YouTube Music. With {"dry_run": true}, only report what would change."""
    return start('spotify', 'ytmusic')


@api_bp.route('/sync/ytmusic-to-spotify', methods=['POST'])
@token_required
def sync_ytmusic_to_spotify():
    """Start YouTube Music → Spotify. With {"dry_run": true}, only report what would change."""
    return start('ytmusic', 'spotify')


def summary(job: SyncJob) -> dict:
    return {
        "id": job.id,
        "status": job.status,
        "job_type": job.job_type,
        "source_service": job.source_service,
        "target_service": job.target_service,
        "progress_percentage": job.progress_percentage,
        "added_tracks": job.added_tracks,
        "failed_tracks": job.failed_tracks,
        "already_there": job.already_there,
        "dry_run": job.dry_run,
        "started_at": iso(job.started_at),
        "completed_at": iso(job.completed_at),
    }


@api_bp.route('/jobs/<job_id>', methods=['GET'])
@token_required
def get_job(job_id):
    """One sync with its live progress"""
    job = owned(SyncJob, job_id)
    if not job:
        return problem("Job not found", 404)
    return jsonify({
        **summary(job),
        "total_playlists": job.total_playlists,
        "total_tracks": job.total_tracks,
        "error_message": job.error_message,
        "cancel_requested": job.cancel_requested,
        "preview": job.preview,
        "notes": job.notes or [],
        "current_playlist_name": job.current_playlist_name,
        "current_track_name": job.current_track_name,
        "current_track_artist": job.current_track_artist,
        "current_track_image_url": job.current_track_image_url,
    })


@api_bp.route('/jobs/<job_id>/cancel', methods=['POST'])
@token_required
def cancel_job(job_id):
    """Stop a sync. Tracks it already added stay."""
    job = owned(SyncJob, job_id)
    if not job:
        return problem("Job not found", 404)
    if job.status not in jobs.ACTIVE:
        return problem("This sync has already ended.", 409)
    jobs.cancel(job)
    return jsonify({"id": job.id, "status": job.status, "cancel_requested": job.cancel_requested})


@api_bp.route('/jobs/user/<requested_user_id>', methods=['GET'])
@token_required
def get_user_jobs(requested_user_id):
    """The 50 most recent syncs"""
    user_id = get_current_user_id()
    if requested_user_id != user_id:
        return problem("Unauthorized", 403)
    recent = SyncJob.query.filter_by(user_id=user_id).order_by(SyncJob.created_at.desc()).limit(50).all()
    return jsonify([summary(job) for job in recent])


# --- Review --------------------------------------------------------------------------------------

@api_bp.route('/sync/review/<job_id>', methods=['GET'])
@token_required
def get_sync_review(job_id):
    """The tracks of a sync that wait for a decision, with candidate matches"""
    job = owned(SyncJob, job_id)
    if not job:
        return problem("Job not found", 404)
    waiting = FailedTrack.query.filter_by(sync_job_id=job_id, resolved=False).order_by(FailedTrack.created_at).all()
    return jsonify([{
        "id": track.id,
        "track_name": track.track_name,
        "artist_names": track.artist_names,
        "reason": track.reason,
        "playlist_name": track.playlist_name,
        "query_album_name": track.query_album_name,
        "query_isrc": track.query_isrc,
        "candidates": track.candidates or []
    } for track in waiting])


@api_bp.route('/sync/resolve/<failed_track_id>', methods=['POST'])
@token_required
def resolve_sync_mismatch(failed_track_id):
    """Add the version the user chose, and remember the choice for later syncs"""
    track = owned(FailedTrack, failed_track_id)
    if not track:
        return problem("Failed track record not found", 404)
    if track.resolved:
        return problem("Track already resolved", 400)
    field = 'videoId' if track.sync_job.target_service == 'ytmusic' else 'uri'
    try:
        target_id = reviews.check_track_id(track.sync_job.target_service, body().get(field))
        reviews.resolve(track, target_id)
    except ValueError as error:
        return problem(str(error), 400)
    except ProviderAuthError as error:
        db.session.rollback()
        jobs.mark_for_reconnect(get_current_user_id(), error.service)
        return problem(str(error), 409)
    except ProviderError as error:
        db.session.rollback()
        return problem(str(error), 502)
    return jsonify({"message": "Track resolved and added successfully", "failed_track_id": track.id, "resolved": True})


@api_bp.route('/sync/dismiss/<failed_track_id>', methods=['POST'])
@token_required
def dismiss_sync_mismatch(failed_track_id):
    """Leave a track out, now and in later syncs"""
    track = owned(FailedTrack, failed_track_id)
    if not track:
        return problem("Failed track record not found", 404)
    if track.resolved:
        return problem("Track already resolved", 400)
    reviews.dismiss(track)
    return jsonify({"failed_track_id": track.id, "dismissed": True})


# --- Schedules -----------------------------------------------------------------------------------

def schedule_json(schedule: ScheduledJob) -> dict:
    return {
        "id": schedule.id,
        "name": schedule.name,
        "source_service": schedule.source_service,
        "target_service": schedule.target_service,
        "interval_minutes": schedule.schedule_interval_minutes,
        "enabled": schedule.enabled,
        "last_run": iso(schedule.last_run),
        "next_run": iso(schedule.next_run)
    }


def schedule_fields(data: dict) -> dict:
    """The validated name, interval and enabled fields that are present. Raises ValueError."""
    fields = {}
    if data.get('name') is not None:
        name = str(data['name']).strip()
        if not name or len(name) > 255:
            raise ValueError("Give the schedule a name of up to 255 characters")
        fields['name'] = name
    if data.get('interval_minutes') is not None:
        interval = data['interval_minutes']
        if type(interval) is not int or not scheduler.MIN_INTERVAL_MINUTES <= interval <= 525_600:
            raise ValueError(f"Choose an interval of at least {scheduler.MIN_INTERVAL_MINUTES} minutes")
        fields['interval_minutes'] = interval
    if data.get('enabled') is not None:
        if not isinstance(data['enabled'], bool):
            raise ValueError("enabled must be true or false")
        fields['enabled'] = data['enabled']
    return fields


@api_bp.route('/scheduler/create', methods=['POST'])
@token_required
def create_scheduled_job():
    """Create a recurring sync"""
    data = body()
    source, target = data.get('source_service'), data.get('target_service')
    if not all([data.get('name'), source, target]):
        return problem("Missing required fields", 400)
    if source not in SERVICES or target not in SERVICES or source == target:
        return problem("Choose two different services", 400)
    try:
        fields = schedule_fields(data)
    except ValueError as error:
        return problem(str(error), 400)
    schedule = scheduler.create(get_current_user_id(), fields['name'], source, target, fields.get('interval_minutes', 60))
    return jsonify({**schedule_json(schedule), "job_id": schedule.id})


@api_bp.route('/scheduler/jobs/<requested_user_id>', methods=['GET'])
@token_required
def get_scheduled_jobs(requested_user_id):
    """All recurring syncs"""
    user_id = get_current_user_id()
    if requested_user_id != user_id:
        return problem("Unauthorized", 403)
    schedules = ScheduledJob.query.filter_by(user_id=user_id).order_by(ScheduledJob.created_at).all()
    return jsonify([schedule_json(schedule) for schedule in schedules])


@api_bp.route('/scheduler/jobs/<job_id>', methods=['PUT'])
@token_required
def update_scheduled_job(job_id):
    """Rename, pause, resume or change how often a recurring sync runs"""
    schedule = owned(ScheduledJob, job_id)
    if not schedule:
        return problem("Job not found", 404)
    try:
        scheduler.update(schedule, **schedule_fields(body()))
    except ValueError as error:
        return problem(str(error), 400)
    return jsonify(schedule_json(schedule))


@api_bp.route('/scheduler/jobs/<job_id>', methods=['DELETE'])
@token_required
def delete_scheduled_job(job_id):
    """Delete a recurring sync"""
    schedule = owned(ScheduledJob, job_id)
    if not schedule:
        return problem("Job not found", 404)
    db.session.delete(schedule)
    db.session.commit()
    return jsonify({"message": "Job deleted"})
