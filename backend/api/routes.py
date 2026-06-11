from flask import Blueprint, request, jsonify
import threading
from datetime import datetime, timezone

from backend.database import db, User, SyncJob, ActivityLog, ScheduledJob, FailedTrack
from backend.sync.orchestrator import SyncOrchestrator
from backend.auth.token_manager import TokenManager
from backend.scheduler.manager import SchedulerManager
from backend.auth.auth_middleware import token_required, get_current_user_id
from backend.config import HOSTED_MODE
from backend.utils.executor import sync_executor

api_bp = Blueprint('api', __name__, url_prefix='/api')


# Global scheduler instance
scheduler_manager = SchedulerManager()


@api_bp.route('/health', methods=['GET'])
def health():
    """Health check"""
    return jsonify({"status": "ok", "service": "MuSync 2.0"})


@api_bp.route('/auth/status', methods=['GET'])
@token_required
def auth_status():
    """Get authentication status"""
    if not HOSTED_MODE and not request.args.get('user_id'):
        return jsonify({"error": "user_id required"}), 400
        
    user_id = get_current_user_id()
    spotify_valid = TokenManager.is_token_valid(user_id, 'spotify')
    ytmusic_valid = TokenManager.is_token_valid(user_id, 'ytmusic')
    
    return jsonify({
        "user_id": user_id,
        "spotify": spotify_valid,
        "ytmusic": ytmusic_valid
    })


@api_bp.route('/settings/spotify', methods=['GET'])
@token_required
def get_spotify_settings():
    """Get custom Spotify credentials status"""
    user_id = get_current_user_id()
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
        
    return jsonify({
        "spotify_client_id": user.spotify_client_id,
        "has_spotify_client_secret": bool(user.spotify_client_secret_encrypted)
    })


@api_bp.route('/settings/spotify', methods=['POST'])
@token_required
def save_spotify_settings():
    """Save or clear custom Spotify credentials"""
    user_id = get_current_user_id()
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
        
    data = request.get_json() or {}
    client_id = data.get('spotify_client_id')
    client_secret = data.get('spotify_client_secret')
    
    if not client_id or not client_secret:
        # Clear custom settings (fallback to global default)
        user.spotify_client_id = None
        user.spotify_client_secret_encrypted = None
    else:
        from backend.auth.encryption import encryptor
        user.spotify_client_id = client_id.strip()
        user.spotify_client_secret_encrypted = encryptor.encrypt(client_secret.strip())
        
    db.session.commit()
    return jsonify({"message": "Spotify credentials updated successfully"})


@api_bp.route('/sync/spotify-to-ytmusic', methods=['POST'])
@token_required
def sync_spotify_to_ytmusic():
    """Start Spotify → YouTube Music sync"""
    if not HOSTED_MODE and not request.get_json().get('user_id'):
        return jsonify({"error": "user_id required"}), 400
        
    user_id = get_current_user_id()
    
    # Create sync job
    job = SyncJob(
        user_id=user_id,
        job_type='sync',
        source_service='spotify',
        target_service='ytmusic',
        status='pending',
        started_at=datetime.now(timezone.utc).replace(tzinfo=None)
    )
    db.session.add(job)
    db.session.commit()
    
    # Queue sync in Celery background worker
    from backend.tasks import sync_spotify_to_ytmusic_task
    sync_spotify_to_ytmusic_task.delay(user_id, job.id)
    
    return jsonify({
        "job_id": job.id,
        "status": "started",
        "message": "Sync started in background"
    })


@api_bp.route('/sync/ytmusic-to-spotify', methods=['POST'])
@token_required
def sync_ytmusic_to_spotify():
    """Start YouTube Music → Spotify sync"""
    if not HOSTED_MODE and not request.get_json().get('user_id'):
        return jsonify({"error": "user_id required"}), 400
        
    user_id = get_current_user_id()
    
    job = SyncJob(
        user_id=user_id,
        job_type='sync',
        source_service='ytmusic',
        target_service='spotify',
        status='pending',
        started_at=datetime.now(timezone.utc).replace(tzinfo=None)
    )
    db.session.add(job)
    db.session.commit()
    
    # Queue sync in Celery background worker
    from backend.tasks import sync_ytmusic_to_spotify_task
    sync_ytmusic_to_spotify_task.delay(user_id, job.id)
    
    return jsonify({
        "job_id": job.id,
        "status": "started",
        "message": "Sync started in background"
    })


@api_bp.route('/jobs/<job_id>', methods=['GET'])
@token_required
def get_job(job_id):
    """Get sync job status"""
    user_id = get_current_user_id()
    job = db.session.get(SyncJob, job_id)
    if not job:
        return jsonify({"error": "Job not found"}), 404
        
    if HOSTED_MODE and job.user_id != user_id:
        return jsonify({"error": "Unauthorized"}), 403
    
    return jsonify({
        "id": job.id,
        "status": job.status,
        "job_type": job.job_type,
        "source_service": job.source_service,
        "target_service": job.target_service,
        "progress_percentage": job.progress_percentage,
        "total_playlists": job.total_playlists,
        "total_tracks": job.total_tracks,
        "added_tracks": job.added_tracks,
        "failed_tracks": job.failed_tracks,
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "completed_at": job.completed_at.isoformat() if job.completed_at else None,
        "error_message": job.error_message,
        "current_playlist_name": job.current_playlist_name,
        "current_track_name": job.current_track_name,
        "current_track_artist": job.current_track_artist,
        "current_track_image_url": job.current_track_image_url,
    })


@api_bp.route('/jobs/user/<requested_user_id>', methods=['GET'])
@token_required
def get_user_jobs(requested_user_id):
    """Get all sync jobs for a user"""
    user_id = get_current_user_id()
    if HOSTED_MODE and requested_user_id != user_id:
        return jsonify({"error": "Unauthorized"}), 403
        
    jobs = SyncJob.query.filter_by(user_id=user_id).order_by(
        SyncJob.created_at.desc()
    ).limit(50).all()
    
    return jsonify([{
        "id": job.id,
        "status": job.status,
        "job_type": job.job_type,
        "source_service": job.source_service,
        "target_service": job.target_service,
        "progress_percentage": job.progress_percentage,
        "added_tracks": job.added_tracks,
        "failed_tracks": job.failed_tracks,
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "completed_at": job.completed_at.isoformat() if job.completed_at else None
    } for job in jobs])


@api_bp.route('/scheduler/create', methods=['POST'])
@token_required
def create_scheduled_job():
    """Create a scheduled sync job"""
    user_id = get_current_user_id()
    data = request.get_json()
    name = data.get('name')
    source = data.get('source_service')
    target = data.get('target_service')
    interval = data.get('interval_minutes', 60)
    
    if not HOSTED_MODE and not data.get('user_id'):
        return jsonify({"error": "Missing required fields"}), 400
        
    if not all([name, source, target]):
        return jsonify({"error": "Missing required fields"}), 400
    
    scheduled_job = scheduler_manager.add_job(
        user_id=user_id,
        name=name,
        source_service=source,
        target_service=target,
        interval_minutes=interval
    )
    
    return jsonify({
        "job_id": scheduled_job.id,
        "name": scheduled_job.name,
        "interval_minutes": scheduled_job.schedule_interval_minutes,
        "enabled": scheduled_job.enabled,
        "next_run": scheduled_job.next_run.isoformat() if scheduled_job.next_run else None
    })


@api_bp.route('/scheduler/jobs/<requested_user_id>', methods=['GET'])
@token_required
def get_scheduled_jobs(requested_user_id):
    """Get all scheduled jobs for a user"""
    user_id = get_current_user_id()
    if HOSTED_MODE and requested_user_id != user_id:
        return jsonify({"error": "Unauthorized"}), 403
        
    jobs = scheduler_manager.get_user_jobs(user_id)
    
    return jsonify([{
        "id": job.id,
        "name": job.name,
        "source_service": job.source_service,
        "target_service": job.target_service,
        "interval_minutes": job.schedule_interval_minutes,
        "enabled": job.enabled,
        "last_run": job.last_run.isoformat() if job.last_run else None,
        "next_run": job.next_run.isoformat() if job.next_run else None
    } for job in jobs])


@api_bp.route('/scheduler/jobs/<job_id>', methods=['PUT'])
@token_required
def update_scheduled_job(job_id):
    """Update a scheduled job"""
    user_id = get_current_user_id()
    scheduled_job = db.session.get(ScheduledJob, job_id)
    if not scheduled_job:
        return jsonify({"error": "Job not found"}), 404
        
    if HOSTED_MODE and scheduled_job.user_id != user_id:
        return jsonify({"error": "Unauthorized"}), 403
        
    data = request.get_json()
    enabled = data.get('enabled')
    interval = data.get('interval_minutes')
    
    updated_job = scheduler_manager.update_job(
        job_id=job_id,
        enabled=enabled,
        interval_minutes=interval
    )
    
    if not updated_job:
        return jsonify({"error": "Job not found"}), 404
    
    return jsonify({
        "id": updated_job.id,
        "enabled": updated_job.enabled,
        "interval_minutes": updated_job.schedule_interval_minutes
    })


@api_bp.route('/scheduler/jobs/<job_id>', methods=['DELETE'])
@token_required
def delete_scheduled_job(job_id):
    """Delete a scheduled job"""
    user_id = get_current_user_id()
    scheduled_job = db.session.get(ScheduledJob, job_id)
    if not scheduled_job:
        return jsonify({"error": "Job not found"}), 404
        
    if HOSTED_MODE and scheduled_job.user_id != user_id:
        return jsonify({"error": "Unauthorized"}), 403
        
    success = scheduler_manager.delete_job(job_id)
    
    if not success:
        return jsonify({"error": "Job not found"}), 404
    
    return jsonify({"message": "Job deleted"})


@api_bp.route('/sync/review/<job_id>', methods=['GET'])
@token_required
def get_sync_review(job_id):
    """Get all unmatched tracks for a sync job, with candidate matches"""
    user_id = get_current_user_id()
    job = db.session.get(SyncJob, job_id)
    if not job:
        return jsonify({"error": "Job not found"}), 404
        
    if HOSTED_MODE and job.user_id != user_id:
        return jsonify({"error": "Unauthorized"}), 403
        
    failed_tracks = FailedTrack.query.filter_by(sync_job_id=job_id, resolved=False).all()
    
    return jsonify([{
        "id": ft.id,
        "track_name": ft.track_name,
        "artist_names": ft.artist_names,
        "reason": ft.reason,
        "playlist_name": ft.playlist_name,
        "query_album_name": ft.query_album_name,
        "query_isrc": ft.query_isrc,
        "candidates": ft.candidates
    } for ft in failed_tracks])


@api_bp.route('/sync/resolve/<failed_track_id>', methods=['POST'])
@token_required
def resolve_sync_mismatch(failed_track_id):
    """Manually resolve an unmatched track by selecting a candidate or custom link"""
    user_id = get_current_user_id()
    failed_track = db.session.get(FailedTrack, failed_track_id)
    if not failed_track:
        return jsonify({"error": "Failed track record not found"}), 404
        
    job = failed_track.sync_job
    if HOSTED_MODE and job.user_id != user_id:
        return jsonify({"error": "Unauthorized"}), 403
        
    if failed_track.resolved:
        return jsonify({"error": "Track already resolved"}), 400
        
    data = request.get_json()
    video_id = data.get('videoId')
    spotify_uri = data.get('uri')
    
    if not video_id and not spotify_uri:
        return jsonify({"error": "Must provide videoId or uri"}), 400
        
    try:
        if job.target_service == 'ytmusic':
            if not video_id:
                return jsonify({"error": "videoId required for YouTube Music target"}), 400
                
            from backend.sync.ytmusic_client import YTMusicClient
            yt_client = YTMusicClient(job.user_id)
            
            playlists = yt_client.get_playlists()
            playlist_id = None
            for pl in playlists:
                if pl.get('title') == failed_track.playlist_name:
                    playlist_id = pl.get('playlistId')
                    break
                    
            if not playlist_id:
                new_pl = yt_client.create_playlist(
                    title=failed_track.playlist_name or "Resolved Playlist"
                )
                playlist_id = new_pl.get('playlistId')
                
            yt_client.add_playlist_items(playlist_id, [video_id])
            
        elif job.target_service == 'spotify':
            if not spotify_uri:
                return jsonify({"error": "uri required for Spotify target"}), 400
                
            from backend.sync.spotify_client import SpotifyClient
            sp_client = SpotifyClient(job.user_id)
            
            playlists = sp_client.get_playlists()
            playlist_id = None
            for pl in playlists:
                if pl.get('name') == failed_track.playlist_name:
                    playlist_id = pl.get('id')
                    break
                    
            if not playlist_id:
                new_pl = sp_client.create_playlist(
                    name=failed_track.playlist_name or "Resolved Playlist"
                )
                playlist_id = new_pl.get('id')
                
            sp_client.add_tracks_to_playlist(playlist_id, [spotify_uri])
            
        else:
            return jsonify({"error": f"Unsupported target service: {job.target_service}"}), 400
            
        # Update database resolution status
        failed_track.resolved = True
        failed_track.resolved_at = datetime.now(timezone.utc).replace(tzinfo=None)
        
        # Update sync job stats
        if job.failed_tracks > 0:
            job.failed_tracks -= 1
        job.added_tracks += 1
        
        db.session.commit()
        
        return jsonify({
            "message": "Track resolved and added successfully",
            "failed_track_id": failed_track.id,
            "resolved": True
        })
        
    except Exception as e:
        return jsonify({"error": f"Failed to resolve track: {str(e)}"}), 500
