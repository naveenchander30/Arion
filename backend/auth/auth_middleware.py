from functools import wraps
import jwt
from flask import request, jsonify, g
from backend.config import SECRET_KEY, HOSTED_MODE
from backend.database.models import User

def token_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if not HOSTED_MODE:
            g.user_id = 'default_user'
            return f(*args, **kwargs)
            
        token = None
        # Check Authorization header
        if 'Authorization' in request.headers:
            auth_header = request.headers['Authorization']
            if auth_header.startswith('Bearer '):
                token = auth_header.split(" ")[1]
                
        if not token:
            return jsonify({"error": "Authentication token missing"}), 401
            
        try:
            # Decode JWT token
            data = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
            user_id = data.get('user_id')
            
            # Verify user exists in database
            user = User.query.get(user_id)
            if not user:
                return jsonify({"error": "User does not exist"}), 401
                
            g.user_id = user.id
            g.user = user
        except jwt.ExpiredSignatureError:
            return jsonify({"error": "Authentication token has expired"}), 401
        except jwt.InvalidTokenError:
            return jsonify({"error": "Invalid authentication token"}), 401
            
        return f(*args, **kwargs)
        
    return decorated

def get_current_user_id():
    """Get current authenticated user ID"""
    if not HOSTED_MODE:
        # Fallback to request parameter, JSON, or default_user
        if request.view_args:
            if 'requested_user_id' in request.view_args:
                return request.view_args['requested_user_id']
            if 'user_id' in request.view_args:
                return request.view_args['user_id']
        val = request.args.get('user_id')
        if not val and request.is_json and request.get_json():
            val = request.get_json().get('user_id')
        return val or 'default_user'
    return getattr(g, 'user_id', None)
