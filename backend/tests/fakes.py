"""In-memory stand-ins for the two music services, with the behaviour that matters to a sync."""
from backend.sync.errors import ProviderNotFound
from backend.sync.types import AddResult, Playlist, Track


def make_id(service: str, number: int) -> str:
    return f'video{number:06d}' if service == 'ytmusic' else f'spotify:track:{number:022d}'


class FakeService:
    def __init__(self, service: str):
        self.service = service
        self.catalog = []
        self.playlists = {}
        self.contents = {}
        self.searches, self.writes = [], []
        self.refuses = set()  # track ids the service will not add
        self.unreadable = set()  # playlist ids it will not show
        self.on_search = None  # called with each query; may raise or change things
        self.session_error = None

    # --- Set-up used by tests ---

    def song(self, name, artist='Mira Sol', length=200, **more) -> Track:
        track = Track(id=make_id(self.service, len(self.catalog) + 1), name=name,
                      artists=(artist,) if isinstance(artist, str) else tuple(artist), duration_ms=length * 1000, **more)
        self.catalog.append(track)
        return track

    def playlist(self, name, *tracks, owned=True) -> str:
        playlist_id = f'{self.service}-playlist-{len(self.playlists) + 1}'
        self.playlists[playlist_id] = Playlist(playlist_id, name, owned=owned)
        self.contents[playlist_id] = [track.id for track in tracks]
        return playlist_id

    def names_in(self, playlist_name) -> list:
        by_id = {track.id: track.name for track in self.catalog}
        matching = [p.id for p in self.playlists.values() if p.name == playlist_name]
        assert len(matching) == 1, f'{len(matching)} playlists are called {playlist_name}'
        return [by_id[i] for i in self.contents[matching[0]]]

    # --- The client interface ---

    def check_session(self):
        if self.session_error:
            raise self.session_error
        return 'Sample Listener'

    def get_playlists(self):
        return list(self.playlists.values())

    def get_tracks(self, playlist_id):
        if playlist_id in self.unreadable:
            raise ProviderNotFound('hidden')
        by_id = {track.id: track for track in self.catalog}
        return [by_id[i] for i in self.contents[playlist_id]]

    def search(self, query, limit=10):
        self.searches.append(query)
        if self.on_search:
            self.on_search(query)
        words = set(query.lower().split())
        hits = [(len(words & set(f'{t.name} {t.artist_line}'.lower().split())), t) for t in self.catalog]
        return [t for score, t in sorted(hits, key=lambda hit: -hit[0]) if score][:limit]

    def create_playlist(self, name, description=''):
        self.writes.append(('create', name))
        return self.playlist(name)

    def add_tracks(self, playlist_id, ids):
        result = AddResult()
        for track_id in ids:
            assert track_id not in self.contents[playlist_id], f'{track_id} was added twice'
            if track_id in self.refuses:
                result.refused[track_id] = 'refused'
            else:
                self.contents[playlist_id].append(track_id)
                result.added.append(track_id)
        self.writes.append(('add', playlist_id, list(ids)))
        return result
