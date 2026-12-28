import requests
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode
from flask import session

from backend import config
from backend.auth.token_manager import TokenManager
from backend.sync.errors import ProviderError
from backend.utils.url import get_auth_base_url


class OAuthFlows:
    """The Spotify authorization-code flow. YouTube Music has none; see sync/ytmusic_client.py."""
    
    @staticmethod
    def spotify_login_url(user_id: str = None):
        """Generate Spotify OAuth URL"""
        state = secrets.token_urlsafe(16)
        session['spotify_state'] = state
        
        client_id, _ = TokenManager.get_spotify_credentials(user_id)
        base_url = get_auth_base_url()
        params = {
            "client_id": client_id,
            "response_type": "code",
            "redirect_uri": f"{base_url}/auth/spotify/callback",
            "scope": config.SPOTIFY_SCOPES,
            "state": state
        }
        
        return f"https://accounts.spotify.com/authorize?{urlencode(params)}"
    
    @staticmethod
    def handle_spotify_callback(authorization_code: str, state: str, user_id: str):
        """Handle Spotify OAuth callback and exchange code for tokens"""
        # Verify state
        if not state or state != session.pop('spotify_state', None):
            raise ValueError("Invalid OAuth state")
        
        # Exchange code for tokens
        import base64
        client_id, client_secret = TokenManager.get_spotify_credentials(user_id)
        client_creds = f"{client_id}:{client_secret}"
        encoded_creds = base64.b64encode(client_creds.encode()).decode()
        
        base_url = get_auth_base_url()
        resp = requests.post(
            "https://accounts.spotify.com/api/token",
            headers={
                "Authorization": f"Basic {encoded_creds}",
            },
            data={
                "grant_type": "authorization_code",
                "code": authorization_code,
                "redirect_uri": f"{base_url}/auth/spotify/callback"
            },
            timeout=30
        )
        
        if not resp.ok:
            raise ProviderError(f"Spotify token exchange failed (HTTP {resp.status_code}).")
        
        data = resp.json()
        refresh_token = data["refresh_token"]
        access_token = data["access_token"]
        expires_in = data.get("expires_in", 3600)
        scope = data.get("scope", config.SPOTIFY_SCOPES)
        expiry = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(seconds=expires_in)
        
        # Save credential
        TokenManager.save_credential(
            user_id=user_id,
            service='spotify',
            refresh_token=refresh_token,
            access_token_expiry=expiry,
            scope=scope,
            access_token=access_token
        )
        
        return True
