from pathlib import Path
import os

# Load environment variables
from dotenv import load_dotenv

load_dotenv()

# Base paths
BASE_DIR = Path(__file__).resolve().parent.parent
LOG_DIR = BASE_DIR / "logs"

# Application
DEBUG = os.getenv("FLASK_ENV", "production") != "production"
PORT = int(os.getenv("PORT", 5001))
HOSTED_MODE = os.getenv("HOSTED_MODE", "false").lower() == "true"

# Database
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql+psycopg://postgres:postgres@localhost:5432/musync")

# Authentication
# The address the browser uses for this server. Spotify accepts http only for 127.0.0.1, not localhost.
AUTH_BASE_URL = os.getenv("AUTH_BASE_URL", "").rstrip("/")
# Where the web app is served, if not by this server (for example https://musync.example.com).
FRONTEND_URL = os.getenv("FRONTEND_URL", "").rstrip("/")
# Web origins allowed to call the API from a browser.
CORS_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv("CORS_ORIGINS", "" if HOSTED_MODE else "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if origin.strip()
]
if FRONTEND_URL:
    CORS_ORIGINS.append(FRONTEND_URL)
SPOTIFY_CLIENT_ID = os.getenv("SPOTIFY_CLIENT_ID", "")
SPOTIFY_CLIENT_SECRET = os.getenv("SPOTIFY_CLIENT_SECRET", "")
GOOGLE_OAUTH_CLIENT_ID = os.getenv("GOOGLE_OAUTH_CLIENT_ID", "")
GOOGLE_OAUTH_CLIENT_SECRET = os.getenv("GOOGLE_OAUTH_CLIENT_SECRET", "")
GITHUB_CLIENT_ID = os.getenv("GITHUB_CLIENT_ID", "")
GITHUB_CLIENT_SECRET = os.getenv("GITHUB_CLIENT_SECRET", "")

# Encryption
MASTER_PASSWORD = os.getenv("MASTER_PASSWORD", "change_me_in_production")
SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-key-change-in-production")

# OAuth Scopes
SPOTIFY_SCOPES = (
    "playlist-read-private playlist-read-collaborative "
    "playlist-modify-public playlist-modify-private "
    "user-library-read user-library-modify "
    "user-read-private user-read-email"
)

# Connecting YouTube Music means handing this server a Google session. That is fine for a server you
# run yourself and a bad idea for one somebody else runs, so hosted mode has to opt in.
ALLOW_YTMUSIC_BROWSER_LOGIN = (
    os.getenv("ALLOW_YTMUSIC_BROWSER_LOGIN") or ("false" if HOSTED_MODE else "true")  # empty means not set
).lower() == "true"

# Logging
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")

# Validation
DEFAULT_SECRETS = {"MASTER_PASSWORD": "change_me_in_production", "SECRET_KEY": "dev-secret-key-change-in-production"}
_unsafe = [name for name, default in DEFAULT_SECRETS.items() if globals()[name] in (default, "")]
if _unsafe and HOSTED_MODE:
    raise RuntimeError(f"Hosted mode needs its own {' and '.join(_unsafe)}. Set a long random value for each.")
if _unsafe:
    print(f"Warning: {' and '.join(_unsafe)} not set; using a public default. Fine for trying MuSync on your own computer only.")

# Celery & Redis
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL", REDIS_URL)
