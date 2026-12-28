# Setting up Arion

- [On your own computer](#on-your-own-computer)
- [Connect your accounts](#connect-your-accounts)
- [Good to know](#good-to-know)
- [Settings](#settings)
- [Without Docker](#without-docker)
- [Deploy it](#deploy-it)
- [When something goes wrong](#when-something-goes-wrong)

## On your own computer

1. Create an app in the [Spotify developer dashboard](https://developer.spotify.com/dashboard). Choose the Web API and add this redirect URI exactly: `http://127.0.0.1:5001/auth/spotify/callback`. If the app will be used by an account other than its owner's, add that account under User Management.
2. Get the code and create the settings file:

   ```bash
   git clone https://github.com/naveenchander30/Arion.git
   cd Arion
   cp .env.example .env
   ```

3. In `.env`, set `SECRET_KEY` and `MASTER_PASSWORD` to two different values from `openssl rand -hex 32`, and fill in `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`. You can also enter the Spotify keys later, on the Settings page.
4. Start it with `docker compose up --build` and open http://127.0.0.1:5001. Use this address and not `localhost`, which Spotify refuses.

This starts the web app, the background worker, PostgreSQL and Redis. Migrations run by themselves. `docker compose down` stops everything and keeps your data; adding `--volumes` deletes it.

## Connect your accounts

**Spotify:** press Connect and approve.

**YouTube Music** has no public API, so Arion borrows the session of a signed-in browser:

1. Open https://music.youtube.com/library on a computer, signed in.
2. Press F12, open the Network tab, type `browse` in its filter box and reload the page.
3. Right-click a `browse` request and choose **Copy as cURL** (Chrome, Edge, Safari) or **Copy Request Headers** (Firefox).
4. In Arion, press Connect next to YouTube Music and paste.

> **These headers give full access to your Google account.** Only paste them into an Arion server you run yourself, and never into a chat or an issue.

Arion keeps only the headers it needs, encrypted. They work until you sign out of that browser session. To have a session you will not sign out of by accident, do this in a private window and close the window without signing out.

Try **Preview** before your first sync. It changes nothing.

## Good to know

- **Start small.** Arion is tested against stand-ins for the two services and has not yet been run on live accounts. Preview first, and try a small playlist.
- **YouTube Music access is unofficial.** Arion uses [ytmusicapi](https://github.com/sigma67/ytmusicapi). It can break when YouTube changes something, and may not be covered by YouTube's terms.
- **Whoever runs the server can use the saved sign-ins**, even though they are encrypted. A self-hosted server has no sign-in of its own, so Docker Compose opens it to your own computer only.
- **Spotify limits a developer app** to a few users that you invite. Others can enter their own keys on the Settings page.
- **Syncs only add.** Removing or reordering songs on one side does not change the other.
- **In hosted mode**, sessions last seven days, are kept in the browser's local storage and cannot be revoked one by one.

## Settings

[.env.example](.env.example) describes every variable. These matter most:

| Variable | Needed | Meaning |
|---|---|---|
| `SECRET_KEY` | yes | Signs sessions |
| `MASTER_PASSWORD` | yes | Encrypts the saved sign-ins. If it changes, connect the services again |
| `AUTH_BASE_URL` | when deployed | The address browsers use. The Spotify redirect URI is this plus `/auth/spotify/callback` |
| `HOSTED_MODE` | no | `true` for several users with accounts. Leave it out for a server of your own |
| `ALLOW_YTMUSIC_BROWSER_LOGIN` | no | Whether users may hand over a YouTube Music session. On by default, off in hosted mode |
| `ARION_PORT` | no | The port Docker Compose opens, 5001 by default |

## Without Docker

You need Python 3.12, Node 22, PostgreSQL and Redis. Uncomment `DATABASE_URL` and `REDIS_URL` in `.env`, create a database called `arion`, then:

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r backend/requirements-dev.txt
flask --app backend.app db upgrade
flask --app backend.app prepare
flask --app backend.app run --port 5001
```

In a second terminal, the worker, which also starts scheduled syncs:

```bash
celery -A backend.celery_app.celery worker --beat --loglevel=info
```

In a third, the web app on http://localhost:3000. Set `FRONTEND_URL=http://localhost:3000` in `.env` so that connecting Spotify returns there:

```bash
cd frontend && npm ci && npm run dev
```

## Deploy it

### The demo

`.github/workflows/demo.yml` publishes the demo to GitHub Pages on every push to `main`. Turn it on once under **Settings → Pages → Source: GitHub Actions**. It runs in the visitor's browser and holds no secrets.

### The whole app

Use hosted mode for any server that others can reach. A self-hosted server has no sign-in, so on the open internet anyone could use your accounts.

[render.yaml](render.yaml) describes a deployment on [Render](https://render.com): one container for the web app and the worker, plus Redis.

1. Create a PostgreSQL database, for example at [Neon](https://neon.tech). Copy its address and change `postgresql://` to `postgresql+psycopg://`.
2. In Render, choose **New → Blueprint** and pick this repository. Enter the database address, your Spotify keys, and as `AUTH_BASE_URL` the `https://….onrender.com` address of the service.
3. Add `<AUTH_BASE_URL>/auth/spotify/callback` to your Spotify app.

Before you do:

- **Anyone can make an account** on a hosted server.
- **YouTube Music sign-ins are off** there, so no sync can run until you set `ALLOW_YTMUSIC_BROWSER_LOGIN=true`. Do that only if everyone who uses the server trusts you with their Google account.
- **Free instances sleep** when nobody visits. Scheduled syncs do not run while they do.

On any other host, build the Dockerfile and run `scripts/start_prod.sh` with `web`, `worker` or `all`. Run exactly one `worker`, because it contains the scheduler; for more parallel syncs, raise `SYNC_WORKERS`. `/api/health` says the process is up, and `/api/ready` that the database and Redis are too. Put HTTPS in front.

### Vault

If `VAULT_ADDR` and `VAULT_TOKEN` (or `VAULT_ROLE_ID` and `VAULT_SECRET_ID`) are set, the master password is read from HashiCorp Vault instead of the environment.

## When something goes wrong

| What you see | What to do |
|---|---|
| Spotify says `INVALID_CLIENT: Invalid redirect URI` | The URI in the dashboard must match the one on Arion's Settings page exactly |
| Spotify answers 403 for some account | Add that account under User Management in the Spotify dashboard |
| "No longer accepts the saved sign-in" | Connect that service again |
| "Waiting for a worker" does not go away | Check the worker with `docker compose logs worker` |
| "The background worker queue can't be reached" | Redis is down: `docker compose up -d redis` |
