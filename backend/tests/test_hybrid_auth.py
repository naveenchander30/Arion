import pytest
import jwt
import datetime
from unittest.mock import patch
from backend.database import db
from backend.database.models import User
from backend.config import SECRET_KEY


class TestHybridAuth:
    """Test user registration, login, and token middleware in SaaS vs Self-Hosted modes"""

    def test_register_fails_in_self_hosted_mode(self, client):
        # HOSTED_MODE defaults to false in test environment config
        with patch('backend.auth.routes.HOSTED_MODE', False):
            response = client.post('/auth/register', json={
                'username': 'newuser',
                'password': 'password123'
            })
            assert response.status_code == 400
            assert 'Registration only available' in response.get_json()['error']

    def test_register_and_login_success_in_hosted_mode(self, client, app):
        with patch('backend.auth.routes.HOSTED_MODE', True):
            # 1. Register user
            response = client.post('/auth/register', json={
                'username': 'saas_user',
                'password': 'securepassword'
            })
            assert response.status_code == 201
            data = response.get_json()
            assert 'token' in data
            assert data['username'] == 'saas_user'
            user_id = data['user_id']

            # Verify saved in DB
            with app.app_context():
                user = db.session.get(User, user_id)
                assert user is not None
                assert user.check_password('securepassword')

            # 2. Try duplicate registration
            dup_response = client.post('/auth/register', json={
                'username': 'saas_user',
                'password': 'securepassword'
            })
            assert dup_response.status_code == 400
            assert 'already exists' in dup_response.get_json()['error']

            # 3. Login user
            login_response = client.post('/auth/login', json={
                'username': 'saas_user',
                'password': 'securepassword'
            })
            assert login_response.status_code == 200
            login_data = login_response.get_json()
            assert 'token' in login_data
            assert login_data['user_id'] == user_id

            # 4. Login with wrong password
            wrong_login = client.post('/auth/login', json={
                'username': 'saas_user',
                'password': 'wrongpassword'
            })
            assert wrong_login.status_code == 401

    def test_token_required_middleware(self, client, app):
        with patch('backend.auth.auth_middleware.HOSTED_MODE', True), \
             patch('backend.api.routes.HOSTED_MODE', True):
            
            # Protected endpoint requires token
            response = client.get('/api/auth/status')
            assert response.status_code == 401
            assert 'token missing' in response.get_json()['error'].lower()

            # Create test user
            with app.app_context():
                user = User(username='test_jwt_user')
                user.set_password('password')
                db.session.add(user)
                db.session.commit()
                user_id = user.id

            # Valid Token
            valid_token = jwt.encode({
                'user_id': user_id,
                'exp': datetime.datetime.utcnow() + datetime.timedelta(hours=1)
            }, SECRET_KEY, algorithm='HS256')

            headers = {'Authorization': f'Bearer {valid_token}'}
            success_response = client.get('/api/auth/status', headers=headers)
            assert success_response.status_code == 200
            assert success_response.get_json()['user_id'] == user_id

            # Expired Token
            expired_token = jwt.encode({
                'user_id': user_id,
                'exp': datetime.datetime.utcnow() - datetime.timedelta(hours=1)
            }, SECRET_KEY, algorithm='HS256')

            expired_headers = {'Authorization': f'Bearer {expired_token}'}
            expired_response = client.get('/api/auth/status', headers=expired_headers)
            assert expired_response.status_code == 401
            assert 'expired' in expired_response.get_json()['error'].lower()

            # Invalid Token
            invalid_headers = {'Authorization': 'Bearer garbage_token'}
            invalid_response = client.get('/api/auth/status', headers=invalid_headers)
            assert invalid_response.status_code == 401
            assert 'invalid' in invalid_response.get_json()['error'].lower()
