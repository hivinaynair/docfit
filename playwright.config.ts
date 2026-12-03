import { defineConfig } from "@playwright/test";

/**
 * Instant-loading checks (`npm run test:instant`). They sign in with the local
 * test session, so they run against `next dev` started with DOCFIT_FAKE_AUTH=1
 * (production builds refuse that flag on purpose). See e2e/README.md.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3101",
    viewport: { width: 1440, height: 900 },
    trace: "off",
  },
});
