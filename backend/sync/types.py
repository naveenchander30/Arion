"""The shapes both provider clients return, so sync code never sees a raw API response."""
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Playlist:
    id: str
    name: str
    description: str = ''
    owned: bool = True  # only playlists the user owns can be written to


@dataclass(frozen=True)
class Track:
    id: str  # Spotify URI or YouTube video id
    name: str
    artists: tuple = ()
    album: str | None = None
    duration_ms: int = 0  # 0 means unknown
    image_url: str | None = None
    isrc: str | None = None
    video_type: str | None = None  # YouTube Music only

    @property
    def artist_line(self) -> str:
        return ', '.join(self.artists)


@dataclass
class AddResult:
    """What a write actually did: ids that were added, and why the others were not."""
    added: list = field(default_factory=list)
    refused: dict = field(default_factory=dict)  # id -> reason
