<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/banner-light.png">
    <img src="docs/screenshots/banner-dark.png" alt="Arion: a dolphin carries songs from Spotify to YouTube Music over a sea of sound waves" width="100%">
  </picture>
</p>

# Arion

**Your playlists, carried across.** Arion keeps your Spotify and YouTube Music playlists in step. Pick a direction, see what would change, and let it run. It adds the songs it is sure of and asks you about the rest.

### [Open the live demo →](https://naveenchander30.github.io/Arion/)

The full app on a sample library, in your browser. No account needed.

[![CI](https://github.com/naveenchander30/Arion/actions/workflows/ci.yml/badge.svg)](https://github.com/naveenchander30/Arion/actions/workflows/ci.yml)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

![Overview: songs carried across, songs waiting for you, and recent syncs](docs/screenshots/dashboard.png)

## What you can do with it

- **Sync your whole library in either direction.** Arion goes through every playlist, creates the ones that are missing and fills in the songs that are not there yet.
- **Preview first.** See which songs would be added, playlist by playlist, before anything changes.
- **Follow it live.** Watch each song as it is matched, and cancel at any point. What was already added stays, and the next sync picks up the rest.
- **Settle the close calls.** Songs Arion is unsure about wait in a review queue with the closest results. Choose one, paste a link or leave the song out, and your answer is remembered.
- **Put it on a schedule.** Hourly, daily or weekly, in the background.
- **Host it for yourself or for others.** Run it privately on your own computer, or turn on accounts with password, Google or GitHub sign-in.

| A sync in flight | The review queue |
|---|---|
| ![Sync screen: a dolphin crosses from Spotify to YouTube Music as songs are added](docs/screenshots/sync-panel.png) | ![Review queue: a live recording, its closest results, and the reason each is in doubt](docs/screenshots/review.png) |

## How it finds the right song

The same title can be a studio recording, a live take, a remix or somebody's cover. Arion's job is to tell them apart.

1. **Look at what it knows.** Songs matched in an earlier sync, or already in the playlist, need no search.
2. **Search.** By recording code (ISRC), by title and artist, and by album.
3. **Score each result** on title (50%), artist (35%) and length (15%). Labels such as "Live", "Remix" or "feat." are read out of the title first, and compared separately.
4. **Hold back what does not fit.** A different version can score 60% at most. A different artist, or a length more than 10 seconds off, stops at 84%.
5. **Compare the covers** when a result with nothing against it falls just short.
6. **Add it at 86% or higher.** Anything lower goes to your review queue, with the reason next to it.

The rules are checked against 62 labelled cases on every push, and the build fails if a single wrong song would be added.

## How it is built

```mermaid
flowchart TB
    B["React app"] --> A["Flask API"]
    A --> P[("PostgreSQL<br>library links, reviews, schedules")]
    A --> R[("Redis<br>job queue, rate limits")]
    R --> W["Celery worker and scheduler"]
    W --> P
    W --> S["Spotify and YouTube Music"]
```

| Part | Built with |
|---|---|
| Web app | React, Vite, Tailwind CSS |
| API | Python, Flask, SQLAlchemy |
| Background work | Celery, Redis |
| Data | PostgreSQL, with Alembic migrations |
| Shipping | Docker Compose, GitHub Actions, GitHub Pages for the demo |

A few decisions that shape it:

- **Every sync can be run again.** It compares both sides first and adds only the difference, so running it twice changes nothing and an interrupted sync finishes on the next run. It never removes a song.
- **The database allows one sync per user at a time.** A partial unique index makes a double click or an overlapping schedule harmless, even with several web processes.
- **Workers send a heartbeat.** If one dies, its sync is closed and the next can start.
- **Schedules live in PostgreSQL**, so they survive a restart.
- **Rate limits are shared.** All workers count their calls together in Redis, so they stay within the limit as a group.
- **Sign-ins are encrypted** before they are stored. The master password can come from HashiCorp Vault.

## Run it

You need Docker and a free [Spotify developer app](https://developer.spotify.com/dashboard) with the redirect URI `http://127.0.0.1:5001/auth/spotify/callback`.

```bash
git clone https://github.com/naveenchander30/Arion.git
cd Arion
cp .env.example .env   # then set SECRET_KEY and MASTER_PASSWORD, and your Spotify keys
docker compose up --build
```

Open http://127.0.0.1:5001 and follow the three setup steps on screen. YouTube Music connects through your signed-in browser session; [SETUP.md](SETUP.md) shows how, and covers deploying and [what to know before you start](SETUP.md#good-to-know).

## Develop it

```bash
python -m pytest backend/tests          # sync engine, API, access rules, migrations
python -m backend.benchmark             # the matcher's labelled cases
cd frontend
npx vitest run                          # components and screens
npm run dev                             # then, in a second terminal:
npm run test:e2e                        # whole flows in a browser
```

GitHub Actions runs all of these on every pull request, with stand-ins for the two music services, and starts the full Docker stack from nothing. [CONTRIBUTING.md](CONTRIBUTING.md) has the details.

## The name

In Herodotus, Arion is a musician forced to leap into the sea, and carried safely to shore by a dolphin.

---

[GPL-3.0](LICENSE). Not affiliated with Spotify or YouTube.
