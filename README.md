<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/banner-light.png">
    <img src="docs/screenshots/banner-dark.png" alt="Arion: a dolphin carries songs from Spotify to YouTube Music over a sea of sound waves" width="100%">
  </picture>
</p>

# Arion

**Your playlists, carried across.** Arion copies playlists between Spotify and YouTube Music, in both directions, on a server you run. It adds the songs it is sure of and asks you about the rest.

### [Open the live demo →](https://naveenchander30.github.io/Arion/)

Every screen, on made-up data, in your browser. No account needed.

[![CI](https://github.com/naveenchander30/Arion/actions/workflows/ci.yml/badge.svg)](https://github.com/naveenchander30/Arion/actions/workflows/ci.yml)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

Built with Python, Flask, Celery, PostgreSQL, Redis, React and Docker.

## The hard part is knowing when it is wrong

Spotify and YouTube Music do not share song IDs, so every song has to be found again by name. Search for a live recording and the studio version comes back, with the same title and the same artist. A tool that takes the first result fills your playlist with the wrong songs and never tells you.

Arion scores every candidate, and adds one on its own only at **86% or higher**. Anything less waits in a review queue, with the reason next to it:

![Review queue: a live recording, its closest results, and what speaks against each](docs/screenshots/review.png)

| Overview | A sync in flight |
|---|---|
| ![Overview: totals and recent syncs](docs/screenshots/dashboard.png) | ![Sync screen with a sync running](docs/screenshots/sync-panel.png) |

## What it does

- **Repeats safely.** Each run compares both sides and adds only what is missing. If a sync is cancelled or crashes, start it again and it finishes the job. It never removes a song.
- **Previews.** See what a sync would add, playlist by playlist, before anything changes.
- **Remembers your answers.** Pick a candidate, paste a link or leave the song out. Later syncs respect it.
- **Runs on a schedule**, from hourly to weekly, in a background worker you can watch and cancel.

## How it works

```mermaid
flowchart LR
    B[React app] --> A[Flask API]
    A --> P[(PostgreSQL)]
    A --> R[(Redis queue)]
    R --> W[Celery worker<br>and scheduler]
    W --> P
    W --> S[Spotify]
    W --> Y[YouTube Music]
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

## Run it

You need Docker and a free [Spotify developer app](https://developer.spotify.com/dashboard) with the redirect URI `http://127.0.0.1:5001/auth/spotify/callback`.

```bash
git clone https://github.com/naveenchander30/Arion.git
cd Arion
cp .env.example .env   # then set SECRET_KEY and MASTER_PASSWORD, and your Spotify keys
docker compose up --build
```

Open http://127.0.0.1:5001 (Spotify does not accept `localhost`). [SETUP.md](SETUP.md) covers connecting YouTube Music, running without Docker and deploying.

## Tests

| What | How |
|---|---|
| Backend: sync engine, API, access rules, migrations on SQLite and PostgreSQL | `python -m pytest backend/tests` |
| Matcher benchmark | `python -m backend.benchmark` |
| Frontend units and components | `cd frontend && npx vitest run` |
| Browser flows (stubbed API and demo mode) | `cd frontend && npm run dev`, then `npm run test:e2e` |

CI runs all of them, checks dependencies for known vulnerabilities, and starts the whole Docker stack from nothing. The music services are replaced by fakes in every test.

## Limitations

- **It has not been tried on live accounts yet.** Every test replaces Spotify and YouTube Music with fakes. Start with a preview and a small playlist.
- **YouTube Music access is unofficial.** There is no public API, so Arion uses [ytmusicapi](https://github.com/sigma67/ytmusicapi) with the session of your signed-in browser. It can break when YouTube changes something, and may not be covered by YouTube's terms.
- **That session is powerful.** It gives full access to your Google account. Arion encrypts it, but whoever runs the server can use it. Hosted mode therefore refuses it unless the operator turns it on.
- **Spotify limits developer apps** to a few users that you invite, so a public server cannot serve everyone with one app. Users can enter their own keys.
- **A self-hosted server has no sign-in.** Anyone who can reach the port can use it, so Docker Compose opens it to your own computer only.
- **Order is not kept in step**, and removals are not copied.
- **Hosted sessions** last seven days, are kept in the browser's local storage and cannot be revoked one by one.
- **Changing `MASTER_PASSWORD`** makes saved sign-ins unreadable; you connect the services again.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The name comes from Herodotus: Arion was a musician whom a dolphin carried safely across the sea.

Licensed under the [GNU GPLv3](LICENSE). Not affiliated with Spotify or YouTube.
