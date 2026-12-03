// Headless captures of the core screens: node scripts/captures.mjs [outDir] [baseUrl]
// Needs the app running (scripts/lancer.sh). Never opens a window.
import { chromium } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const out = process.argv[2] ?? 'docs/captures';
const base = process.argv[3] ?? 'http://127.0.0.1:4871';
const only = process.argv[4];
fs.mkdirSync(out, { recursive: true });
const executablePath = path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell');

const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
page.on('pageerror', (e) => console.log('pageerror:', e.message));

const shot = async (name) => {
  if (only && !name.includes(only)) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(out, `core-${name}.png`) });
  console.log('saved', name);
};

await page.goto(base);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForTimeout(1200);
await shot('empty');

await page.getByTestId('try-sample').click();
for (const s of ['inclinee', 'flottante', 'banniere', 'couches', 'arc', 'pixels']) {
  if (only && !`scene-${s}`.includes(only) && only !== 'scenes') continue;
  await page.locator(`[data-scene="${s}"]`).click();
  await shot(`scene-${s}`);
}

await page.locator('[data-format="x-split-3"]').click();
await page.locator('[data-scene="banniere"]').click();
await shot('split-3');

await page.getByTestId('caption').fill('On vient de sortir la nouvelle version : plus rapide, plus claire, et elle tient dans une seule fenêtre. Dites-nous ce que vous en pensez.');
await page.locator('[data-format="x-single"]').click();
await page.locator('[data-scene="flottante"]').click();
await page.getByRole('radio', { name: 'Aperçu dans le fil' }).check({ force: true });
await shot('feed-x-dark');
await page.locator('[data-format="linkedin-square"]').click();
await page.getByTestId('feed-theme').click();
await shot('feed-linkedin');

await browser.close();
