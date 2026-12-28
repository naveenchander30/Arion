"""Second opinion for close calls: do the two covers look the same?"""
from dataclasses import replace
from io import BytesIO

import requests
from PIL import Image

from backend.sync.matcher import ACCEPT_SCORE, Match

NEAR_MISS = 0.78  # below this a matching cover proves nothing
SIMILAR, DIFFERENT = 0.85, 0.50
MAX_BYTES = 2_000_000
# Pillow reads dozens of rarely used formats, and most of its security holes are in those.
FORMATS = ('JPEG', 'PNG', 'WEBP')


def average_hash(data: bytes) -> list:
    """An 8x8 fingerprint: for each cell, is it brighter than the image's average?"""
    image = Image.open(BytesIO(data), formats=FORMATS).convert('L').resize((8, 8), Image.Resampling.LANCZOS)
    pixels = list(image.tobytes())
    average = sum(pixels) / len(pixels)
    return [pixel >= average for pixel in pixels]


def cover_similarity(url_a: str, url_b: str) -> float | None:
    """Share of matching cells, or None when either cover cannot be fetched."""
    hashes = []
    for url in (url_a, url_b):
        if not (url or '').startswith('https://'):
            return None
        try:
            response = requests.get(url, timeout=3)
            if response.status_code != 200 or len(response.content) > MAX_BYTES:
                return None
            hashes.append(average_hash(response.content))
        except Exception:  # Pillow raises many kinds of error on a broken image
            return None
    return sum(a == b for a, b in zip(*hashes)) / 64


def settle_close_call(query, match: Match, similarity=cover_similarity) -> Match:
    """Use the covers on a near miss. A candidate that failed a gate is never rescued."""
    if match.reasons or not NEAR_MISS <= match.score < ACCEPT_SCORE:
        return match
    alike = similarity(query.image_url, match.track.image_url)
    if alike is None or DIFFERENT <= alike < SIMILAR:
        return match
    if alike >= SIMILAR:
        return replace(match, score=ACCEPT_SCORE)
    return replace(match, score=round(match.score - 0.1, 3), reasons=('Different cover art',))
