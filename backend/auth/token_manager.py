import json

import requests
from datetime import datetime, timedelta, timezone
from backend.database import db, Credential
from backend.auth.encryption import encryptor
from backend.config import SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET
from backend.sync.errors import ProviderAuthError, ProviderError

BROWSER_SCOPE = 'browser-session'  # marks a YouTube Music credential that holds request headers


class TokenManager:
    """Handle OAuth token refresh and validation"""
    
    # Class-level in-memory cache for transient access tokens: (user_id, service) -> access_token
    _access_tokens = {}
    
    @staticmethod
    def save_credential(user_id: str, service: str, refresh_token: str, 
                       access_token_expiry: datetime = None, scope: str = None,
                       access_token: str = None, account_name: str = None):
        """Save or update credential in database"""
        if access_token:
            TokenManager._access_tokens[(user_id, service)] = access_token
            
        encrypted_token = encryptor.encrypt(refresh_token)
        
        credential = Credential.query.filter_by(
            user_id=user_id, service=service
        ).first()
        
        if credential:
            credential.refresh_token_encrypted = encrypted_token
            credential.access_token_expiry = access_token_expiry
            credential.scope = scope or credential.scope
            credential.account_name = account_name or credential.account_name
            credential.needs_reconnect = False
            credential.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)
        else:
            credential = Credential(
                user_id=user_id,
                service=service,
                refresh_token_encrypted=encrypted_token,
                access_token_expiry=access_token_expiry,
                scope=scope,
                account_name=account_name
            )
            db.session.add(credential)
        
        db.session.commit()
        return credential
    
    @staticmethod
    def get_credential(user_id: str, service: str) -> Credential:
        """Get credential from database"""
        return Credential.query.filter_by(
            user_id=user_id, service=service
        ).first()
    
    @staticmethod
    def get_refresh_token(user_id: str, service: str) -> str:
        """Get decrypted refresh token"""
        credential = TokenManager.get_credential(user_id, service)
        if not credential:
            return None
        return encryptor.decrypt(credential.refresh_token_encrypted)
    
    @staticmethod
    def is_connected(user_id: str, service: str) -> bool:
        """Whether the user has a sign-in the service has not rejected.

        This is not about the hourly access token: that is renewed whenever it is needed.
        """
        credential = TokenManager.get_credential(user_id, service)
        if not credential or credential.needs_reconnect:
            return False
        return service != 'ytmusic' or credential.scope == BROWSER_SCOPE

    @staticmethod
    def disconnect(user_id: str, service: str) -> bool:
        """Forget the sign-in for a service."""
        TokenManager._access_tokens.pop((user_id, service), None)
        deleted = Credential.query.filter_by(user_id=user_id, service=service).delete()
        db.session.commit()
        return bool(deleted)

    @staticmethod
    def save_ytmusic_headers(user_id: str, headers: dict, account_name: str = None):
        """Store the browser headers that sign in to YouTube Music, encrypted like every other token."""
        return TokenManager.save_credential(user_id, 'ytmusic', refresh_token=json.dumps(headers),
                                            scope=BROWSER_SCOPE, account_name=account_name)

    @staticmethod
    def get_ytmusic_headers(user_id: str) -> dict | None:
        credential = TokenManager.get_credential(user_id, 'ytmusic')
        if not credential or credential.scope != BROWSER_SCOPE:
            return None
        return json.loads(encryptor.decrypt(credential.refresh_token_encrypted))

    @staticmethod
    def is_token_valid(user_id: str, service: str) -> bool:
        """Check if token exists and is not expired"""
        credential = TokenManager.get_credential(user_id, service)
        if not credential:
            return False
        
        if not credential.access_token_expiry:
            return False
        
        # Token valid if expiry is more than 5 minutes in the future
        expiry_buffer = timedelta(minutes=5)
        return credential.access_token_expiry > (datetime.now(timezone.utc).replace(tzinfo=None) + expiry_buffer)
    
    @staticmethod
    def get_spotify_credentials(user_id: str):
        """Retrieve Spotify credentials (custom if set by user, otherwise global fallback)"""
        if not user_id:
            return SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET
        from backend.database.models import User
        user = db.session.get(User, user_id)
        if user and user.spotify_client_id and user.spotify_client_secret_encrypted:
            try:
                decrypted_secret = encryptor.decrypt(user.spotify_client_secret_encrypted)
                return user.spotify_client_id, decrypted_secret
            except Exception:
                pass
        return SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET

    @staticmethod
    def refresh_spotify_token(user_id: str):
        """Refresh Spotify access token"""
        refresh_token = TokenManager.get_refresh_token(user_id, 'spotify')
        if not refresh_token:
            raise ProviderAuthError("Spotify is not connected.", 'spotify')
        
        import base64
        client_id, client_secret = TokenManager.get_spotify_credentials(user_id)
        client_creds = f"{client_id}:{client_secret}"
        encoded_creds = base64.b64encode(client_creds.encode()).decode()
        
        try:
            resp = requests.post(
                "https://accounts.spotify.com/api/token",
                headers={
                    "Authorization": f"Basic {encoded_creds}",
                },
                data={
                    "grant_type": "refresh_token",
                    "refresh_token": refresh_token
                },
                timeout=30
            )
        except requests.RequestException as error:
            raise ProviderError("Could not reach Spotify.") from error
        
        if not resp.ok:
            # 400 invalid_grant: access was revoked or the refresh token expired.
            if resp.status_code in (400, 401):
                raise ProviderAuthError("Spotify no longer accepts the saved sign-in. Connect Spotify again.", 'spotify')
            raise ProviderError(f"Spotify could not renew the sign-in (HTTP {resp.status_code}).")
        
        data = resp.json()
        access_token = data["access_token"]
        expires_in = data.get("expires_in", 3600)
        new_refresh_token = data.get("refresh_token", refresh_token)
        expiry = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(seconds=expires_in)
        
        # Update credential and in-memory cache
        TokenManager.save_credential(
            user_id=user_id,
            service='spotify',
            refresh_token=new_refresh_token,
            access_token_expiry=expiry,
            access_token=access_token
        )
        
        return access_token
    
    @staticmethod
    def get_access_token(user_id: str, service: str) -> str:
        """Get valid access token, refresh if needed"""
        if not TokenManager.is_token_valid(user_id, service) or (user_id, service) not in TokenManager._access_tokens:
            if service != 'spotify':
                raise ValueError(f"{service} does not use access tokens")
            return TokenManager.refresh_spotify_token(user_id)
        
        return TokenManager._access_tokens[(user_id, service)]
