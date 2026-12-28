import { defineConfig } from "cypress";

export default defineConfig({
  e2e: {
    // `npm run dev` serves the app here; the API calls are stubbed in the specs.
    baseUrl: "http://localhost:3000",
    supportFile: false,
    screenshotOnRunFailure: false,
    video: false,
    // The default of 4 s is tight for the first paint on a busy laptop or a shared CI runner.
    defaultCommandTimeout: 8000,
    // In `cypress run`, a failed test gets two more attempts before it counts. The browser drops
    // requests that are in flight when the machine's network changes (Wi-Fi, VPN, containers
    // starting), which has nothing to do with the app. The run output lists every retried attempt.
    retries: { runMode: 2, openMode: 0 },
    // Wide enough for the desktop layout (top bar links and two-pane review).
    viewportWidth: 1280,
    viewportHeight: 800,
  },
});
