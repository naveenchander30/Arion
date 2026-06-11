import threading
import time
from datetime import datetime, timezone
from backend.database import db, SyncJob, FailedTrack, PlaylistSnapshot
from backend.sync.spotify_client import SpotifyClient
from backend.sync.ytmusic_client import YTMusicClient
from backend.sync.matcher import find_best_match, calculate_match_score
from backend.sync.checkpoint import CheckpointManager


def normalize_ytmusic_track(track):
    """Convert YT Music track format to matcher format"""
    thumbnails = track.get('thumbnails', [])
    thumbnail_url = thumbnails[0].get('url') if thumbnails else None
    
    album = track.get('album', {})
    album_name = album.get('name') if isinstance(album, dict) else (album or None)
    
    return {
        'name': track.get('title', track.get('name', '')),
        'artists': [a.get('name', '') for a in track.get('artists', []) if isinstance(a, dict)] if track.get('artists') else [],
        'duration_ms': int(track.get('durationMs', track.get('duration_ms', 0) or 0)) if track.get('durationMs') or track.get('duration_ms') else 0,
        'album_name': album_name,
        'thumbnail_url': thumbnail_url,
        'videoId': track.get('videoId'),
        'videoType': track.get('videoType'),
    }


def normalize_spotify_track(track):
    """Convert Spotify track format to matcher format"""
    album = track.get('album', {})
    images = album.get('images', [])
    thumbnail_url = images[0].get('url') if images else None
    
    return {
        'name': track.get('name', track.get('title', '')),
        'artists': [a.get('name', '') for a in track.get('artists', []) if isinstance(a, dict)] if track.get('artists') else [],
        'duration_ms': track.get('duration_ms', int(track.get('durationMs', 0) or 0)),
        'album_name': album.get('name') if album else None,
        'thumbnail_url': thumbnail_url,
        'uri': track.get('uri'),
        'isrc': track.get('external_ids', {}).get('isrc') if track.get('external_ids') else None
    }


class SyncOrchestrator:
    """Orchestrate sync operations between Spotify and YouTube Music"""
    
    def __init__(self, user_id: str):
        self.user_id = user_id
        self.spotify = SpotifyClient(user_id)
        self.ytmusic = YTMusicClient(user_id)
        self.sync_logs = []
        self.is_running = False
        self.lock = threading.Lock()
    
    def log(self, message: str, level: str = "INFO"):
        """Add log message"""
        timestamp = datetime.now(timezone.utc).replace(tzinfo=None).strftime('%H:%M:%S')
        log_entry = {
            "timestamp": timestamp,
            "level": level,
            "message": message
        }
        
        with self.lock:
            self.sync_logs.append(log_entry)
            
    def _search_and_match_ytmusic(self, query_track, threshold=0.90):
        """Perform multi-stage search fallback for YouTube Music target"""
        # Tier 1: Title + Artist
        q1 = f"{query_track['name']} {' '.join(query_track['artists'])}"
        normalized = []
        try:
            results = self.ytmusic.search(q1, limit=5)
            video_results = [r for r in results if r.get('videoType') == 'MUSIC_VIDEO_TYPE_ATV' or r.get('videoId')]
            normalized = [normalize_ytmusic_track(r) for r in video_results]
            best = find_best_match(query_track, normalized, threshold)
            if best:
                return best, normalized
        except Exception as e:
            self.log(f"YTMusic Tier 1 search failed: {e}", "WARNING")

        # Tier 2: Title + Album
        album_name = query_track.get('album_name')
        if album_name:
            q2 = f"{query_track['name']} {album_name}"
            try:
                results2 = self.ytmusic.search(q2, limit=5)
                video_results2 = [r for r in results2 if r.get('videoType') == 'MUSIC_VIDEO_TYPE_ATV' or r.get('videoId')]
                normalized2 = [normalize_ytmusic_track(r) for r in video_results2]
                best = find_best_match(query_track, normalized2, threshold)
                if best:
                    return best, normalized2
                
                # Combine unique results
                seen = set()
                combined = []
                for item in normalized + normalized2:
                    vid = item.get('videoId')
                    if vid and vid not in seen:
                        seen.add(vid)
                        combined.append(item)
                return None, combined[:5]
            except Exception as e:
                self.log(f"YTMusic Tier 2 search failed: {e}", "WARNING")
                
        return None, normalized[:5]

    def _search_and_match_spotify(self, query_track, threshold=0.90):
        """Perform multi-stage search fallback for Spotify target"""
        # Tier 0: Exact ISRC match
        isrc = query_track.get('isrc')
        if isrc:
            try:
                results = self.spotify.search_track(f"isrc:{isrc}", limit=5)
                tracks_list = results.get('tracks', {}).get('items', [])
                normalized = [normalize_spotify_track(r) for r in tracks_list]
                best = find_best_match(query_track, normalized, threshold)
                if best:
                    return best, normalized
            except Exception as e:
                self.log(f"Spotify ISRC search failed: {e}", "WARNING")

        # Tier 1: Title + Artist
        q1 = f"{query_track['name']} {' '.join(query_track['artists'])}"
        normalized = []
        try:
            results = self.spotify.search_track(q1, limit=5)
            tracks_list = results.get('tracks', {}).get('items', [])
            normalized = [normalize_spotify_track(r) for r in tracks_list]
            best = find_best_match(query_track, normalized, threshold)
            if best:
                return best, normalized
        except Exception as e:
            self.log(f"Spotify Tier 1 search failed: {e}", "WARNING")

        # Tier 2: Title + Album
        album_name = query_track.get('album_name')
        if album_name:
            q2 = f"{query_track['name']} album:{album_name}"
            try:
                results2 = self.spotify.search_track(q2, limit=5)
                tracks_list2 = results2.get('tracks', {}).get('items', [])
                normalized2 = [normalize_spotify_track(r) for r in tracks_list2]
                best = find_best_match(query_track, normalized2, threshold)
                if best:
                    return best, normalized2
                
                # Combine unique results
                seen = set()
                combined = []
                for item in normalized + normalized2:
                    uri = item.get('uri')
                    if uri and uri not in seen:
                        seen.add(uri)
                        combined.append(item)
                return None, combined[:5]
            except Exception as e:
                self.log(f"Spotify Tier 2 search failed: {e}", "WARNING")
                
        return None, normalized[:5]
            
    def sync_spotify_to_ytmusic(self, job_id: str = None, resume_from: dict = None):
        """Sync Spotify playlists to YouTube Music"""
        self.is_running = True
        self.log("Starting Spotify → YouTube Music sync")
        
        try:
            if job_id:
                job = db.session.get(SyncJob, job_id)
            else:
                job = SyncJob(
                    user_id=self.user_id,
                    job_type='sync',
                    source_service='spotify',
                    target_service='ytmusic',
                    status='running',
                    started_at=datetime.now(timezone.utc).replace(tzinfo=None)
                )
                db.session.add(job)
                db.session.commit()
                job_id = job.id
                
            checkpoint = resume_from or CheckpointManager.load_checkpoint(job_id)
            start_playlist_index = checkpoint.get('playlist_index', 0)
            
            self.log("Fetching Spotify playlists")
            playlists = self.spotify.get_playlists()
            job.total_playlists = len(playlists)
            db.session.commit()
            
            for playlist_idx, playlist in enumerate(playlists):
                if playlist_idx < start_playlist_index:
                    continue
                    
                self.log(f"Processing playlist: {playlist['name']}")
                job.current_playlist_name = playlist['name']
                job.current_track_name = None
                job.current_track_image_url = None
                job.progress_percentage = int((playlist_idx / len(playlists)) * 100)
                db.session.commit()
                
                spotify_tracks = self.spotify.get_playlist_tracks(playlist['id'])
                job.total_tracks += len(spotify_tracks)
                
                ytmusic_playlists = self.ytmusic.get_playlists()
                existing_playlist = None
                for yt_pl in ytmusic_playlists:
                    if yt_pl.get('title') == playlist['name']:
                        existing_playlist = yt_pl
                        break
                        
                if not existing_playlist:
                    self.log(f"Creating YouTube Music playlist: {playlist['name']}")
                    new_playlist = self.ytmusic.create_playlist(
                        title=playlist['name'],
                        description=playlist.get('description', '')
                    )
                    playlist_id = new_playlist.get('playlistId')
                else:
                    playlist_id = existing_playlist.get('playlistId')
                    self.log(f"Using existing YouTube Music playlist: {playlist['name']}")
                    
                video_ids_to_add = []
                
                for track_data in spotify_tracks:
                    track = track_data.get('track', {})
                    if not track:
                        continue
                        
                    job.current_track_name = track.get('name', '')
                    job.current_track_artist = ", ".join([a.get('name', '') for a in track.get('artists', [])])
                    album = track.get('album', {})
                    images = album.get('images', [])
                    job.current_track_image_url = images[0].get('url') if images else None
                    
                    query_track = normalize_spotify_track(track)
                    
                    try:
                        best_match, normalized_results = self._search_and_match_ytmusic(query_track, threshold=0.90)
                        
                        if best_match:
                            video_id = best_match.get('videoId')
                            if video_id and video_id not in video_ids_to_add:
                                video_ids_to_add.append(video_id)
                                job.added_tracks += 1
                                self.log(f"Matched: {query_track['name']}")
                        else:
                            # Build candidates list for resolution review
                            candidates_list = []
                            for candidate in normalized_results:
                                score = calculate_match_score(query_track, candidate)
                                candidates_list.append({
                                    'title': candidate.get('name', ''),
                                    'artists': candidate.get('artists', []),
                                    'album_name': candidate.get('album_name', ''),
                                    'duration_ms': candidate.get('duration_ms', 0),
                                    'thumbnail_url': candidate.get('thumbnail_url', ''),
                                    'videoId': candidate.get('videoId', ''),
                                    'videoType': candidate.get('videoType', ''),
                                    'match_score': round(score, 3)
                                })
                            candidates_list.sort(key=lambda x: x['match_score'], reverse=True)
                            
                            failed_track = FailedTrack(
                                sync_job_id=job_id,
                                track_name=query_track['name'],
                                artist_names=", ".join(query_track['artists']),
                                reason="No match found",
                                playlist_name=playlist['name'],
                                query_isrc=query_track.get('isrc'),
                                query_album_name=query_track.get('album_name'),
                                candidates=candidates_list[:5]
                            )
                            db.session.add(failed_track)
                            job.failed_tracks += 1
                            self.log(f"Not found: {query_track['name']}", "WARNING")
                            
                    except Exception as e:
                        failed_track = FailedTrack(
                            sync_job_id=job_id,
                            track_name=query_track['name'],
                            artist_names=", ".join(query_track['artists']),
                            reason=str(e),
                            playlist_name=playlist['name'],
                            query_isrc=query_track.get('isrc'),
                            query_album_name=query_track.get('album_name'),
                            candidates=[]
                        )
                        db.session.add(failed_track)
                        job.failed_tracks += 1
                        self.log(f"Error processing track: {query_track['name']}", "ERROR")
                        
                    if len(video_ids_to_add) >= 20:
                        self.ytmusic.add_playlist_items(playlist_id, video_ids_to_add[:20])
                        video_ids_to_add = video_ids_to_add[20:]
                        db.session.commit()
                        
                if video_ids_to_add:
                    self.ytmusic.add_playlist_items(playlist_id, video_ids_to_add)
                    db.session.commit()
                    
            job.status = 'success'
            job.completed_at = datetime.now(timezone.utc).replace(tzinfo=None)
            job.progress_percentage = 100
            db.session.commit()
            self.log(f"Sync complete: {job.added_tracks} added, {job.failed_tracks} failed")
            
        except Exception as e:
            self.log(f"Sync failed: {str(e)}", "ERROR")
            if job_id:
                job = db.session.get(SyncJob, job_id)
                if job:
                    job.status = 'failed'
                    job.error_message = str(e)
                    job.completed_at = datetime.now(timezone.utc).replace(tzinfo=None)
                    db.session.commit()
        finally:
            self.is_running = False

    def sync_ytmusic_to_spotify(self, job_id: str = None, resume_from: dict = None):
        """Sync YouTube Music playlists to Spotify"""
        self.is_running = True
        self.log("Starting YouTube Music → Spotify sync")
        
        try:
            if job_id:
                job = db.session.get(SyncJob, job_id)
            else:
                job = SyncJob(
                    user_id=self.user_id,
                    job_type='sync',
                    source_service='ytmusic',
                    target_service='spotify',
                    status='running',
                    started_at=datetime.now(timezone.utc).replace(tzinfo=None)
                )
                db.session.add(job)
                db.session.commit()
                job_id = job.id
                
            self.log("Fetching YouTube Music playlists")
            playlists = self.ytmusic.get_playlists()
            job.total_playlists = len(playlists)
            db.session.commit()
            
            for playlist_idx, playlist in enumerate(playlists):
                self.log(f"Processing playlist: {playlist.get('title', 'Unknown')}")
                job.current_playlist_name = playlist.get('title', 'Unknown')
                job.current_track_name = None
                job.current_track_image_url = None
                job.progress_percentage = int((playlist_idx / len(playlists)) * 100)
                db.session.commit()
                
                playlist_data = self.ytmusic.get_playlist(playlist.get('playlistId'))
                tracks = playlist_data.get('tracks', [])
                job.total_tracks += len(tracks)
                
                spotify_playlists = self.spotify.get_playlists()
                existing_playlist = None
                for sp_pl in spotify_playlists:
                    if sp_pl.get('name') == playlist.get('title'):
                        existing_playlist = sp_pl
                        break
                        
                if not existing_playlist:
                    new_playlist = self.spotify.create_playlist(
                        name=playlist.get('title', 'Unknown'),
                        description=playlist.get('description', '')
                    )
                    playlist_id = new_playlist.get('id')
                else:
                    playlist_id = existing_playlist.get('id')
                    
                track_uris_to_add = []
                
                for track_data in tracks:
                    query_track = normalize_ytmusic_track(track_data)
                    
                    job.current_track_name = track_data.get('title', '')
                    job.current_track_artist = ", ".join([a.get('name', '') for a in track_data.get('artists', [])])
                    thumbnails = track_data.get('thumbnails', [])
                    job.current_track_image_url = thumbnails[-1].get('url') if thumbnails else None
                    
                    try:
                        best_match, normalized_results = self._search_and_match_spotify(query_track, threshold=0.90)
                        
                        if best_match:
                            uri = best_match.get('uri')
                            if uri and uri not in track_uris_to_add:
                                track_uris_to_add.append(uri)
                                job.added_tracks += 1
                                self.log(f"Matched: {query_track['name']}")
                        else:
                            # Build candidates list for resolution review
                            candidates_list = []
                            for candidate in normalized_results:
                                score = calculate_match_score(query_track, candidate)
                                candidates_list.append({
                                    'title': candidate.get('name', ''),
                                    'artists': candidate.get('artists', []),
                                    'album_name': candidate.get('album_name', ''),
                                    'duration_ms': candidate.get('duration_ms', 0),
                                    'thumbnail_url': candidate.get('thumbnail_url', ''),
                                    'uri': candidate.get('uri', ''),
                                    'match_score': round(score, 3)
                                })
                            candidates_list.sort(key=lambda x: x['match_score'], reverse=True)
                            
                            failed_track = FailedTrack(
                                sync_job_id=job_id,
                                track_name=query_track['name'],
                                artist_names=", ".join(query_track['artists']),
                                reason="No match found",
                                playlist_name=playlist.get('title', 'Unknown'),
                                query_isrc=None,
                                query_album_name=query_track.get('album_name'),
                                candidates=candidates_list[:5]
                            )
                            db.session.add(failed_track)
                            job.failed_tracks += 1
                            self.log(f"Not found: {query_track['name']}", "WARNING")
                            
                    except Exception as e:
                        failed_track = FailedTrack(
                            sync_job_id=job_id,
                            track_name=query_track['name'],
                            artist_names=", ".join(query_track['artists']),
                            reason=str(e),
                            playlist_name=playlist.get('title', 'Unknown'),
                            query_isrc=None,
                            query_album_name=query_track.get('album_name'),
                            candidates=[]
                        )
                        db.session.add(failed_track)
                        job.failed_tracks += 1
                        self.log(f"Error processing track: {query_track['name']}", "ERROR")
                        
                    if len(track_uris_to_add) >= 20:
                        self.spotify.add_tracks_to_playlist(playlist_id, track_uris_to_add[:20])
                        track_uris_to_add = track_uris_to_add[20:]
                        db.session.commit()
                        
                if track_uris_to_add:
                    self.spotify.add_tracks_to_playlist(playlist_id, track_uris_to_add)
                    db.session.commit()
                    
            job.status = 'success'
            job.completed_at = datetime.now(timezone.utc).replace(tzinfo=None)
            job.progress_percentage = 100
            db.session.commit()
            self.log(f"Sync complete: {job.added_tracks} added, {job.failed_tracks} failed")
            
        except Exception as e:
            self.log(f"Sync failed: {str(e)}", "ERROR")
            if job_id:
                job = db.session.get(SyncJob, job_id)
                if job:
                    job.status = 'failed'
                    job.error_message = str(e)
                    job.completed_at = datetime.now(timezone.utc).replace(tzinfo=None)
                    db.session.commit()
        finally:
            self.is_running = False
