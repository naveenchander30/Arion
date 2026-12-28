# Contributing to MuSync

Bugs and ideas go into [Issues](https://github.com/naveenchander30/MuSync/issues). For a bug, say what you did, what you expected and what happened, with the lines from `docker compose logs web worker` that belong to it. **Never post request headers, cookies or tokens.**

If MuSync added a wrong track, or asked about an obvious one, include the title, artist and length on both sides. That becomes a case in the benchmark.

## Changing something

1. Set up the project as described in [SETUP.md](SETUP.md#without-docker).
2. Branch from `main`.
3. Add a test that fails without your change.
4. Run what CI runs:

   ```bash
   python -m pytest backend/tests
   python -m backend.benchmark
   cd frontend && npx vitest run && npm run build
   ```

   Some backend tests need real servers and are skipped without them. Set `TEST_POSTGRES_URL` (for example `postgresql+psycopg://postgres:postgres@localhost:5432/postgres`) and `TEST_REDIS_URL` to run them too.

5. Open a pull request that says what changes for the user. Add screenshots for changes to the interface.

## Where things are

| Path | What |
|---|---|
| `backend/sync/orchestrator.py` | One sync, from reading playlists to adding tracks |
| `backend/sync/matcher.py` | Scoring. Raise `MATCHER_VERSION` when a change should make old decisions be looked at again |
| `backend/sync/spotify_client.py`, `ytmusic_client.py` | The only code that talks to the services |
| `backend/sync/jobs.py`, `backend/scheduler/` | Starting, cancelling and scheduling |
| `backend/api/routes.py`, `backend/auth/` | The HTTP API and sign-in |
| `backend/tests/fakes.py` | Stand-ins for both services |
| `migrations/` | Schema changes. A test checks that they match the models |
| `frontend/src/demo/` | The in-browser API behind demo mode. Keep it in step with `routes.py` |

A change to the models needs a migration: `flask --app backend.app db migrate -m "what changes"`, then read what it wrote.
