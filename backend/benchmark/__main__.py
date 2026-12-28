"""Measure the matcher on the labelled cases: python -m backend.benchmark [--verbose]

Exits with an error if a wrong track would be added, so CI stops a change that causes one.
"""
import sys

from backend.benchmark.cases import CASES
from backend.sync.matcher import rank
from backend.sync.types import Track


def to_track(raw: dict, track_id: str) -> Track:
    length = 0
    if raw['length']:
        minutes, seconds = raw['length'].split(':')
        length = (int(minutes) * 60 + int(seconds)) * 1000
    return Track(id=track_id, name=raw['name'], artists=tuple(raw['artists']), album=raw['album'],
                 duration_ms=length, video_type=f'MUSIC_VIDEO_TYPE_{raw["kind"]}')


def decide(wanted: dict, candidates: list):
    """The position the matcher would add by itself, or None if it would ask."""
    ranked = rank(to_track(wanted, 'wanted'), [to_track(c, str(i)) for i, c in enumerate(candidates)])
    return int(ranked[0].track.id) if ranked and ranked[0].accepted else None


def measure(decide=decide) -> dict:
    outcome = {'added_right': [], 'asked_right': [], 'added_wrong': [], 'asked_needlessly': []}
    for name, wanted, candidates, answer in CASES:
        choice = decide(wanted, candidates)
        if choice is None:
            outcome['asked_right' if answer is None else 'asked_needlessly'].append(name)
        else:
            outcome['added_right' if choice == answer else 'added_wrong'].append(name)
    return outcome


def main() -> int:
    outcome = measure()
    count = {key: len(names) for key, names in outcome.items()}
    total = len(CASES)
    print(f'{total} labelled cases')
    print(f'  added the right track     {count["added_right"]:3}')
    print(f'  asked when it should      {count["asked_right"]:3}')
    print(f'  added a wrong track       {count["added_wrong"]:3}')
    print(f'  asked though it could add {count["asked_needlessly"]:3}')
    print(f'  right decision            {(count["added_right"] + count["asked_right"]) / total:.0%}')
    for key in ('added_wrong', 'asked_needlessly'):
        for name in outcome[key]:
            print(f'  ! {key.replace("_", " ")}: {name}')
    return 1 if outcome['added_wrong'] else 0


if __name__ == '__main__':
    sys.exit(main())
