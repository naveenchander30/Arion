import pytest

from backend.benchmark.__main__ import measure
from backend.benchmark.cases import CASES
from backend.sync.cover_art import settle_close_call
from backend.sync.matcher import ACCEPT_SCORE, Match, compare, normalize, parse_title, rank, review_reason
from backend.sync.types import Track


def song(name, artist='Mira Sol', length=200, track_id='1', **more):
    return Track(id=track_id, name=name, artists=(artist,), duration_ms=length * 1000, **more)


def test_the_labelled_cases():
    outcome = measure()
    assert outcome['added_wrong'] == []
    assert outcome['asked_needlessly'] == []
    assert len({case[0] for case in CASES}) == len(CASES)


@pytest.mark.parametrize('title, core, versions', [
    ('Cinder Road - 2011 Remaster', 'cinder road', set()),
    ('Gravel - Live at Red Hall', 'gravel', {'live'}),
    ('Gravel (Live) [Acoustic]', 'gravel', {'live', 'acoustic'}),
    ('Live Forever', 'live forever', set()),
    ('Undertow (Original Mix)', 'undertow', set()),
    ('Overtime (feat. Juno Reyes)', 'overtime', set()),
    ('Seasons (Waiting on You)', 'seasons waiting on you', set()),
    ('Half-Light', 'half light', set()),
    ('(Remastered)', 'remastered', set()),
])
def test_parse_title(title, core, versions):
    parsed = parse_title(title)
    assert (parsed.core, set(parsed.versions)) == (core, versions)


def test_normalize_keeps_other_alphabets():
    assert normalize('Café  “Noir” & Co.') == 'cafe noir and co'
    assert normalize('夜の灯台') != ''
    assert normalize('') == normalize(None) == ''


def test_reasons_name_the_problem():
    assert compare(song('Gravel'), song('Gravel (Live)')).reasons[0] == 'Different version: live'
    assert compare(song('Gravel (Live)'), song('Gravel')).reasons[0] == 'Not the live version'
    assert compare(song('Gravel'), song('Gravel', length=240)).reasons == ('40 s longer',)
    assert compare(song('Gravel'), song('Gravel')).reasons == ()
    assert review_reason([]) == 'Nothing was found'


def test_scores_stay_between_zero_and_one():
    for query in ('Gravel', '', '???'):
        for candidate in ('Gravel', '', 'Something Else (Live) - Remix'):
            assert 0 <= compare(song(query, ''), song(candidate, length=0)).score <= 1


def test_rank_drops_repeated_results():
    assert len(rank(song('Gravel'), [song('Gravel'), song('Gravel')])) == 1


class TestCoverArt:
    near = Match(song('Gravel'), 0.82)

    def test_the_same_cover_settles_a_near_miss(self):
        assert settle_close_call(song('Gravel'), self.near, lambda a, b: 0.95).score == ACCEPT_SCORE

    def test_another_cover_counts_against_it(self):
        settled = settle_close_call(song('Gravel'), self.near, lambda a, b: 0.3)
        assert settled.score < self.near.score and settled.reasons == ('Different cover art',)

    def test_an_unavailable_cover_changes_nothing(self):
        assert settle_close_call(song('Gravel'), self.near, lambda a, b: None) == self.near

    def test_never_rescues_a_wrong_version(self):
        wrong = Match(song('Gravel (Live)'), 0.82, ('Different version: live',))
        assert settle_close_call(song('Gravel'), wrong, lambda a, b: pytest.fail('should not look')) == wrong

    def test_compares_real_images(self, monkeypatch):
        from io import BytesIO
        from PIL import Image
        from backend.sync import cover_art

        def picture(left, right):
            image = Image.new('RGB', (64, 64), left)
            image.paste(right, (32, 0, 64, 64))
            buffer = BytesIO()
            image.save(buffer, 'PNG')
            return buffer.getvalue()
        images = {'https://a': picture('black', 'white'), 'https://b': picture('#111', '#eee'), 'https://c': picture('white', 'black')}

        class Response:
            status_code = 200
        def get(url, timeout):
            response = Response()
            response.content = images.get(url, b'not an image')
            return response
        monkeypatch.setattr(cover_art.requests, 'get', get)
        assert cover_art.cover_similarity('https://a', 'https://b') == 1.0
        assert cover_art.cover_similarity('https://a', 'https://c') == 0.0
        assert cover_art.cover_similarity('https://a', 'https://broken') is None
        assert cover_art.cover_similarity('http://a', 'file:///etc/passwd') is None
