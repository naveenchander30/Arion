from datetime import datetime, timezone


def utcnow() -> datetime:
    """The current time in UTC without a timezone, which is how the database stores it."""
    return datetime.now(timezone.utc).replace(tzinfo=None)
