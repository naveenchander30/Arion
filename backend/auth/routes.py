import datetime
import logging
import secrets
from urllib.parse import urlencode

import jwt
import requests
from flask import Blueprint, jsonify, redirect, request, session
from itsdangerous import BadSignature, URLSafeTimedSerializer

from backend.config import (
    SECRET_KEY, HOSTED_MODE,
    GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET,
    GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET
)
from backend.utils.url import frontend_url, get_auth_base_url
from backend.auth.oauth_flows import OAuthFlows
from backend.auth.throttle import login_throttle
from backend.auth.token_manager import TokenManager
from backend.sync.errors import ProviderError
from backend.database import db, User

logger = logging.getLogger(__name__)

MIN_PASSWORD_LENGTH = 8

auth_bp = Blueprint('auth', __name__, url_prefix='/auth')


@auth_bp.route('/register', methods=['POST'])
def register():
    """Register a new user (SaaS Hosted mode only)"""
    if not HOSTED_MODE:
        return jsonify({"error": "Registration only available in hosted mode"}), 400
        
    data = request.get_json(silent=True) or {}
    username = str(data.get('username') or '').strip()
    password = str(data.get('password') or '')
    
    if not username or not password:
        return jsonify({"error": "Username and password required"}), 400
    if len(password) < MIN_PASSWORD_LENGTH:
        return jsonify({"error": f"Use a password of at least {MIN_PASSWORD_LENGTH} characters"}), 400
    if len(username) > 255:
        return jsonify({"error": "That username is too long"}), 400
        
    # Check if username exists
    if User.query.filter_by(username=username).first():
        return jsonify({"error": "Username already exists"}), 400
        
    # Create user
    user = User(username=username)
    user.set_password(password)
    db.session.add(user)
    db.session.commit()
    
    return jsonify({
        "message": "User registered successfully",
        "token": _session_token(user),
        "user_id": user.id,
        "username": user.username
    }), 201


@auth_bp.route('/login', methods=['POST'])
def login():
    """Log in an existing user (SaaS Hosted mode only)"""
    if not HOSTED_MODE:
        return jsonify({"error": "Login only available in hosted mode"}), 400
        
    data = request.get_json(silent=True) or {}
    username = str(data.get('username') or '').strip()
    password = str(data.get('password') or '')
    
    if not username or not password:
        return jsonify({"error": "Username and password required"}), 400
        
    if login_throttle.is_blocked(username):
        return jsonify({"error": "Too many wrong passwords. Try again in 15 minutes."}), 429
    user = User.query.filter_by(username=username).first()
    if not user or not user.check_password(password):
        login_throttle.record_failure(username)
        return jsonify({"error": "Invalid username or password"}), 401
    login_throttle.reset(username)
        
    return jsonify({
        "message": "Logged in successfully",
        "token": _session_token(user),
        "user_id": user.id,
        "username": user.username
    })


@auth_bp.route('/spotify/login', methods=['GET'])
def spotify_login():
    """Send the browser to Spotify to approve access"""
    # The callback must land on the same host the session cookie was set for, and Spotify accepts
    # 127.0.0.1 but not localhost, so move to the configured address before starting.
    base_url = get_auth_base_url()
    if request.host_url.rstrip('/') != base_url and 'moved' not in request.args:
        return redirect(f"{base_url}/auth/spotify/login?{urlencode({**request.args, 'moved': 1})}")

    if HOSTED_MODE:
        # A page load cannot carry the Authorization header, so the app first asks the API for a
        # short-lived ticket. Trusting a user_id from the address would let anyone link accounts.
        user_id = read_connect_ticket(request.args.get('ticket', ''))
        if not user_id:
            return jsonify({"error": "This link has expired. Go back and press Connect again."}), 400
    else:
        user_id = 'default_user'

    if not all(TokenManager.get_spotify_credentials(user_id)):
        return redirect(frontend_url('/?auth=spotify_setup'))
    session['user_id'] = user_id
    return redirect(OAuthFlows.spotify_login_url(user_id))


@auth_bp.route('/spotify/callback', methods=['GET'])
def spotify_callback():
    """Handle Spotify OAuth callback"""
    user_id = session.get('user_id')
    if request.args.get('error') or not user_id:
        return redirect(frontend_url('/?auth=spotify_failed'))
    try:
        OAuthFlows.handle_spotify_callback(request.args.get('code'), request.args.get('state'), user_id)
    except (ValueError, KeyError, ProviderError, requests.RequestException) as error:
        logger.warning('Connecting Spotify failed: %s', error)
        return redirect(frontend_url('/?auth=spotify_failed'))
    return redirect(frontend_url('/?auth=spotify_success'))


def make_connect_ticket(user_id: str) -> str:
    return _tickets().dumps(user_id)


def read_connect_ticket(ticket: str) -> str | None:
    try:
        return _tickets().loads(ticket, max_age=60)
    except BadSignature:  # also raised for an expired ticket
        return None


def _tickets() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(SECRET_KEY, salt='connect-spotify')


def _find_or_create(user_id: str, username: str) -> User:
    user = db.session.get(User, user_id)
    if not user:
        # Someone may have registered this name with a password; that is a different account.
        if not username or User.query.filter_by(username=username).first():
            username = f'{username or "user"} ({user_id})'
        user = User(id=user_id, username=username)
        db.session.add(user)
        db.session.commit()
    return user


def _session_token(user: User) -> str:
    return jwt.encode({
        'user_id': user.id,
        'exp': datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7)
    }, SECRET_KEY, algorithm='HS256')


def _signed_in(user: User):
    """Hand the session to the web app in the URL fragment, which browsers never send to a server."""
    return redirect(frontend_url('/#' + urlencode(
        {'token': _session_token(user), 'user_id': user.id, 'username': user.username})))


@auth_bp.route('/login/providers', methods=['GET'])
def login_providers():
    """Which identity providers this server has keys for, so the sign-in page offers only those."""
    return jsonify({
        "google": bool(HOSTED_MODE and GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET),
        "github": bool(HOSTED_MODE and GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET),
    })


@auth_bp.route('/login/google', methods=['GET'])
def google_login_saas():
    """Initiate SaaS Google Login flow"""
    if not HOSTED_MODE:
        return jsonify({"error": "Google login only available in hosted mode"}), 400
        
    state = secrets.token_urlsafe(16)
    session['oauth_login_state'] = state
    
    # Generate Google OAuth login URL
    base_url = get_auth_base_url()
    client_config = {
        "web": {
            "client_id": GOOGLE_OAUTH_CLIENT_ID,
            "client_secret": GOOGLE_OAUTH_CLIENT_SECRET,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [f"{base_url}/auth/callback/google"]
        }
    }
    
    from google_auth_oauthlib.flow import Flow
    flow = Flow.from_client_config(
        client_config,
        scopes=["openid", "https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/userinfo.profile"],
        redirect_uri=f"{base_url}/auth/callback/google"
    )
    
    authorization_url, state = flow.authorization_url(
        prompt='consent',
        state=state
    )
    session['oauth_login_state'] = state
    return redirect(authorization_url)


@auth_bp.route('/callback/google', methods=['GET'])
def google_callback_saas():
    """Handle SaaS Google Login callback"""
    state = request.args.get('state')
    if not state or state != session.pop('oauth_login_state', None):
        return jsonify({"error": "Invalid OAuth state"}), 400
        
    base_url = get_auth_base_url()
    client_config = {
        "web": {
            "client_id": GOOGLE_OAUTH_CLIENT_ID,
            "client_secret": GOOGLE_OAUTH_CLIENT_SECRET,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [f"{base_url}/auth/callback/google"]
        }
    }
    
    from google_auth_oauthlib.flow import Flow
    flow = Flow.from_client_config(
        client_config,
        scopes=["openid", "https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/userinfo.profile"],
        state=state,
        redirect_uri=f"{base_url}/auth/callback/google"
    )
    
    flow.fetch_token(authorization_response=request.url)
    credentials = flow.credentials
    
    resp = requests.get(
        "https://www.googleapis.com/oauth2/v3/userinfo",
        headers={"Authorization": f"Bearer {credentials.token}"},
        timeout=30
    )
    if not resp.ok:
        return jsonify({"error": "Failed to fetch user info from Google"}), 500
        
    user_info = resp.json()
    google_id = f"google_{user_info.get('sub')}"
    email = user_info.get('email')
    
    # Find or create user
    user = _find_or_create(google_id, email)
        
    return _signed_in(user)


@auth_bp.route('/login/github', methods=['GET'])
def github_login_saas():
    """Initiate SaaS GitHub Login flow"""
    if not HOSTED_MODE:
        return jsonify({"error": "GitHub login only available in hosted mode"}), 400
        
    state = secrets.token_urlsafe(16)
    session['oauth_login_state'] = state
    
    base_url = get_auth_base_url()
    params = {
        "client_id": GITHUB_CLIENT_ID,
        "redirect_uri": f"{base_url}/auth/callback/github",
        "scope": "user:email",
        "state": state
    }
    return redirect(f"https://github.com/login/oauth/authorize?{urlencode(params)}")


@auth_bp.route('/callback/github', methods=['GET'])
def github_callback_saas():
    """Handle SaaS GitHub Login callback"""
    code = request.args.get('code')
    state = request.args.get('state')
    
    if not state or state != session.pop('oauth_login_state', None):
        return jsonify({"error": "Invalid OAuth state"}), 400
        
    base_url = get_auth_base_url()
    resp = requests.post(
        "https://github.com/login/oauth/access_token",
        headers={"Accept": "application/json"},
        data={
            "client_id": GITHUB_CLIENT_ID,
            "client_secret": GITHUB_CLIENT_SECRET,
            "code": code,
            "redirect_uri": f"{base_url}/auth/callback/github"
        },
        timeout=30
    )
    if not resp.ok:
        return jsonify({"error": "GitHub token exchange failed"}), 500
        
    token_data = resp.json()
    access_token = token_data.get("access_token")
    if not access_token:
        return jsonify({"error": "GitHub access token missing"}), 500
        
    user_resp = requests.get(
        "https://api.github.com/user",
        headers={
            "Authorization": f"token {access_token}",
            "User-Agent": "Arion-App"
        },
        timeout=30
    )
    if not user_resp.ok:
        return jsonify({"error": "Failed to fetch GitHub profile"}), 500
        
    user_data = user_resp.json()
    github_id = f"github_{user_data.get('id')}"
    username = user_data.get('login')
    
    email = user_data.get('email')
    if not email:
        emails_resp = requests.get(
            "https://api.github.com/user/emails",
            headers={
                "Authorization": f"token {access_token}",
                "User-Agent": "Arion-App"
            },
            timeout=30
        )
        if emails_resp.ok:
            emails = emails_resp.json()
            primary_email = next((e.get('email') for e in emails if e.get('primary')), None)
            if primary_email:
                email = primary_email
                
    username = email or username
    
    # Find or create user
    user = _find_or_create(github_id, username)
        
    return _signed_in(user)
