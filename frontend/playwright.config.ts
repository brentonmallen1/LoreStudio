import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { RUN, SERVERS, WEB_PORT } from "./e2e/servers";

/** The browser tests (`just test-browser`): writing journeys in the built app, on a real API. */
export default defineConfig({
  testDir: "./e2e",
  outputDir: path.join(RUN, "results"),
  // One page at a time, as one writer would. Several at once can take all 15 of the API's database
  // connections, and the job worker then waits for one on the event loop: nothing is answered for
  // 30 seconds. Raise this once that wait is off the loop (services/job_queue.py, `_claim_next`).
  workers: 1,
  forbidOnly: !!process.env.CI,
  // A test that only passes the second time has found something: never hide it behind a retry.
  retries: 0,
  reporter: "list",
  // A save waits 1.2 seconds after the last key, and a CI machine is slower than a laptop.
  expect: { timeout: 10_000 },
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    // Shorter than a test's 30 seconds, so a control that is missing is named in the failure.
    actionTimeout: 10_000,
    trace: "retain-on-failure",
  },
  webServer: SERVERS,
});
