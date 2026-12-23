import { defineConfig, devices } from "@playwright/test";

// Testes de ponta a ponta contra um projeto Supabase real (.env.local) com login anônimo ligado.
// Usa o Edge já instalado no Windows; em outro sistema, defina E2E_CHANNEL=chrome.
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 90_000,
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    channel: process.env.E2E_CHANNEL ?? "msedge",
    trace: "retain-on-failure",
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm run build && npm start", url: "http://localhost:3000", reuseExistingServer: true, timeout: 240_000 },
});
