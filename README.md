# Arion

[![CI](https://github.com/naveenchander30/arion/actions/workflows/ci.yml/badge.svg)](https://github.com/naveenchander30/arion/actions/workflows/ci.yml)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

Arion copies playlists between Spotify and YouTube Music, in both directions, on a server you run. It adds the tracks it is sure of and asks you about the rest.

The name comes from Herodotus: Arion was a musician whom a dolphin carried safely across the sea.

**[Try the demo](https://naveenchander30.github.io/arion/)**: every screen, on made-up data, in your browser. No account needed.

| Overview | A sync in flight |
|---|---|
| ![Overview: totals and recent syncs](docs/screenshots/dashboard.png) | ![Sync screen with a sync running](docs/screenshots/sync-panel.png) |

| Review queue | Landing page |
|---|---|
| ![Review queue with candidate matches and what speaks against them](docs/screenshots/review.png) | ![Landing page](docs/screenshots/landing-page.png) |

## What it does

- **Syncs you can repeat.** Each run compares both playlists and adds only what is missing. A sync that was cancelled or crashed is finished by starting it again. Nothing is ever removed.
- **Preview.** See what a sync would add, playlist by playlist, before anything changes.
- **A matcher that would rather ask.** Live takes, remixes, covers and recordings of another length are held back, with the reason next to each candidate.
- **A review queue with a memory.** Pick a candidate, paste a link or leave the track out. Later syncs respect the answer.
- **Schedules** from hourly to weekly.
- **Live progress and cancelling**, because syncs run in a background worker.

## Run it

You need Docker and a free [Spotify developer app](https://developer.spotify.com/dashboard) with the redirect URI `http://127.0.0.1:5001/auth/spotify/callback`.

```bash
git clone https://github.com/naveenchander30/arion.git
cd arion
cp .env.example .env   # then set SECRET_KEY and MASTER_PASSWORD, and your Spotify keys
docker compose up --build
```

Open http://127.0.0.1:5001 (Spotify does not accept `localhost`). [SETUP.md](SETUP.md) covers connecting YouTube Music, running without Docker and deploying.

## How it works

```
Browser ──> Flask API (serves the React app) ──> PostgreSQL
                     │                              ▲
                     └──> Redis queue ──> Celery worker + scheduler ──> Spotify / YouTube Music
```

### Matching

A candidate is scored on title (50%), artist (35%) and length (15%), after version labels and featured artists have been read out of the title. It is added without asking at 86% or more. Some findings cap the score, whatever the rest says:

| Finding | Highest possible score |
|---|---|
| One side is a live take, remix, acoustic version, cover… and the other is not | 60% |
| Title or artist similarity under 85%, or lengths more than 10 s apart | 84% |

If nothing speaks against a candidate and it still scores between 78% and 86%, the two album covers are compared with a perceptual hash.

`python -m backend.benchmark` runs the matcher over 62 labelled cases and runs in CI. It fails if any wrong track would be added.

| Matcher | Right track added | Rightly asked | Wrong track added | Asked needlessly |
|---|---|---|---|---|
| Before the rewrite | 28 | 17 | **13** | 4 |
| Now | 33 | 29 | **0** | 0 |

Read these numbers for what they are: a regression set. The cases are invented songs that reproduce known kinds of mismatch, written alongside the matcher and used to tune it. They do not say how accurate it is on your library.

### Design decisions

- **Repeatable instead of resumable.** An earlier version saved checkpoints. Comparing both sides first makes them unnecessary: starting again is the resume.
- **One sync per user, enforced by the database.** A partial unique index makes a double click or an overlapping schedule harmless, even across several web processes.
- **Dead workers are noticed.** A running sync writes a heartbeat. One that has gone silent is closed, so it cannot block the next.
- **Schedules live in PostgreSQL.** Celery beat only asks once a minute what is due, so a restart loses nothing.
- **Redis is allowed to fail.** Starting a sync then gives a clear error and leaves no stuck job behind; rate limits fall back to counting per process.

## Tests

| What | How |
|---|---|
| Backend: sync engine, API, access rules, migrations on SQLite and PostgreSQL | `python -m pytest backend/tests` |
| Matcher benchmark | `python -m backend.benchmark` |
| Frontend units and components | `cd frontend && npx vitest run` |
| Browser flows (stubbed API and demo mode) | `cd frontend && npm run dev`, then `npm run test:e2e` |

CI runs all of them, checks dependencies for known vulnerabilities, and starts the whole Docker stack from nothing. The music services are replaced by fakes in every test.

## Limitations

- **YouTube Music access is unofficial.** There is no public API, so Arion uses [ytmusicapi](https://github.com/sigma67/ytmusicapi) with the session of your signed-in browser. It can break when YouTube changes something, and may not be covered by YouTube's terms.
- **That session is powerful.** It gives full access to your Google account. Arion encrypts it, but whoever runs the server can use it. Hosted mode therefore refuses it unless the operator turns it on.
- **Spotify limits developer apps** to a few users that you invite, so a public server cannot serve everyone with one app. Users can enter their own keys.
- **A self-hosted server has no sign-in.** Anyone who can reach the port can use it, so Docker Compose opens it to your own computer only.
- **Order is not kept in step**, and removals are not copied.
- **Hosted sessions** last seven days, are kept in the browser's local storage and cannot be revoked one by one.
- **Changing `MASTER_PASSWORD`** makes saved sign-ins unreadable; you connect the services again.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Licensed under the [GNU GPLv3](LICENSE). Not affiliated with Spotify or YouTube.
