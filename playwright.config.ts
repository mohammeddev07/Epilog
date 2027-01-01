import { defineConfig, devices } from '@playwright/test'

const url = 'http://127.0.0.1:4176'
const ci = Boolean(process.env.CI)
// Each test starts with an empty browser cache, so a dev server would resend every
// unbundled module for every test. Serve a built demo bundle instead.
const demo = '--mode demo --outDir node_modules/.cache/epilog-demo'

export default defineConfig({
  testDir: './test/e2e',
  fullyParallel: true,
  // Playwright defaults to half the cores; CI runners have nothing else to do.
  workers: ci ? '100%' : undefined,
  // CI doesn't upload traces, so recording them there only costs time.
  use: { baseURL: url, trace: ci ? 'off' : 'retain-on-failure' },
  webServer: [{
    command: `npx --no-install vite build ${demo} --emptyOutDir && npx --no-install vite preview ${demo} --host 127.0.0.1 --port 4176 --strictPort`,
    url,
  }, {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4178 --strictPort',
    url: 'http://127.0.0.1:4178',
  }],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
