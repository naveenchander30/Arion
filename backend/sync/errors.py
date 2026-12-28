"""Errors a music service can cause, in terms the rest of the app understands."""


class ProviderError(Exception):
    """A request to Spotify or YouTube Music failed. The message is safe to show the user."""


class ProviderAuthError(ProviderError):
    """The stored sign-in no longer works. The user has to connect the service again."""

    def __init__(self, message: str, service: str = None):
        super().__init__(message)
        self.service = service


class ProviderNotFound(ProviderError):
    """The playlist or track does not exist, or this account may not read it."""


class ProviderWriteBlocked(ProviderError):
    """The service is refusing all changes for now, so trying the next track is pointless."""
