#!/usr/bin/env node
// Vitrine promo film, composed headless with Skia (@napi-rs/canvas) and piped as raw
// frames into ffmpeg-static. No browser renders the film: the app pictures are the
// real captures made by capture.mjs (captures/), the type is Geist (OFL, from the
// app's own dependency), the colours are the app's (#f5f5f5, white, #141416, #ff5a3c).
//
//   node render.mjs --lang fr                       -> renders/vitrine-fr-16x9.mp4 (master)
//   node render.mjs --lang en --still 5,12.5        -> renders/still-en-5.00.png …
//   node render.mjs --lang fr --still 20 --jpg      -> JPEG still
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage, GlobalFonts, Path2D } from '@napi-rs/canvas';
import ffmpeg from 'ffmpeg-static';
import { COPY } from './copy.mjs';
import { BEATS as B, DURATION } from './beats.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CAP = path.join(HERE, 'captures');
const OUT = path.join(HERE, 'renders');
const FPS = 30, W = 1920, H = 1080;

const args = {};
process.argv.slice(2).forEach((a, i, all) => {
  if (a.startsWith('--')) args[a.slice(2)] = all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true;
});
const LANG = args.lang || 'fr';
const T = COPY[LANG];
if (!T) throw new Error(`unknown --lang ${LANG}`);

// ---------- fonts: Geist from the app's own dependency ----------
// the app's own copy of Geist (repo root node_modules, installed by `npm ci` at the root)
const geist = path.resolve(HERE, '../../node_modules/geist/dist/fonts/geist-sans');
if (!fs.existsSync(geist)) throw new Error('Geist not found: run `npm ci` at the repo root first');
GlobalFonts.registerFromPath(path.join(geist, 'Geist-Regular.ttf'), 'Geist');
GlobalFonts.registerFromPath(path.join(geist, 'Geist-Medium.ttf'), 'Geist');
GlobalFonts.registerFromPath(path.join(geist, 'Geist-SemiBold.ttf'), 'Geist');
const geistMono = path.join(geist, '../geist-mono');
GlobalFonts.registerFromPath(path.join(geistMono, 'GeistMono-Regular.ttf'), 'Geist Mono');

// ---------- palette (src/styles.css + public/favicon.svg) ----------
const C = { page: '#f5f5f5', panel: '#ffffff', ink: '#141416', muted: '#6b6b70', line: 'rgba(20,20,22,0.08)', accent: '#ff5a3c' };

// ---------- easing ----------
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x, d = dx(t);
      if (Math.abs(e) < 1e-6 || Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return sy(Math.min(1, Math.max(0, t)));
  };
}
const ease = { out: bezier(0.22, 1, 0.36, 1), inOut: bezier(0.65, 0, 0.35, 1), in: bezier(0.5, 0, 0.75, 0) };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, p) => a + (b - a) * p;
const prog = (t, a, b, fn = ease.out) => fn(clamp((t - a) / (b - a)));

// ---------- captures ----------
const META = JSON.parse(fs.readFileSync(path.join(CAP, 'meta.json'), 'utf8'));
const DPR = META.viewport.dpr, VW = META.viewport.w, VH = META.viewport.h;
const R = Object.fromEntries(Object.entries(META.rects).map(([k, r]) => [k, { x: r.x, y: r.y, w: r.width, h: r.height }]));
const cache = new Map();
async function img(name) {
  if (cache.has(name)) return cache.get(name);
  const im = await loadImage(path.join(CAP, name));
  cache.set(name, im);
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  return im;
}
const frameOf = (seq, i) => `${seq}/${String(clamp(Math.floor(i), 0, META.seqs[seq] - 1)).padStart(4, '0')}.jpg`;
// frame of a sequence played from t0 at real speed (holds the last frame)
const seqAt = (seq, t, t0) => frameOf(seq, (t - t0) * FPS);

// ---------- the screen card: the app, in a white rounded window ----------
const CARD = { w: 1312, h: 820, x: (W - 1312) / 2, y: 214, r: 26 };
const FULL = { x: 0, y: 0, w: VW };
// camera = part of the app (CSS px) shown in the card; aspect fixed to the viewport's
function camOn(r, pad = 40, minW = 560) {
  let w = Math.max(minW, r.w + pad * 2, (r.h + pad * 2) * (VW / VH));
  w = Math.min(w, VW);
  const h = w * (VH / VW);
  const x = clamp(r.x + r.w / 2 - w / 2, 0, VW - w);
  const y = clamp(r.y + r.h / 2 - h / 2, 0, VH - h);
  return { x, y, w };
}
const camLerp = (a, b, p) => ({ x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p), w: lerp(a.w, b.w, p) });

function rrect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCard(ctx, im, cam, { o = 1, rise = 0, blur = 0, veil = 0 } = {}) {
  if (o <= 0) return;
  const k = CARD.w / cam.w; // card px per CSS px
  ctx.save();
  ctx.globalAlpha = o;
  const y = CARD.y + rise;
  ctx.shadowColor = 'rgba(20,20,22,0.10)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 18;
  rrect(ctx, CARD.x, y, CARD.w, CARD.h, CARD.r);
  ctx.fillStyle = C.panel;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  if (blur) ctx.filter = `blur(${blur}px)`;
  ctx.drawImage(im, cam.x * DPR, cam.y * DPR, cam.w * DPR, cam.w * (VH / VW) * DPR, CARD.x, y, CARD.w, CARD.h);
  ctx.filter = 'none';
  if (veil) {
    ctx.fillStyle = `rgba(245,245,245,${veil})`;
    ctx.fillRect(CARD.x, y, CARD.w, CARD.h);
  }
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = o;
  rrect(ctx, CARD.x + 0.5, y + 0.5, CARD.w - 1, CARD.h - 1, CARD.r);
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
  return k;
}
// CSS rect of the app -> frame coords under a camera
function toFrame(r, cam) {
  const k = CARD.w / cam.w;
  return { x: CARD.x + (r.x - cam.x) * k, y: CARD.y + (r.y - cam.y) * k, w: r.w * k, h: r.h * k };
}
// accent ring where a click happens (a tap, not a fake cursor)
function tap(ctx, r, cam, t, t0) {
  const p = clamp((t - t0) / 0.7);
  if (p <= 0 || p >= 1 || !r) return;
  const f = toFrame(r, cam);
  ctx.save();
  ctx.globalAlpha = (1 - p) * 0.95;
  ctx.strokeStyle = C.accent;
  ctx.lineWidth = 4;
  const g = 6 + ease.out(p) * 14;
  rrect(ctx, f.x - g, f.y - g, f.w + g * 2, f.h + g * 2, 14 + g);
  ctx.stroke();
  ctx.restore();
}

// ---------- text ----------
function line(ctx, str, x, y, { size = 58, weight = 600, color = C.ink, align = 'center', o = 1, rise = 0, track = -0.025, family = 'Geist' } = {}) {
  if (o <= 0.001) return;
  ctx.save();
  ctx.globalAlpha = o;
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.letterSpacing = `${track * size}px`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y + rise);
  ctx.restore();
}
// headline over the card: fades/rises in at a, leaves at z
function headline(ctx, t, a, z, str, note) {
  const p = prog(t, a, a + 0.6);
  const q = prog(t, z - 0.35, z, ease.in);
  const o = p * (1 - q);
  line(ctx, str, W / 2, 128, { size: 58, o, rise: (1 - p) * 18 - q * 10 });
  if (note) {
    const p2 = prog(t, a + 0.15, a + 0.75);
    line(ctx, note, W / 2, 180, { size: 28, weight: 400, color: C.muted, o: p2 * (1 - q), rise: (1 - p2) * 14, track: -0.01 });
  }
}

// ---------- the icon (public/favicon.svg, redrawn as vector) ----------
const ICON_A = new Path2D('M8 21 14 9h10l-6 12z');
const ICON_B = new Path2D('M8 21h10l-1.6 3.2H6.4z');
function icon(ctx, cx, cy, size, o = 1) {
  if (o <= 0) return;
  ctx.save();
  ctx.globalAlpha = o;
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 32, size / 32);
  ctx.shadowColor = 'rgba(20,20,22,0.18)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  rrect(ctx, 0, 0, 32, 32, 8);
  ctx.fillStyle = C.ink;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = C.page;
  ctx.fill(ICON_A);
  ctx.fillStyle = C.accent;
  ctx.fill(ICON_B);
  ctx.restore();
}
function chip(ctx, str, cx, cy, o, { size = 30, dark = false } = {}) {
  if (o <= 0) return;
  ctx.save();
  ctx.globalAlpha = o;
  ctx.font = `500 ${size}px Geist`;
  ctx.letterSpacing = `${-0.01 * size}px`;
  const w = ctx.measureText(str).width + size * 1.3;
  const h = size * 2;
  rrect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.fillStyle = dark ? C.ink : C.panel;
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.stroke();
  ctx.fillStyle = dark ? '#fff' : C.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, cx, cy + 1);
  ctx.restore();
  return w;
}
function chipRow(ctx, items, cy, t, a, z, opts) {
  ctx.save();
  ctx.font = `500 ${(opts && opts.size) || 30}px Geist`;
  const size = (opts && opts.size) || 30;
  const ws = items.map((s) => ctx.measureText(s).width + size * 1.3);
  ctx.restore();
  const gap = 16;
  let x = W / 2 - (ws.reduce((s, w) => s + w, 0) + gap * (items.length - 1)) / 2;
  items.forEach((s, i) => {
    const p = prog(t, a + i * 0.12, a + i * 0.12 + 0.6);
    const q = prog(t, z - 0.35, z, ease.in);
    chip(ctx, s, x + ws[i] / 2, cy + (1 - p) * 16, p * (1 - q), opts);
    x += ws[i] + gap;
  });
}

// ---------- beats ----------
const scenes = ['paysage', 'affiche', 'spectaculaire', 'arc', 'flottante'];
const camScenes = camOn({ x: 8, y: 330, w: 1272, h: 660 }, 8, 1290);

async function frame(ctx, t) {
  ctx.fillStyle = C.page;
  ctx.fillRect(0, 0, W, H);

  // 1. promise: icon, name, headline
  if (t < B.drop.a + 0.2) {
    const q = prog(t, B.intro.z - 0.4, B.intro.z, ease.in);
    const pi = prog(t, 0.1, 0.9);
    icon(ctx, W / 2, 380 - q * 30, 150 * (0.86 + 0.14 * pi), pi * (1 - q));
    line(ctx, T.name, W / 2, 560, { size: 92, o: prog(t, 0.35, 1.0) * (1 - q), rise: (1 - prog(t, 0.35, 1.0)) * 20 - q * 30, track: -0.04 });
    line(ctx, T.promise, W / 2, 660, { size: 52, weight: 500, o: prog(t, 0.9, 1.6) * (1 - q), rise: (1 - prog(t, 0.9, 1.6)) * 18 - q * 30 });
    line(ctx, T.tagline, W / 2, 720, { size: 30, weight: 400, color: C.muted, o: prog(t, 1.3, 2.0) * (1 - q), rise: -q * 30, track: -0.01 });
  }

  // 2. drop: the card rises with the app open (built-in example), a capture flies in
  if (t >= B.drop.a && t < B.scenes.a + 0.5) {
    const p = prog(t, B.drop.a, B.drop.a + 0.8);
    let im = await img('01-open.png');
    if (t >= B.drop.over) im = await img('02-dragging.png');
    if (t >= B.drop.dropAt) im = await img(seqAt('03-dropped', t, B.drop.dropAt));
    let cam = FULL;
    const stage = R.stage;
    // zoom on the staged visual, then open out to the scene tiles
    if (t >= B.staged.a) cam = camLerp(FULL, camOn(stage, 30), prog(t, B.staged.a, B.staged.a + 1.1, ease.inOut));
    if (t >= B.staged.z - 0.6) cam = camLerp(camOn(stage, 30), camScenes, prog(t, B.staged.z - 0.6, B.staged.z + 0.5, ease.inOut));
    if (t >= B.scenes.a) im = await img(seqAt(`10-scene-${scenes[0]}`, t, B.scenes.a));
    drawCard(ctx, im, cam, { o: p, rise: (1 - p) * 60 });
    headline(ctx, t, B.drop.a + 0.3, B.drop.z, T.drop, T.dropNote);
    headline(ctx, t, B.staged.a, B.staged.z, T.staged);
    // the dropped file: the app's own built-in example, saved by capture.mjs
    if (t >= B.drop.fly && t < B.drop.dropAt + 0.35) {
      const shot = await img('drop-file.png');
      const pf = prog(t, B.drop.fly, B.drop.dropAt, ease.inOut);
      const pd = prog(t, B.drop.dropAt, B.drop.dropAt + 0.35, ease.in);
      const w = lerp(380, 300, pf) * (1 - pd * 0.4);
      const h = w * (shot.height / shot.width);
      const cx = lerp(W + 260, W / 2 + 60, pf), cy = lerp(H - 60, CARD.y + CARD.h / 2 + 200, pf) + pd * 10;
      ctx.save();
      ctx.globalAlpha = 1 - pd;
      ctx.translate(cx, cy);
      ctx.rotate(lerp(0.12, -0.04, pf));
      ctx.shadowColor = 'rgba(20,20,22,0.28)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 16;
      rrect(ctx, -w / 2, -h / 2, w, h, 12);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.clip();
      ctx.drawImage(shot, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  // 3. scenes, animated, one click each
  if (t >= B.scenes.a && t < B.formats.a) {
    const step = (B.scenes.z - B.scenes.a) / scenes.length;
    const i = clamp(Math.floor((t - B.scenes.a) / step), 0, scenes.length - 1);
    const t0 = B.scenes.a + i * step;
    const im = await img(seqAt(`10-scene-${scenes[i]}`, t, t0));
    let cam = camScenes;
    if (t > B.formats.a - 0.6) cam = camLerp(camScenes, FULL, prog(t, B.formats.a - 0.6, B.formats.a, ease.inOut));
    drawCard(ctx, im, cam);
    for (let j = 0; j < scenes.length; j++) tap(ctx, R[`scene-${scenes[j]}`], cam, t, B.scenes.a + j * step - 0.15);
    headline(ctx, t, B.scenes.a, B.scenes.z, T.scenes);
  }

  // 4. formats: 4:5, LinkedIn square, X in 3
  if (t >= B.formats.a && t < B.split.a + 0.4) {
    const f = B.formats;
    let im, key;
    if (t < f.li) { im = await img(seqAt('20-fmt-instagram-portrait', t, f.a)); key = 'fmt-instagram-portrait'; }
    else if (t < f.x3) { im = await img(seqAt('21-fmt-linkedin-square', t, f.li)); key = 'fmt-linkedin-square'; }
    else { im = await img(seqAt('22-fmt-x-split-3', t, f.x3)); key = 'fmt-x-split-3'; }
    const o = 1 - prog(t, B.split.a, B.split.a + 0.4, ease.in);
    drawCard(ctx, im, FULL, { o });
    tap(ctx, R['fmt-instagram-portrait'], FULL, t, f.a - 0.1);
    tap(ctx, R['fmt-linkedin-square'], FULL, t, f.li - 0.1);
    tap(ctx, R['fmt-x-split-3'], FULL, t, f.x3 - 0.1);
    const names = T.formatNames;
    const idx = t < f.li ? 0 : t < f.x3 ? 1 : 2;
    const ta = [f.a, f.li, f.x3][idx];
    headline(ctx, t, f.a, f.x3 + 1.6, T.formats);
    // format name as a dark chip under the headline
    const pc = prog(t, ta, ta + 0.4), qc = prog(t, f.x3 + 1.3, f.x3 + 1.6, ease.in);
    chip(ctx, names[idx], W / 2, 178, pc * (1 - (idx === 2 ? qc : 0)) * (t < f.a + 0.15 ? 0 : 1), { size: 24, dark: true });
    headline(ctx, t, f.x3 + 1.6, B.split.a + 0.4, T.split);
  }

  // 5. the split read as one: the 3 real slides of the stage, pulled apart then joined
  if (t >= B.split.a && t < B.split.z) {
    const last = await img(frameOf('22-fmt-x-split-3', META.seqs['22-fmt-x-split-3'] - 1));
    const r = R['canvas-x-split-3'];
    const sw = r.w * DPR, sh = r.h * DPR;
    const p = prog(t, B.split.a, B.split.a + 0.6);
    const apart = prog(t, B.split.a + 0.5, B.split.a + 1.2, ease.inOut) * (1 - prog(t, B.split.z - 1.3, B.split.z - 0.6, ease.inOut));
    const q = prog(t, B.split.z - 0.35, B.split.z, ease.in);
    const tw = 1560, th = tw * (sh / sw);
    const gap = apart * 36;
    const x0 = (W - tw - gap * 2) / 2, y0 = 300 + (1 - p) * 30;
    for (let i = 0; i < 3; i++) {
      const x = x0 + i * (tw / 3 + gap);
      ctx.save();
      ctx.globalAlpha = p * (1 - q);
      ctx.shadowColor = 'rgba(20,20,22,0.14)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 14;
      const rr = 10 + apart * 10;
      rrect(ctx, x, y0, tw / 3, th, rr);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.clip();
      ctx.drawImage(last, r.x * DPR + (i * sw) / 3, r.y * DPR, sw / 3, sh, x, y0, tw / 3, th);
      ctx.restore();
      line(ctx, `${i + 1} / 3`, x + tw / 6, y0 + th + 54, { size: 26, weight: 500, color: C.muted, o: apart * (1 - q), track: 0 });
    }
    headline(ctx, t, B.split.a - 0.4, B.split.z, T.split);
  }

  // 6. caption typed for real, counters live; then the feed
  if (t >= B.caption.a && t < B.feed.z + 0.3) {
    const capCam = camOn({ x: R.caption.x - 30, y: R.caption.y - 260, w: R.caption.w + 60, h: R.caption.h + 330 }, 20, 760);
    const p = prog(t, B.caption.a, B.caption.a + 0.5);
    if (t < B.feed.a) {
      const im = await img(seqAt('30-caption', t, B.caption.a + 0.4));
      const cam = camLerp(FULL, capCam, prog(t, B.caption.a, B.caption.a + 0.9, ease.inOut));
      drawCard(ctx, im, cam, { o: p, rise: (1 - p) * 30 });
      headline(ctx, t, B.caption.a, B.caption.z, T.caption);
    } else {
      const im = await img(seqAt('31-feed', t, B.feed.a));
      const fp = R['feed-post'] || R.feed;
      const feedCam = camOn(fp, 40, 900);
      const cam = camLerp(capCam, feedCam, prog(t, B.feed.a, B.feed.a + 0.9, ease.inOut));
      drawCard(ctx, im, cam, { o: 1 - prog(t, B.feed.z - 0.1, B.feed.z + 0.3, ease.in) });
      headline(ctx, t, B.feed.a, B.feed.z, T.feed);
    }
  }

  // 7. export
  if (t >= B.export.a && t < B.private.a + 0.6) {
    const ex = B.export;
    const zone = { x: R['export-one'].x - 20, y: R['export-one'].y - 380, w: R['export-one'].w + 40, h: 460 };
    const cam = camOn(zone, 30, 820);
    let im = await img('40-export.png');
    if (t >= ex.click) im = await img(seqAt('41-exporting', t, ex.click));
    if (t >= ex.click + 0.5) im = await img(seqAt('42-exported', t, ex.click + 0.5));
    const p = prog(t, ex.a, ex.a + 0.5);
    const camT = camLerp(FULL, cam, prog(t, ex.a + 0.1, ex.a + 1.0, ease.inOut));
    // card blurs and veils to become the backdrop of the privacy line
    const bp = prog(t, B.private.a - 0.2, B.private.a + 0.5, ease.inOut);
    drawCard(ctx, im, camLerp(camT, FULL, bp), { o: p, rise: (1 - p) * 30, blur: bp * 14, veil: bp * 0.72 });
    tap(ctx, R['export-zip'], camT, t, ex.click - 0.1);
    // toast sits at the bottom of the viewport: show it when it is out of the camera
    headline(ctx, t, ex.a, ex.z, T.export, T.exportNote);
  }

  // 8. privacy
  if (t >= B.private.a && t < B.agent.a + 0.6) {
    const pz = B.private;
    const ob = 1 - prog(t, B.agent.a - 0.1, B.agent.a + 0.4, ease.in);
    if (t >= pz.a + 0.5) drawCard(ctx, await img('42-exported.png'), FULL, { o: ob, blur: 14, veil: 0.72 });
    const p = prog(t, pz.a + 0.2, pz.a + 0.9);
    const q = prog(t, pz.z - 0.35, pz.z, ease.in);
    line(ctx, T.private, W / 2, 600, { size: 84, o: p * (1 - q), rise: (1 - p) * 24 - q * 14, track: -0.035 });
    chipRow(ctx, T.chips, 720, t, pz.a + 0.6, pz.z, { size: 30 });
  }

  // 9. agent mode: the real popover
  if (t >= B.agent.a && t < B.end.a + 0.4) {
    const ag = B.agent;
    const pop = R['agent-popover'];
    const cam = camOn({ x: pop.x - 20, y: R['agent-button'].y - 10, w: pop.w + 40, h: pop.y + pop.h - R['agent-button'].y + 30 }, 30, 820);
    const p = prog(t, ag.a, ag.a + 0.6);
    const q = prog(t, B.end.a - 0.2, B.end.a + 0.3, ease.in);
    drawCard(ctx, await img('50-agent.png'), camLerp(FULL, cam, prog(t, ag.a + 0.1, ag.a + 1.0, ease.inOut)), { o: p * (1 - q), rise: (1 - p) * 30 });
    headline(ctx, t, ag.a + 0.1, ag.z, T.agent, T.agentNote);
  }

  // 10. end card
  if (t >= B.end.a) {
    const e = B.end.a;
    const pi = prog(t, e + 0.1, e + 0.8);
    icon(ctx, W / 2, 330, 140 * (0.86 + 0.14 * pi), pi);
    line(ctx, T.name, W / 2, 500, { size: 92, o: prog(t, e + 0.3, e + 0.9), rise: (1 - prog(t, e + 0.3, e + 0.9)) * 18, track: -0.04 });
    line(ctx, T.endLine, W / 2, 590, { size: 44, weight: 500, o: prog(t, e + 0.6, e + 1.2), rise: (1 - prog(t, e + 0.6, e + 1.2)) * 14 });
    const pu = prog(t, e + 1.0, e + 1.6);
    chip(ctx, T.url, W / 2, 700 + (1 - pu) * 14, pu, { size: 32, dark: true });
    line(ctx, T.endChips, W / 2, 810, { size: 28, weight: 400, color: C.muted, o: prog(t, e + 1.3, e + 1.9), track: -0.01 });
  }
}

// ---------- main ----------
fs.mkdirSync(OUT, { recursive: true });
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');

if (args.still != null) {
  for (const t of String(args.still).split(',').map(Number)) {
    await frame(ctx, t);
    const f = path.join(args.out || OUT, `still-${LANG}-${t.toFixed(2)}.${args.jpg ? 'jpg' : 'png'}`);
    fs.writeFileSync(f, args.jpg ? canvas.toBuffer('image/jpeg', Number(args.q || 90)) : canvas.toBuffer('image/png'));
    console.log(f);
  }
} else {
  const file = args.output || path.join(OUT, `vitrine-${LANG}-16x9.mp4`);
  const ff = spawn(ffmpeg, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
    '-movflags', '+faststart', '-metadata', `title=Vitrine (${LANG.toUpperCase()})`, file,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exited ${c}`)))));
  const n1 = Math.round(DURATION * FPS);
  const started = Date.now();
  for (let n = 0; n < n1; n++) {
    await frame(ctx, n / FPS);
    if (!ff.stdin.write(Buffer.from(canvas.data()))) await new Promise((r) => ff.stdin.once('drain', r));
    if (n % 150 === 0) process.stdout.write(`\r${LANG} frame ${n}/${n1}  ${((Date.now() - started) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end();
  await done;
  console.log(`\n${file}`);
}
