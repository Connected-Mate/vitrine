import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';

const executablePath = path.join(
  os.homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell',
);

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4871',
    headless: true,
    viewport: { width: 1440, height: 900 },
    launchOptions: { executablePath, args: ['--enable-unsafe-swiftshader'] },
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://127.0.0.1:4871',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
