// Shared helpers for the site visuals (stills.mjs, hero.mjs): headless Chromium on the
// REAL app, the manipulation hint already dismissed, and image encoding done by the
// browser itself (canvas → JPEG / WebP), so no extra native tool is needed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

export function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
  for (const d of dirs) {
    const p = path.join(base, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell');
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

export const real = (ms) => new Promise((r) => setTimeout(r, ms));

/** Opens the app (built-in example), hint dismissed, French locale. */
export async function openApp(url, { width = 1600, height = 1000, dpr = 1, clock = false, browser } = {}) {
  const b = browser ?? (await chromium.launch({ executablePath: findChrome(), args: ['--enable-unsafe-swiftshader'] }));
  const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, locale: 'fr-FR', acceptDownloads: true });
  // the "Glisse pour déplacer… OK" tip is a first-use hint: mark it as seen
  await ctx.addInitScript(() => localStorage.setItem('vitrine:hint-manip', '1'));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  if (clock) await page.clock.install();
  await page.goto(url);
  await page.waitForSelector('[data-testid=stage-canvas]');
  await page.waitForFunction(() => typeof window.vitrine === 'object');
  return { browser: b, ctx, page };
}

/**
 * Re-encodes data URLs (or a list of them, laid side by side) in the page:
 * fit into w×h (cover when both given), output JPEG or WebP. Returns a Buffer.
 */
export async function encode(page, sources, { w, h, type = 'image/jpeg', quality = 0.86, gap = 0, bg = '#ffffff' }) {
  const data = await page.evaluate(
    async ({ sources, w, h, type, quality, gap, bg }) => {
      const imgs = await Promise.all(
        sources.map(
          (s) =>
            new Promise((res, rej) => {
              const i = new Image();
              i.onload = () => res(i);
              i.onerror = rej;
              i.src = s;
            }),
        ),
      );
      const totalW = imgs.reduce((a, i) => a + i.naturalWidth, 0) + gap * (imgs.length - 1);
      const srcH = imgs[0].naturalHeight;
      let W = w, H = h;
      if (!W && !H) { W = totalW; H = srcH; }
      else if (!H) H = Math.round((W * srcH) / totalW);
      else if (!W) W = Math.round((H * totalW) / srcH);
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      const s = Math.max(W / totalW, H / srcH);
      const ox = (W - totalW * s) / 2, oy = (H - srcH * s) / 2;
      let x = 0;
      for (const i of imgs) {
        g.drawImage(i, ox + x * s, oy, i.naturalWidth * s, i.naturalHeight * s);
        x += i.naturalWidth + gap;
      }
      return c.toDataURL(type, quality);
    },
    { sources: Array.isArray(sources) ? sources : [sources], w, h, type, quality, gap, bg },
  );
  return Buffer.from(data.split(',')[1], 'base64');
}

export function write(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  console.log(String(buf.length).padStart(9), path.relative(process.cwd(), file));
}

/** Calls a window.vitrine tool. */
export const tool = (page, name, input = {}) => page.evaluate(([n, i]) => window.vitrine[n](i), [name, input]);
