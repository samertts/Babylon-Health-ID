import os, secrets
from flask import Flask
from .db import init_db
from .routes import bp
from .cli import init_app as init_cli

def create_app():
    app = Flask(__name__, instance_relative_config=True)
    os.makedirs(app.instance_path, exist_ok=True)
    secret_key = os.environ.get("BHI_SECRET_KEY")
    secret_path = os.path.join(app.instance_path, "secret.key")
    if not secret_key:
        if os.path.isfile(secret_path):
            with open(secret_path, encoding="utf-8") as f:
                secret_key = f.read().strip()
        else:
            secret_key = secrets.token_urlsafe(48)
            with open(secret_path, "w", encoding="utf-8") as f:
                f.write(secret_key)
    app.config.update(
        SECRET_KEY=secret_key,
        DATABASE=os.path.join(app.instance_path, "babylon_health_id.sqlite3"),
        UPLOAD_FOLDER=os.path.join(app.instance_path, "uploads"),
        MAX_CONTENT_LENGTH=20 * 1024 * 1024,
        MAX_FORM_MEMORY_SIZE=2 * 1024 * 1024,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.environ.get("BHI_HTTPS", "0") == "1",
        PERMANENT_SESSION_LIFETIME=3600,
    )
    os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

    @app.after_request
    def security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        # Allow direct camera access on this origin; camera APIs require HTTPS.
        response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
        response.headers.setdefault("Cache-Control", "no-store")
        return response

    app.register_blueprint(bp)
    init_cli(app)
    with app.app_context():
        init_db()
    return app
