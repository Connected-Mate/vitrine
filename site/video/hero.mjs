#!/usr/bin/env node
// Hero loop of the REAL app for the site header (headless, fake clock = smooth 30 fps):
//   node hero.mjs [--url http://127.0.0.1:4882/] [--frames <dir>]
// 12 s = one background loop (LOOP_SECONDS), and the last state is the first one, so it
// loops without a seam: scene Flottante → Paysage, format X → LinkedIn → Instagram, the
// feed preview, then back. Clicks are real DOM clicks; the pointer is a drawn overlay
// moved along eased paths (no OS cursor in headless screenshots, and no hover tooltips).
// Writes ../docs/assets/hero-{fr,en}.mp4 (1920×1200), hero-{fr,en}-m.mp4 (720×800 crop),
// posters hero-{fr,en}.jpg and -m.jpg. The app UI is French only: FR and EN are the same cut.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ffmpeg from 'ffmpeg-static';
import { openApp, real } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.resolve(HERE, '../docs/assets');
const MIRROR = path.resolve(HERE, '../assets');
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const URL = arg('url', 'http://127.0.0.1:4882/');
const FRAMES = arg('frames') ?? fs.mkdtempSync(path.join(os.tmpdir(), 'vitrine-hero-'));
const FPS = 30, SECONDS = 12, N = FPS * SECONDS;
const VW = 1600, VH = 1000, DPR = 1.2;

const ff = (args) => {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg failed');
};

const { browser, page } = await openApp(URL, { width: VW, height: VH, dpr: DPR, clock: true });
const settle = async (ms = 800) => {
  for (let i = 0; i < 8; i++) {
    await page.clock.runFor(ms / 8);
    await real(ms / 8);
  }
};
// start state: Flottante, X 16:9, animated background, visual view
await page.evaluate(() => window.vitrine.set_format({ format: 'x-single', select_only: true }));
await page.evaluate(() => window.vitrine.set_scene({ scene: 'flottante' }));
await page.evaluate(() => window.vitrine.set_text({ caption: 'Nouvelle version d’Atelier : le tableau de bord de ton équipe, plus clair et plus rapide.' }));
// the feed preview in its light theme (the site is light): set once, before recording
await page.click('[data-testid=view-feed]');
await settle(300);
await page.click('[data-testid=feed-theme]');
await settle(300);
await page.click('[data-testid=view-feed]');
await page.click('[data-testid=mode-play]');
await page.evaluate(() => document.activeElement?.blur());
await page.mouse.move(VW - 1, VH - 1);
await settle(1500);

// the pointer overlay
await page.evaluate(() => {
  const d = document.createElement('div');
  d.id = '__hero-cursor';
  d.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:28px;z-index:2147483647;pointer-events:none;will-change:transform;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.35))';
  d.innerHTML = '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 1.5v21.2l5.3-5.1 3.4 8 3.6-1.5-3.4-7.8h7.4z" fill="#141416" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  document.body.appendChild(d);
});
const center = async (sel) => {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error('not found: ' + sel);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

// timeline: [time of the click, selector]; the pointer travels 0.75 s before each click
const REST = { x: 800, y: 900 };
const steps = [
  [1.3, '[data-scene="paysage"]'],
  [3.0, '[data-network-filter="linkedin"]'],
  [3.8, '[data-format="linkedin-landscape"]'],
  [5.1, '[data-network-filter="instagram"]'],
  [5.9, '[data-format="instagram-square"]'],
  [7.2, '[data-testid=view-feed]'],
  [9.6, '[data-testid=view-feed]'],
  [10.3, '[data-network-filter="x"]'],
  [10.9, '[data-format="x-single"]'],
  [11.45, '[data-scene="flottante"]'],
];
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
let from = REST, to = REST, t0 = 0, t1 = 0, k = 0;
fs.mkdirSync(FRAMES, { recursive: true });
for (let i = 0; i < N; i++) {
  const t = i / FPS;
  // aim at the next target as its travel starts (positions read live: layouts move)
  if (k < steps.length && t >= Math.max(t1, steps[k][0] - 0.75) && to !== null && t1 <= t) {
    const tgt = await center(steps[k][1]);
    from = to;
    to = { ...tgt, sel: steps[k][1], at: steps[k][0] };
    t0 = t;
    t1 = steps[k][0];
  }
  const u = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1;
  // last travel ends back at rest; after the final click, glide home for a seamless loop
  let p = { x: from.x + (to.x - from.x) * ease(u), y: from.y + (to.y - from.y) * ease(u) };
  const lastAt = steps[steps.length - 1][0];
  if (k >= steps.length && t > lastAt) {
    const v = ease(Math.min(1, (t - lastAt) / (SECONDS - lastAt)));
    p = { x: to.x + (REST.x - to.x) * v, y: to.y + (REST.y - to.y) * v };
  }
  await page.evaluate(([x, y, pressed]) => {
    const c = document.getElementById('__hero-cursor');
    c.style.transform = `translate(${x - 2}px, ${y - 1}px) scale(${pressed ? 0.88 : 1})`;
  }, [p.x, p.y, k < steps.length && Math.abs(t - steps[k][0]) < 0.07]);
  if (k < steps.length && t >= steps[k][0]) {
    await page.evaluate((sel) => document.querySelector(sel).click(), steps[k][1]);
    k++;
  }
  await page.clock.runFor(1000 / FPS);
  await real(16); // let React commit and the canvas repaint
  await page.screenshot({ path: path.join(FRAMES, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 94 });
}
await browser.close();
console.log('frames ->', FRAMES);

// encode: desktop 1920×1200, mobile crop around the stage, toolbars left out (1016×880 css → 720×624)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrine-hero-enc-'));
const src = ['-framerate', String(FPS), '-i', path.join(FRAMES, '%04d.jpg')];
const enc = (vf, bitrate, out) => {
  const log = path.join(tmp, path.basename(out));
  const common = ['-vf', vf, '-c:v', 'libx264', '-preset', 'veryslow', '-b:v', bitrate, '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-an'];
  ff([...src, ...common, '-pass', '1', '-passlogfile', log, '-f', 'mp4', '/dev/null']);
  ff([...src, ...common, '-pass', '2', '-passlogfile', log, '-movflags', '+faststart', out]);
};
const mobile = `crop=${Math.round(1016 * DPR)}:${880 * DPR}:${272 * DPR}:${76 * DPR},scale=720:624:flags=lanczos,setsar=1`;
enc('scale=1920:1200,setsar=1', '1150k', path.join(tmp, 'hero.mp4'));
enc(mobile, '400k', path.join(tmp, 'hero-m.mp4'));
// posters: the first frame (the loop starts and ends on it)
ff(['-i', path.join(FRAMES, '0000.jpg'), '-q:v', '4', path.join(tmp, 'hero.jpg')]);
ff(['-i', path.join(FRAMES, '0000.jpg'), '-vf', mobile, '-q:v', '4', path.join(tmp, 'hero-m.jpg')]);
for (const dir of [ASSETS, MIRROR]) {
  for (const l of ['fr', 'en']) {
    for (const [a, b] of [['hero.mp4', `hero-${l}.mp4`], ['hero-m.mp4', `hero-${l}-m.mp4`], ['hero.jpg', `hero-${l}.jpg`], ['hero-m.jpg', `hero-${l}-m.jpg`]]) {
      fs.copyFileSync(path.join(tmp, a), path.join(dir, b));
      console.log(String(fs.statSync(path.join(dir, b)).size).padStart(9), path.relative(process.cwd(), path.join(dir, b)));
    }
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
// frames are temporary unless a folder was asked for
if (!arg('frames')) fs.rmSync(FRAMES, { recursive: true, force: true });
