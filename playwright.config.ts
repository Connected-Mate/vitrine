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
    baseURL: 'http://127.0.0.1:4879',
    headless: true,
    viewport: { width: 1440, height: 900 },
    launchOptions: { executablePath, args: ['--enable-unsafe-swiftshader'] },
    permissions: ['clipboard-read', 'clipboard-write'],
    acceptDownloads: true,
  },
  webServer: {
    // own port, so tests never collide with the app started by scripts/lancer.sh
    command: 'npx vite build && npx vite preview --host 127.0.0.1 --port 4879 --strictPort',
    url: 'http://127.0.0.1:4879',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
