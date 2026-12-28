"""Decide whether a search result is the same recording as the track we are looking for.

Adding a wrong version is worse than asking, so the rules come in two layers:

1. Gates. A different version (live, remix, karaoke...), a different artist or a clearly
   different length can never be added automatically, however similar the titles are.
2. A score from 0 to 1 for whatever passes: title 50%, artist 35%, length 15%.

Every comparison also says why it lost points, so the review screen can explain itself.
"""
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache

from rapidfuzz import fuzz

from backend.sync.types import Track

# Raise this whenever a change here could alter a decision: remembered automatic matches from
# an older matcher are then looked up again. Matches the user made by hand are always kept.
MATCHER_VERSION = 2

ACCEPT_SCORE = 0.86
REVIEW_CAP = 0.84  # the most a candidate can score after failing the artist or length gate
VERSION_CAP = 0.60  # the most a different version can score

TITLE_WEIGHT, ARTIST_WEIGHT, LENGTH_WEIGHT = 0.50, 0.35, 0.15
MIN_TITLE, MIN_ARTIST = 0.85, 0.85
MAX_LENGTH_DIFFERENCE_MS = 10_000
UNKNOWN_LENGTH_SCORE = 0.6

# Words that name another recording. They count only inside brackets, after a dash, or in an
# unmistakable phrase, so "Live Forever" and "Cover Me Up" stay ordinary titles.
VERSION_WORDS = {
    'live': r'live|unplugged|concert',
    'remix': r'remix|rmx|mix|bootleg|mashup|vip|rework|flip|dub',
    'acoustic': r'acoustic|stripped|unplugged|piano version',
    'instrumental': r'instrumental|backing track|off vocal',
    'karaoke': r'karaoke',
    'cover': r'cover|tribute|made famous by|originally performed by|in the style of',
    'sped up': r'sped[ -]?up|nightcore|speed up',
    'slowed': r'slowed|reverb',
    'demo': r'demo|rehearsal|outtake|early version|alternate take|alternate version|session',
    're-recording': r"re-?recorded|re-?recording|taylor's version|new version",
    'extended': r'extended|club mix|12"',
    'a cappella': r'a ?cappella|acapella',
}
# Says "the usual recording" even though it contains a version word.
SAME_RECORDING = re.compile(r'\b(original|album|main|single|stereo|mono) (mix|version)\b|\boriginal\b')
KARAOKE_ARTIST = re.compile(r'\b(karaoke|tribute|cover band|made famous|in the style of)\b')
LIVE_ALBUM = re.compile(r'\b(live (at|in|from|on)|unplugged|in concert)\b|[(\[]live[)\]]|: live$')
FEATURING = re.compile(r'\b(?:feat|ft|featuring|with)\b\.?\s+(.+)', re.IGNORECASE)
BRACKETS = re.compile(r'[(\[{]([^()\[\]{}]*)[)\]}]')
ARTIST_SEPARATORS = re.compile(r'\s*(?:,|&|\+|/|;|\bx\b|\band\b|\bvs\.?|\bfeat\.?|\bft\.?|\bfeaturing\b)\s*', re.IGNORECASE)


@dataclass(frozen=True)
class Title:
    core: str  # what is left to compare once versions, guests and noise are gone
    versions: frozenset
    remixer: str  # "someone" from "(Someone Remix)"
    guests: tuple


@dataclass(frozen=True)
class Match:
    track: Track
    score: float
    reasons: tuple = ()  # why it is not a certain match, most important first

    @property
    def accepted(self) -> bool:
        return self.score >= ACCEPT_SCORE


@lru_cache(maxsize=20_000)
def normalize(text: str) -> str:
    """Lower-case letters and digits only, without accents. Other alphabets are kept."""
    text = unicodedata.normalize('NFKD', text or '').casefold()
    text = ''.join(c for c in text if not unicodedata.combining(c))
    text = text.replace('&', ' and ').replace("'", '').replace('’', '')
    return ' '.join(re.sub(r'[^\w]+|_', ' ', text).split())


def _versions_in(text: str) -> set:
    text = text.lower().replace('’', "'")
    if SAME_RECORDING.search(text):
        return set()
    return {name for name, words in VERSION_WORDS.items() if re.search(rf'(?<!\w)(?:{words})(?!\w)', text)}


@lru_cache(maxsize=20_000)
def parse_title(title: str) -> Title:
    """Split "Song (feat. X) - Live at Y" into the song, its version and its guests."""
    qualifiers = BRACKETS.findall(title)
    main = BRACKETS.sub(' ', title)
    parts = re.split(r'\s+[-–—]\s+', main.strip())
    kept = [parts[0]]
    for part in parts[1:]:
        # A dash introduces a version only when it says one; otherwise it belongs to the title.
        (qualifiers if _versions_in(part) or _is_noise(part) else kept).append(part)
    main = ' '.join(kept)

    guests = []
    unbracketed = re.search(r'\s(?:feat|ft|featuring)\b\.?\s+(.+)', main, re.IGNORECASE)
    if unbracketed:
        guests += ARTIST_SEPARATORS.split(unbracketed.group(1))
        main = main[:unbracketed.start()]

    versions, remixer, extra = set(), '', []
    for qualifier in qualifiers:
        featuring = FEATURING.match(qualifier.strip())
        if featuring:
            guests += ARTIST_SEPARATORS.split(featuring.group(1))
            continue
        found = _versions_in(qualifier)
        versions |= found
        if 'remix' in found:
            remixer = normalize(re.sub(r'\b(remix|rmx|mix|bootleg|rework|flip|extended|radio|edit)\b', ' ', qualifier, flags=re.I))
        if not found and not _is_noise(qualifier):
            extra.append(qualifier)
    core = normalize(' '.join([main, *extra])) or normalize(title)
    return Title(core, frozenset(versions), remixer, tuple(g for g in map(normalize, guests) if g))


def _is_noise(qualifier: str) -> bool:
    """Labels that say nothing about which song it is: remasters, video labels, soundtracks."""
    return bool(re.search(
        r'\b(remaster(ed)?|official|video|audio|lyrics?|visuali[sz]er|explicit|clean|hd|hq|4k|mv|m/v|deluxe|bonus track'
        r'|(original|album|single|main|mono|stereo) (mix|version|edit)|original|mono|stereo|radio edit|edit|version|from)\b',
        qualifier, re.IGNORECASE))


def track_versions(track: Track) -> frozenset:
    """The versions a track claims to be, from its title, album and artists."""
    versions = set(parse_title(track.name).versions)
    if track.album and LIVE_ALBUM.search(track.album.lower()):
        versions.add('live')
    if any(KARAOKE_ARTIST.search(artist.lower()) for artist in track.artists) or (
            track.album and 'karaoke' in track.album.lower()):
        versions.add('karaoke')
    # A karaoke, tribute or cover record are all "someone else's recording".
    if versions & {'karaoke', 'cover'}:
        versions = (versions - {'karaoke', 'instrumental'}) | {'cover'}
    return frozenset(versions)


def _clean_artist(name: str) -> str:
    name = re.sub(r'\s+-\s+topic$', '', name, flags=re.IGNORECASE)
    return normalize(re.sub(r'vevo$', '', name, flags=re.IGNORECASE))


def _artist_names(track: Track) -> list:
    """Every credited name, both whole and split up: "A & B" may be a duo or two artists."""
    names = []
    for artist in track.artists:
        names.append(_clean_artist(artist))
        names += [_clean_artist(part) for part in ARTIST_SEPARATORS.split(artist)]
    names += parse_title(track.name).guests
    return list(dict.fromkeys(n for n in names if n))


def _name_similarity(a: str, b: str) -> float:
    # "beyonce" and "theweeknd" are written both joined and spaced, so compare both ways.
    return max(fuzz.token_sort_ratio(a, b), fuzz.ratio(a.replace(' ', ''), b.replace(' ', ''))) / 100


def artist_similarity(query: Track, candidate: Track) -> float:
    """How well the main artist of each side is found among the names on the other side."""
    ours, theirs = _artist_names(query), _artist_names(candidate)
    if not ours or not theirs:
        return 0.0
    main_found = max(_name_similarity(ours[0], name) for name in theirs)
    # The services sometimes list the same artists in another order.
    main_of_theirs = max(_name_similarity(theirs[0], name) for name in ours)
    return max(main_found, main_of_theirs * 0.97)


def title_similarity(query: Title, candidate: Title, artists: tuple = ()) -> float:
    best = _core_similarity(query.core, candidate.core)
    for artist in artists:
        # Uploaded videos are often called "Artist - Song".
        prefix = _clean_artist(artist) + ' '
        if candidate.core.startswith(prefix):
            best = max(best, _core_similarity(query.core, candidate.core[len(prefix):]))
    return best


def _core_similarity(a: str, b: str) -> float:
    if a == b:
        return 1.0
    # A different number is a different song: "Part 1" and "Part 2", "7 Years" and "8 Years".
    if re.findall(r'\d+', a) != re.findall(r'\d+', b):
        return min(0.6, fuzz.ratio(a, b) / 100)
    joined = fuzz.ratio(a.replace(' ', ''), b.replace(' ', ''))
    similarity = min(fuzz.token_sort_ratio(a, b), joined + 10) / 100
    # One wrong word in a short title is a large part of it, but a small part of the letters.
    if len(set(a.split()) ^ set(b.split())) and joined < 100:
        words = max(len(a.split()), len(b.split()))
        closest = min((max((fuzz.ratio(w, o) for o in b.split()), default=0) for w in a.split()), default=0)
        reverse = min((max((fuzz.ratio(w, o) for o in a.split()), default=0) for w in b.split()), default=0)
        if min(closest, reverse) < 75:
            similarity = min(similarity, 0.80 if words > 2 else 0.70)
    return similarity


def _length_score(difference_ms: int) -> float:
    if difference_ms <= 3000:
        return 1.0
    if difference_ms <= MAX_LENGTH_DIFFERENCE_MS:
        return 0.75
    return 0.2 if difference_ms <= 30_000 else 0.0


def compare(query: Track, candidate: Track) -> Match:
    """Score one candidate and say what speaks against it."""
    ours, theirs = parse_title(query.name), parse_title(candidate.name)
    title = title_similarity(ours, theirs, candidate.artists + query.artists)
    artist = artist_similarity(query, candidate)
    reasons, cap = [], 1.0

    our_versions, their_versions = track_versions(query), track_versions(candidate)
    if our_versions != their_versions:
        cap = VERSION_CAP
        extra, missing = sorted(their_versions - our_versions), sorted(our_versions - their_versions)
        reasons.append(f'Different version: {", ".join(extra)}' if extra else f'Not the {", ".join(missing)} version')
    elif 'remix' in our_versions and _name_similarity(ours.remixer, theirs.remixer) < 0.8:
        cap = VERSION_CAP
        reasons.append('Different remix')

    if title < MIN_TITLE:
        cap = min(cap, REVIEW_CAP)
        reasons.append('Title differs')
    if artist < MIN_ARTIST:
        cap = min(cap, REVIEW_CAP)
        reasons.append('Different artist')

    if query.duration_ms and candidate.duration_ms:
        difference = candidate.duration_ms - query.duration_ms
        length = _length_score(abs(difference))
        if abs(difference) > MAX_LENGTH_DIFFERENCE_MS:
            cap = min(cap, REVIEW_CAP)
            reasons.append(f'{round(abs(difference) / 1000)} s {"longer" if difference > 0 else "shorter"}')
    else:
        length = UNKNOWN_LENGTH_SCORE

    score = TITLE_WEIGHT * title + ARTIST_WEIGHT * artist + LENGTH_WEIGHT * length
    if title < 0.5:
        score *= title  # a different song by the same artist
    return Match(candidate, round(min(score, cap), 3), tuple(reasons))


def _album_similarity(query: Track, candidate: Track) -> float:
    if not query.album or not candidate.album:
        return 0.0
    return fuzz.token_set_ratio(parse_title(query.album).core, parse_title(candidate.album).core) / 100


def rank(query: Track, candidates: list) -> list:
    """Candidates from best to worst.

    Several results are often the same recording: the album track, a compilation, the video.
    Equal scores are settled by album track over video, then the album name, then the length.
    """
    unique = {c.id: c for c in reversed(candidates)}  # keep the first of each id
    matches = [compare(query, c) for c in candidates if unique[c.id] is c]
    return sorted(matches, key=lambda m: (
        m.accepted,
        round(m.score, 2),
        m.track.video_type in (None, 'MUSIC_VIDEO_TYPE_ATV'),
        _album_similarity(query, m.track),
        -abs(m.track.duration_ms - query.duration_ms),
    ), reverse=True)


def review_reason(ranked: list) -> str:
    """One line for the review queue: why nothing was added automatically."""
    if not ranked:
        return 'Nothing was found'
    best = ranked[0]
    if best.score < 0.5:
        return 'Only other songs were found'
    return best.reasons[0] if best.reasons else 'Not a certain match'
