from flask import Blueprint, request, jsonify, redirect, session, current_app
import secrets
import datetime
import jwt

from backend.config import (
    SECRET_KEY, HOSTED_MODE,
    GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET,
    GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET
)
from backend.utils.url import get_auth_base_url
from backend.auth.oauth_flows import OAuthFlows
from backend.auth.token_manager import TokenManager
from backend.database import db, User

auth_bp = Blueprint('auth', __name__, url_prefix='/auth')


@auth_bp.route('/register', methods=['POST'])
def register():
    """Register a new user (SaaS Hosted mode only)"""
    if not HOSTED_MODE:
        return jsonify({"error": "Registration only available in hosted mode"}), 400
        
    data = request.get_json()
    username = data.get('username')
    password = data.get('password')
    
    if not username or not password:
        return jsonify({"error": "Username and password required"}), 400
        
    # Check if username exists
    if User.query.filter_by(username=username).first():
        return jsonify({"error": "Username already exists"}), 400
        
    # Create user
    user = User(username=username)
    user.set_password(password)
    db.session.add(user)
    db.session.commit()
    
    # Generate JWT
    token = jwt.encode({
        'user_id': user.id,
        'exp': datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7)
    }, SECRET_KEY, algorithm='HS256')
    
    return jsonify({
        "message": "User registered successfully",
        "token": token,
        "user_id": user.id,
        "username": user.username
    }), 201


@auth_bp.route('/login', methods=['POST'])
def login():
    """Log in an existing user (SaaS Hosted mode only)"""
    if not HOSTED_MODE:
        return jsonify({"error": "Login only available in hosted mode"}), 400
        
    data = request.get_json()
    username = data.get('username')
    password = data.get('password')
    
    if not username or not password:
        return jsonify({"error": "Username and password required"}), 400
        
    user = User.query.filter_by(username=username).first()
    if not user or not user.check_password(password):
        return jsonify({"error": "Invalid username or password"}), 401
        
    # Generate JWT
    token = jwt.encode({
        'user_id': user.id,
        'exp': datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7)
    }, SECRET_KEY, algorithm='HS256')
    
    return jsonify({
        "message": "Logged in successfully",
        "token": token,
        "user_id": user.id,
        "username": user.username
    })


@auth_bp.route('/spotify/login', methods=['GET'])
def spotify_login():
    """Initiate Spotify OAuth flow"""
    user_id = request.args.get('user_id')
    if not user_id:
        return jsonify({"error": "user_id required"}), 400
    
    # Get or create user
    user = User.query.get(user_id)
    if not user:
        user = User(id=user_id, username=f"user_{user_id[:8]}")
        db.session.add(user)
        db.session.commit()
    
    session['user_id'] = user_id
    
    login_url = OAuthFlows.spotify_login_url(user_id)
    return redirect(login_url)


@auth_bp.route('/spotify/callback', methods=['GET'])
def spotify_callback():
    """Handle Spotify OAuth callback"""
    code = request.args.get('code')
    state = request.args.get('state')
    user_id = session.get('user_id')
    
    if not code or not state or not user_id:
        return jsonify({"error": "Missing required parameters"}), 400
    
    try:
        OAuthFlows.handle_spotify_callback(code, state, user_id)
        return redirect(f"/dashboard?auth=spotify_success&user_id={user_id}")
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": f"Authentication failed: {str(e)}"}), 500


@auth_bp.route('/ytmusic/login', methods=['GET'])
def ytmusic_login():
    """Initiate YouTube Music OAuth flow"""
    user_id = request.args.get('user_id')
    if not user_id:
        return jsonify({"error": "user_id required"}), 400
    
    # Get or create user
    user = User.query.get(user_id)
    if not user:
        user = User(id=user_id, username=f"user_{user_id[:8]}")
        db.session.add(user)
        db.session.commit()
    
    session['user_id'] = user_id
    
    login_url = OAuthFlows.ytmusic_login_url()
    return redirect(login_url)


@auth_bp.route('/ytmusic/callback', methods=['GET'])
def ytmusic_callback():
    """Handle YouTube Music OAuth callback"""
    authorization_response = request.url
    state = request.args.get('state')
    user_id = session.get('user_id')
    
    if not state or not user_id:
        return jsonify({"error": "Missing required parameters"}), 400
    
    try:
        OAuthFlows.handle_ytmusic_callback(authorization_response, state, user_id)
        return redirect(f"/dashboard?auth=ytmusic_success&user_id={user_id}")
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": f"Authentication failed: {str(e)}"}), 500


@auth_bp.route('/status', methods=['GET'])
def auth_status():
    """Get authentication status for a user"""
    user_id = request.args.get('user_id')
    if not user_id:
        return jsonify({"error": "user_id required"}), 400
    
    spotify_valid = TokenManager.is_token_valid(user_id, 'spotify')
    ytmusic_valid = TokenManager.is_token_valid(user_id, 'ytmusic')
    
    return jsonify({
        "user_id": user_id,
        "spotify": spotify_valid,
        "ytmusic": ytmusic_valid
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
    if not state or state != session.get('oauth_login_state'):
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
    
    import requests
    resp = requests.get(
        "https://www.googleapis.com/oauth2/v3/userinfo",
        headers={"Authorization": f"Bearer {credentials.token}"}
    )
    if not resp.ok:
        return jsonify({"error": "Failed to fetch user info from Google"}), 500
        
    user_info = resp.json()
    google_id = f"google_{user_info.get('sub')}"
    email = user_info.get('email')
    
    # Find or create user
    user = User.query.get(google_id)
    if not user:
        user = User(id=google_id, username=email)
        db.session.add(user)
        db.session.commit()
        
    # Generate JWT
    token = jwt.encode({
        'user_id': user.id,
        'exp': datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7)
    }, SECRET_KEY, algorithm='HS256')
    
    return redirect(f"/?token={token}&user_id={user.id}&username={user.username}")


@auth_bp.route('/login/github', methods=['GET'])
def github_login_saas():
    """Initiate SaaS GitHub Login flow"""
    if not HOSTED_MODE:
        return jsonify({"error": "GitHub login only available in hosted mode"}), 400
        
    state = secrets.token_urlsafe(16)
    session['oauth_login_state'] = state
    
    base_url = get_auth_base_url()
    from urllib.parse import urlencode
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
    
    if not state or state != session.get('oauth_login_state'):
        return jsonify({"error": "Invalid OAuth state"}), 400
        
    base_url = get_auth_base_url()
    import requests
    resp = requests.post(
        "https://github.com/login/oauth/access_token",
        headers={"Accept": "application/json"},
        data={
            "client_id": GITHUB_CLIENT_ID,
            "client_secret": GITHUB_CLIENT_SECRET,
            "code": code,
            "redirect_uri": f"{base_url}/auth/callback/github"
        }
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
            "User-Agent": "MuSync-App"
        }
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
                "User-Agent": "MuSync-App"
            }
        )
        if emails_resp.ok:
            emails = emails_resp.json()
            primary_email = next((e.get('email') for e in emails if e.get('primary')), None)
            if primary_email:
                email = primary_email
                
    username = email or username
    
    # Find or create user
    user = User.query.get(github_id)
    if not user:
        user = User(id=github_id, username=username)
        db.session.add(user)
        db.session.commit()
        
    # Generate JWT
    token = jwt.encode({
        'user_id': user.id,
        'exp': datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7)
    }, SECRET_KEY, algorithm='HS256')
    
    return redirect(f"/?token={token}&user_id={user.id}&username={user.username}")
