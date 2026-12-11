import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.TEST_PORT || 8769);
// Hardware GPU in headless Chrome (ANGLE/D3D11 on Windows); vsync/frame-rate limit off for honest render-cost measurement.
const gpuArgs = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];

export default defineConfig({
  testDir: './test/browser',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['json', { outputFile: 'test-results/results.json' }]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  webServer: {
    command: 'node server.js',
    env: { PORT: String(PORT) },
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /touch\.spec/,
      use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 1280, height: 720 }, launchOptions: { args: gpuArgs } },
    },
    {
      name: 'perf-uncapped',
      testMatch: /perf\.spec/,
      use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 1920, height: 1080 }, launchOptions: { args: [...gpuArgs, '--disable-gpu-vsync', '--disable-frame-rate-limit'] } },
    },
    {
      name: 'mobile',
      testMatch: /touch\.spec/,
      use: { ...devices['Pixel 7'], channel: 'chromium', viewport: { width: 915, height: 412 }, launchOptions: { args: gpuArgs } },
    },
  ],
});
