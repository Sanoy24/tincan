import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 45_000 },
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://localhost:4173" },
  webServer: [
    { command: "node e2e/server.ts", url: "http://127.0.0.1:7447", reuseExistingServer: !process.env.CI },
    {
      command: "npx vite build --outDir dist/e2e && npx vite preview --outDir dist/e2e --port 4173 --strictPort",
      url: "http://localhost:4173",
      env: { VITE_RELAYS: "ws://127.0.0.1:7447", VITE_MODELS_URL: "http://127.0.0.1:7447/models" },
    },
  ],
});
