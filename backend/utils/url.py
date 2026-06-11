from flask import request
from backend import config

def get_auth_base_url():
    """Get the base URL for authentication callbacks dynamically.
    If running within a Flask request context, we infer it from the request headers
    (respecting reverse proxies if configured, or request.host_url).
    Otherwise, we fall back to the AUTH_BASE_URL from backend config.
    """
    try:
        # Check if we are within a Flask request context
        if request:
            # Check for standard reverse proxy headers
            forwarded_proto = request.headers.get("X-Forwarded-Proto")
            forwarded_host = request.headers.get("X-Forwarded-Host")
            
            if forwarded_proto and forwarded_host:
                return f"{forwarded_proto}://{forwarded_host}".rstrip("/")
                
            # Fallback to standard request host_url
            url = request.host_url
            if url:
                return url.rstrip("/")
    except RuntimeError:
        # Outside Flask request context (e.g. background tasks or startup)
        pass
        
    return config.AUTH_BASE_URL.rstrip("/")
