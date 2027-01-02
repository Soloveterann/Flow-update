import fs from 'node:fs';
import {chromium, defineConfig, devices} from '@playwright/test';

const fallbackChromium = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (!fs.existsSync(chromium.executablePath()) && fs.existsSync(fallbackChromium) ? fallbackChromium : undefined);

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: {timeout: 15_000},
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4180/',
    trace: 'retain-on-failure',
    launchOptions: {
      ...(executablePath ? {executablePath} : {}),
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
    },
  },
  projects: [
    {name: 'mobile', use: {...devices['Pixel 7'], browserName: 'chromium'}},
    {name: 'desktop', use: {...devices['Desktop Chrome'], viewport: {width: 1280, height: 900}}},
  ],
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4180 --strictPort',
    url: 'http://127.0.0.1:4180/',
    reuseExistingServer: !process.env.CI,
  },
});
