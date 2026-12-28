from flask import has_request_context, request

from backend import config


def get_auth_base_url() -> str:
    """The public address of this server, used to build OAuth redirect addresses.

    AUTH_BASE_URL decides when it is set. Otherwise the address the browser used is taken.
    """
    if config.AUTH_BASE_URL:
        return config.AUTH_BASE_URL
    if has_request_context():
        return request.host_url.rstrip("/")
    return f"http://127.0.0.1:{config.PORT}"


def frontend_url(path: str) -> str:
    """An address in the web app, which may be served from another site than the API."""
    return f"{config.FRONTEND_URL}/{path.lstrip('/')}"
