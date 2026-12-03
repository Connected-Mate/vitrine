#!/usr/bin/env node
// Captures the REAL Vitrine app, headless, for the promo film.
//   node capture.mjs [--url http://127.0.0.1:4887/]
// Writes captures/: full-page stills (PNG) and frame sequences (JPEG, 30 fps of
// virtual time thanks to Playwright's fake clock, so animated scenes are smooth),
// plus captures/meta.json with the on-screen rectangles the film zooms into.
// Nothing here is mocked: every pixel comes from the running app.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'captures');
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const URL = arg('url', 'http://127.0.0.1:4887/');
const VW = 1600, VH = 1000, DPR = 1.5, FPS = 30;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
  for (const d of dirs) {
    const p = path.join(base, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell');
    if (fs.existsSync(p)) return p;
  }
  return undefined; // let playwright-core resolve its own browser
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const meta = { viewport: { w: VW, h: VH, dpr: DPR }, fps: FPS, rects: {}, seqs: {} };

const browser = await chromium.launch({ executablePath: findChrome(), args: ['--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DPR, acceptDownloads: true, locale: 'fr-FR' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

const real = (ms) => new Promise((r) => setTimeout(r, ms));
const rect = async (sel, key = sel) => {
  const b = await page.locator(sel).first().boundingBox({ timeout: 3000 }).catch(() => null);
  if (!b) console.warn('no rect for', sel);
  if (b) meta.rects[key] = b;
  return b;
};
async function still(name) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log('still', name);
}
// Frame sequence: advance the page's fake clock one frame, screenshot, repeat.
async function seq(name, seconds, between) {
  const dir = path.join(OUT, name);
  fs.mkdirSync(dir, { recursive: true });
  const n = Math.round(seconds * FPS);
  for (let i = 0; i < n; i++) {
    if (between) await between(i);
    await page.clock.runFor(1000 / FPS);
    await page.screenshot({ path: path.join(dir, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
  }
  meta.seqs[name] = n;
  console.log('seq', name, n);
}
// click like a person, then park the pointer on the empty toolbar so no tooltip stays open
async function click(sel) {
  await page.click(sel);
  await page.mouse.move(1000, 8);
}
// let async work (image decode, toBlob) settle in real time while the clock ticks
async function settle(ms = 600) {
  for (let i = 0; i < 6; i++) {
    await page.clock.runFor(ms / 6);
    await real(ms / 6);
  }
}

// the "Glisse pour déplacer… OK" tip is a first-use hint: mark it as seen so it never covers the stage
await ctx.addInitScript(() => localStorage.setItem('vitrine:hint-manip', '1'));

// ---------- 1. the file we drop later: the app's own built-in example, as a PNG ----------
{
  const p = await ctx.newPage();
  await p.goto(URL);
  await p.waitForSelector('[data-testid=stage-canvas]');
  const data = await p.evaluate(async () => {
    const { drawSample } = await import('/src/render/sample.ts');
    return drawSample().toDataURL('image/png');
  });
  fs.writeFileSync(path.join(OUT, 'drop-file.png'), Buffer.from(data.split(',')[1], 'base64'));
  await p.close();
}

// ---------- 2. fresh app (built-in example), fake clock for smooth sequences ----------
await page.clock.install();
await page.goto(URL);
await page.waitForSelector('[data-testid=stage-canvas]');
await settle(1500);
await still('01-open');
await rect('[data-testid=stage-frame]', 'stage');
await rect('.panel[data-side=left], aside:first-of-type', 'left');

// drag a file over the window: the app's own veil appears
const b64 = fs.readFileSync(path.join(OUT, 'drop-file.png')).toString('base64');
const dt = await page.evaluateHandle(async (data) => {
  const bin = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const file = new File([bin], 'atelier.png', { type: 'image/png' });
  const d = new DataTransfer();
  d.items.add(file);
  return d;
}, b64);
await page.dispatchEvent('body', 'dragenter', { dataTransfer: dt });
await page.dispatchEvent('body', 'dragover', { dataTransfer: dt });
await settle(300);
await still('02-dragging');
await page.dispatchEvent('body', 'drop', { dataTransfer: dt });
await settle(1200);
await seq('03-dropped', 1.0);
await still('03-dropped');
await rect('[data-testid=stage-frame]', 'stage');

// ---------- 3. scenes, animated ----------
await click('[data-testid=mode-play]');
await settle(300);
const scenes = [['paysage', 2.0], ['affiche', 2.0], ['spectaculaire', 2.0], ['arc', 2.0], ['flottante', 2.0]];
for (const [id, s] of scenes) {
  await click(`[data-scene="${id}"]`);
  await rect(`[data-scene="${id}"]`, `scene-${id}`);
  await settle(400);
  await seq(`10-scene-${id}`, s);
}
await rect('[data-testid=stage-frame]', 'stage');

// ---------- 4. formats ----------
await click('[data-network-filter="instagram"]');
await settle(300);
await click('[data-format="instagram-portrait"]');
await rect('[data-format="instagram-portrait"]', 'fmt-instagram-portrait');
await settle(500);
await seq('20-fmt-instagram-portrait', 1.6);
await rect('[data-testid=stage-frame]', 'stage-instagram-portrait');
await click('[data-network-filter="linkedin"]');
await settle(300);
await click('[data-format="linkedin-square"]');
await rect('[data-format="linkedin-square"]', 'fmt-linkedin-square');
await settle(500);
await seq('21-fmt-linkedin-square', 1.6);
await rect('[data-testid=stage-frame]', 'stage-linkedin-square');
await click('[data-network-filter="x"]');
await settle(300);
await click('[data-format="x-split-3"]');
await rect('[data-format="x-split-3"]', 'fmt-x-split-3');
await settle(500);
await seq('22-fmt-x-split-3', 2.4);
await rect('[data-testid=stage-frame]', 'stage-x-split-3');
await rect('[data-testid=stage-canvas]', 'canvas-x-split-3');

// ---------- 5. caption, typed for real, then the feed preview ----------
await page.locator('[data-testid=caption]').scrollIntoViewIfNeeded();
await settle(300);
await click('[data-testid=caption]');
await rect('[data-testid=caption]', 'caption');
await rect('[data-testid=count-x]', 'count-x');
const CAPTION = 'Nouvelle version d’Atelier : le tableau de bord de ton équipe, plus clair et plus rapide. Dis-nous ce que tu en penses !';
let typed = 0;
await seq('30-caption', CAPTION.length / 2 / FPS + 0.8, async () => {
  if (typed < CAPTION.length) {
    const chunk = CAPTION.slice(typed, typed + 2);
    typed += chunk.length;
    await page.keyboard.type(chunk);
  }
});
await still('30-caption');
await rect('[data-testid=caption]', 'caption');
await rect('[data-testid=count-x]', 'count-x');
await click('[data-testid=view-feed]');
await settle(1500);
await seq('31-feed', 1.2);
await still('31-feed');
await rect('[data-testid=feed-view]', 'feed');
await rect('.feed-host', 'feed-post');

// ---------- 6. export ----------
await click('[data-testid=view-feed]');
await settle(800);
await page.locator('[data-testid=export-zip]').scrollIntoViewIfNeeded();
await settle(300);
await still('40-export');
await rect('[data-testid=export-one]', 'export-one');
await rect('[data-testid=export-zip]', 'export-zip');
const dl = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
await click('[data-testid=export-zip]');
await seq('41-exporting', 0.5);
for (let i = 0; i < 20 && !(await page.locator('[data-testid^=toast-]').count()); i++) await settle(300);
await seq('42-exported', 1.0);
await still('42-exported');
await rect('[data-testid^=toast-]', 'toast');
const d = await dl;
if (d) {
  meta.download = d.suggestedFilename();
  const p = path.join(OUT, 'export-' + d.suggestedFilename());
  await d.saveAs(p);
  meta.downloadBytes = fs.statSync(p).size;
  console.log('download', meta.download, meta.downloadBytes);
}

// ---------- 7. agent mode ----------
await settle(4000); // let the toast leave
await click('[data-testid=agent-button]');
await settle(600);
await still('50-agent');
await rect('[data-testid=agent-button]', 'agent-button');
await rect('[data-testid=agent-popover]', 'agent-popover');
meta.agentHasBridge = await page.evaluate(() => typeof window.vitrine === 'object' && typeof window.vitrine.help === 'function');

fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 2));
await browser.close();
console.log('captures ->', OUT);
