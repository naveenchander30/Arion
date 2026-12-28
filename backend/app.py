import os
import sys

from flask import Flask, jsonify, request
from flask_cors import CORS
from sqlalchemy import text
from werkzeug.exceptions import HTTPException

from backend import config
from backend.api.routes import api_bp
from backend.auth.routes import auth_bp
from backend.database import User, db, init_db
from backend.utils.logging import setup_logging

SECURITY_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    # Only this site's own scripts run. Covers come from the music services; the UI sets inline styles.
    'Content-Security-Policy': (
        "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; "
        "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    ),
}


def create_app():
    """Create and configure the Flask application"""
    app = Flask(__name__, static_folder='../frontend/dist', static_url_path='/')
    app.secret_key = config.SECRET_KEY
    app.config.update(
        MAX_CONTENT_LENGTH=256 * 1024,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE='Lax',
        SESSION_COOKIE_SECURE=config.AUTH_BASE_URL.startswith('https://'),
    )
    setup_logging()
    CORS(app, resources={r"/api/*": {"origins": config.CORS_ORIGINS}, r"/auth/*": {"origins": config.CORS_ORIGINS}})
    init_db(app)
    app.register_blueprint(auth_bp)
    app.register_blueprint(api_bp)

    @app.after_request
    def add_security_headers(response):
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        return response

    @app.errorhandler(HTTPException)
    def http_error(error):
        """API callers get JSON; they cannot show an HTML error page."""
        if request.path.startswith(('/api/', '/auth/')):
            return jsonify({"error": error.description}), error.code
        return error

    @app.errorhandler(Exception)
    def unexpected_error(error):
        app.logger.exception('Unexpected error on %s %s', request.method, request.path)
        return jsonify({"error": "The server ran into an unexpected problem. Its log has the details."}), 500

    @app.route('/', defaults={'path': ''})
    @app.route('/<path:path>')
    def serve_frontend(path):
        if path.startswith(('api/', 'auth/')):
            return jsonify({"error": "Not found"}), 404
        if path and os.path.isfile(os.path.join(app.static_folder, path)):
            return app.send_static_file(path)
        return app.send_static_file('index.html')

    @app.cli.command('prepare')
    def prepare():
        """Create the single user of a self-hosted server. Run after the migrations."""
        ensure_default_user()

    return app


def ensure_default_user():
    if not config.HOSTED_MODE and db.session.get(User, 'default_user') is None:
        db.session.add(User(id='default_user', username='default'))
        db.session.commit()


def database_ready() -> bool:
    try:
        db.session.execute(text('SELECT 1'))
        return True
    except Exception:
        db.session.rollback()
        return False


if __name__ == '__main__':
    # For development. Production runs gunicorn; see scripts/start_prod.sh.
    app = create_app()
    with app.app_context():
        try:
            ensure_default_user()
        except Exception as error:
            sys.exit(f'The database is not ready ({type(error).__name__}). Run: flask --app backend.app db upgrade')
    app.run(host='127.0.0.1' if config.DEBUG else '0.0.0.0', port=config.PORT, debug=config.DEBUG)
