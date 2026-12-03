// Headless captures of the main screens: node scripts/captures.mjs [outDir] [baseUrl] [referenceUrl]
// Needs the app running (scripts/lancer.sh). Never opens a window.
// referenceUrl (optional): the gradient composer Vitrine's shell is modelled on, captured as
// compare-reference.png, and its screenshot is then dropped into Vitrine as a real capture.
import { chromium } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const out = process.argv[2] ?? 'docs/captures';
const base = process.argv[3] ?? 'http://127.0.0.1:4871';
const reference = process.argv[4];
fs.mkdirSync(out, { recursive: true });
const executablePath = path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell');

const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
page.on('pageerror', (e) => console.log('pageerror:', e.message));

const shot = async (name) => {
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  console.log('saved', name);
};

let dropped = null;
if (reference) {
  await page.goto(reference);
  await page.waitForTimeout(2000);
  await shot('compare-reference');
  dropped = (await page.screenshot()).toString('base64');
}

await page.goto(base);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForTimeout(1200);
await shot('compare-vitrine');

if (dropped) {
  await page.evaluate((b) => {
    const bin = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bin], 'capture.png', { type: 'image/png' }));
    const el = document.querySelector('.canvas-frame');
    for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, dropped);
}
await page.locator('[data-format="x-split-3"]').click();
await page.locator('[data-scene="banniere"]').click();
await shot('vitrine-split3');

await page.getByTestId('caption').fill('Nouvelle version : compose tes visuels en une minute.');
await page.getByTestId('view-feed').click();
await page.mouse.move(700, 600);
await shot('vitrine-feed');

await browser.close();
