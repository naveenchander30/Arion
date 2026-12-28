# Screenshots

The images the top-level README shows. They are taken in demo mode, so every
playlist, track and number in them is made-up sample data.

| File | Screen |
|---|---|
| `landing-page.png` | Landing page of a demo build |
| `dashboard.png` | Overview |
| `sync-panel.png` | Sync screen with a sync in flight |
| `review.png` | Review queue |

## Retaking them

1. Start the frontend in demo mode. No backend or accounts are needed.

   ```bash
   cd frontend
   VITE_DEMO_MODE=true npm run dev
   ```

2. Open http://localhost:3000. The landing page is the first screenshot; choose
   **Open the demo** for the rest.
3. Use a 1440×900 window and the dark theme (the theme switch is at the right
   end of the top bar).
4. For `sync-panel.png`, press **Start sync** and capture while it is running.
   The simulated sync lasts about 18 seconds.

Keep the file names: the README links to them.
