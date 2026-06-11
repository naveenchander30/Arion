from flask_sqlalchemy import SQLAlchemy
from flask_migrate import Migrate
import os

db = SQLAlchemy()
migrate = Migrate()

def init_db(app):
    """Initialize database connection"""
    app.config['SQLALCHEMY_DATABASE_URI'] = os.environ.get(
        'DATABASE_URL',
        'postgresql+psycopg://postgres:postgres@localhost:5432/musync'
    )
    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
    
    db.init_app(app)
    migrate.init_app(app, db)
    
    # Automatically create tables in testing mode for test isolation
    if app.config.get('TESTING') or os.getenv('TESTING') == 'true':
        with app.app_context():
            db.create_all()

