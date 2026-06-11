import pytest
from backend.database import db
from backend.database.models import User, Credential
from backend.auth.token_manager import TokenManager
from backend.auth.encryption import encryptor
from datetime import datetime, timedelta, timezone
from unittest.mock import patch


class TestTokenManager:
    """Test token management functionality"""
    
    def test_save_credential(self, app):
        with app.app_context():
            user = User(id='test_user', username='testuser')
            db.session.add(user)
            db.session.commit()
            
            TokenManager.save_credential(
                user_id='test_user',
                service='spotify',
                refresh_token='refresh_token_123',
                access_token_expiry=datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=1)
            )
            
            cred = Credential.query.filter_by(
                user_id='test_user',
                service='spotify'
            ).first()
            
            assert cred is not None
            assert encryptor.decrypt(cred.refresh_token_encrypted) == 'refresh_token_123'
    
    def test_get_credential(self, app):
        with app.app_context():
            user = User(id='test_user', username='testuser')
            db.session.add(user)
            db.session.commit()
            
            TokenManager.save_credential(
                user_id='test_user',
                service='spotify',
                refresh_token='refresh_token_123'
            )
            
            cred = TokenManager.get_credential('test_user', 'spotify')
            assert cred is not None
            assert cred.service == 'spotify'
    
    def test_get_nonexistent_credential(self, app):
        with app.app_context():
            cred = TokenManager.get_credential('test_user', 'spotify')
            assert cred is None
    
    def test_get_refresh_token(self, app):
        with app.app_context():
            user = User(id='test_user', username='testuser')
            db.session.add(user)
            db.session.commit()
            
            TokenManager.save_credential(
                user_id='test_user',
                service='spotify',
                refresh_token='my_secret_token'
            )
            
            token = TokenManager.get_refresh_token('test_user', 'spotify')
            assert token == 'my_secret_token'
    
    def test_update_existing_credential(self, app):
        with app.app_context():
            user = User(id='test_user', username='testuser')
            db.session.add(user)
            db.session.commit()
            
            TokenManager.save_credential(
                user_id='test_user',
                service='spotify',
                refresh_token='token1'
            )
            
            TokenManager.save_credential(
                user_id='test_user',
                service='spotify',
                refresh_token='token2'
            )
            
            token = TokenManager.get_refresh_token('test_user', 'spotify')
            assert token == 'token2'
    
    def test_is_token_valid_with_future_expiry(self, app):
        with app.app_context():
            user = User(id='test_user', username='testuser')
            db.session.add(user)
            db.session.commit()
            
            TokenManager.save_credential(
                user_id='test_user',
                service='spotify',
                refresh_token='token',
                access_token_expiry=datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=1)
            )
            
            assert TokenManager.is_token_valid('test_user', 'spotify') == True
    
    def test_is_token_valid_with_past_expiry(self, app):
        with app.app_context():
            user = User(id='test_user', username='testuser')
            db.session.add(user)
            db.session.commit()
            
            TokenManager.save_credential(
                user_id='test_user',
                service='spotify',
                refresh_token='token',
                access_token_expiry=datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=1)
            )
            
            assert TokenManager.is_token_valid('test_user', 'spotify') == False
    
    def test_is_token_valid_no_credential(self, app):
        with app.app_context():
            assert TokenManager.is_token_valid('test_user', 'spotify') == False

    @patch('backend.auth.token_manager.requests.post')
    def test_refresh_spotify_token_success(self, mock_post, app):
        with app.app_context():
            user = User(id='spotify_refresh_user', username='spuser')
            db.session.add(user)
            db.session.commit()
            
            TokenManager.save_credential(
                user_id='spotify_refresh_user',
                service='spotify',
                refresh_token='refresh_tok_111'
            )
            
            mock_resp = mock_post.return_value
            mock_resp.ok = True
            mock_resp.json.return_value = {
                "access_token": "new_access_token_111",
                "expires_in": 3600,
                "refresh_token": "new_refresh_tok_111"
            }
            
            access_token = TokenManager.refresh_spotify_token('spotify_refresh_user')
            assert access_token == "new_access_token_111"
            
            assert TokenManager.get_refresh_token('spotify_refresh_user', 'spotify') == "new_refresh_tok_111"
            assert TokenManager.get_access_token('spotify_refresh_user', 'spotify') == "new_access_token_111"

    @patch('backend.auth.token_manager.Credentials')
    @patch('backend.auth.token_manager.Request')
    def test_refresh_youtube_token_success(self, mock_request, mock_credentials_class, app):
        with app.app_context():
            user = User(id='yt_refresh_user', username='ytuser')
            db.session.add(user)
            db.session.commit()
            
            TokenManager.save_credential(
                user_id='yt_refresh_user',
                service='ytmusic',
                refresh_token='yt_refresh_tok_222'
            )
            
            mock_creds = mock_credentials_class.return_value
            mock_creds.token = "new_yt_access_token_222"
            mock_creds.expiry = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=1)
            
            access_token = TokenManager.refresh_youtube_token('yt_refresh_user')
            assert access_token == "new_yt_access_token_222"
            
            assert TokenManager.get_refresh_token('yt_refresh_user', 'ytmusic') == "yt_refresh_tok_222"
            assert TokenManager.get_access_token('yt_refresh_user', 'ytmusic') == "new_yt_access_token_222"

    def test_get_spotify_credentials_default(self, app):
        with app.app_context():
            from backend.config import SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET
            client_id, client_secret = TokenManager.get_spotify_credentials('nonexistent_or_default')
            assert client_id == SPOTIFY_CLIENT_ID
            assert client_secret == SPOTIFY_CLIENT_SECRET

    def test_get_spotify_credentials_custom(self, app):
        with app.app_context():
            user = User(
                id='custom_creds_user',
                username='custom_user',
                spotify_client_id='my_custom_client_id',
                spotify_client_secret_encrypted=encryptor.encrypt('my_custom_client_secret')
            )
            db.session.add(user)
            db.session.commit()
            
            client_id, client_secret = TokenManager.get_spotify_credentials('custom_creds_user')
            assert client_id == 'my_custom_client_id'
            assert client_secret == 'my_custom_client_secret'
