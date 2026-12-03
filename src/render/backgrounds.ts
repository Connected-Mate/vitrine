import type { Palette, Style } from '../core/state';
import type { SourceImage } from './card';
import { clamp, css, drawCover, fitCanvas, hexToRgb, lerp, luminance, mix, type RGB } from './util';

/** Every decorative background loops over this many seconds. */
export const LOOP_SECONDS = 12;

export interface BgEnv {
  ctx: CanvasRenderingContext2D;
  /** Output size in pixels. */
  W: number;
  H: number;
  /** Pixels per design unit: the short side is 1000 units. */
  u: number;
  /** Time in seconds. */
  t: number;
  style: Style;
  pal: Palette;
  src: SourceImage | null;
  cache: BgCache;
}

export interface BgCache {
  a: HTMLCanvasElement | null;
  b: HTMLCanvasElement | null;
  c: HTMLCanvasElement | null;
  key: string;
}

export function newBgCache(): BgCache {
  return { a: null, b: null, c: null, key: '' };
}

export interface Tone {
  dark: boolean;
  paper: RGB;
  ink: string;
  muted: string;
}

const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

/** Is the background dark, and which text colours sit well on it. */
export function toneOf(style: Style, pal: Palette): Tone {
  let dark = style.dark;
  let paper = hexToRgb(dark ? pal.night : pal.paper);
  if (style.bg === 'arc') {
    dark = true;
    paper = hexToRgb(pal.night);
  } else if (style.bg === 'mesh') {
    paper = hexToRgb(pal.colors[0]);
    const avg = pal.colors.map(hexToRgb).reduce((s, c) => s + luminance(c), 0) / pal.colors.length;
    dark = avg < 0.62;
  }
  return dark
    ? { dark, paper, ink: '#ffffff', muted: 'rgba(255,255,255,0.66)' }
    : { dark, paper, ink: '#141416', muted: 'rgba(20,20,22,0.56)' };
}

function smooth(ctx: CanvasRenderingContext2D): void {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
}

/** Upscale a tiny buffer in two steps so the result is a soft blur without visible facets. */
function upscaleSoft(env: BgEnv, small: HTMLCanvasElement): void {
  const { ctx, W, H, cache } = env;
  const midW = Math.min(W, small.width * 4);
  const midH = Math.min(H, small.height * 4);
  cache.b = fitCanvas(cache.b, midW, midH);
  const m = cache.b.getContext('2d')!;
  smooth(m);
  m.clearRect(0, 0, midW, midH);
  m.drawImage(small, 0, 0, midW, midH);
  smooth(ctx);
  ctx.drawImage(cache.b, 0, 0, W, H);
}

function phase(t: number): number {
  return ((t % LOOP_SECONDS) / LOOP_SECONDS) * Math.PI * 2;
}

/* ───────────── Points: light sheet with a dot grid and a travelling colour wave ───────────── */

function dots(env: BgEnv): void {
  const { ctx, W, H, u, style, pal } = env;
  const p = phase(env.t);
  const tone = toneOf(style, pal);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, css(mix(tone.paper, tone.dark ? BLACK : WHITE, tone.dark ? 0.25 : 0.55)));
  g.addColorStop(1, css(tone.paper));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const spacing = Math.max(4, lerp(40, 15, style.bgA / 100) * u);
  const r0 = Math.max(0.5, spacing * 0.058);
  const NB = 5;
  const paths = Array.from({ length: NB }, () => new Path2D());
  const k = (Math.PI * 2) / (860 * u);
  const strength = style.bgB / 100;
  const ox = (W % spacing) / 2;
  const oy = (H % spacing) / 2;
  for (let y = oy; y < H + spacing; y += spacing) {
    for (let x = ox; x < W + spacing; x += spacing) {
      const w = Math.pow(0.5 + 0.5 * Math.sin((x * 0.82 + y * 0.57) * k - p * 2), 3);
      const b = Math.min(NB - 1, Math.floor(w * NB));
      const r = r0 * (1 + strength * 1.7 * (b / (NB - 1)));
      paths[b].moveTo(x + r, y);
      paths[b].arc(x, y, r, 0, Math.PI * 2);
    }
  }
  const base: RGB = tone.dark ? WHITE : BLACK;
  const cols = pal.colors.map(hexToRgb);
  for (let b = 0; b < NB; b++) {
    const bt = (b / (NB - 1)) * strength;
    const accent = cols[Math.min(cols.length - 1, b)];
    ctx.fillStyle = css(mix(base, accent, bt), lerp(0.18, 0.8, bt));
    ctx.fill(paths[b]);
  }
  const R = Math.max(W, H) * 0.9;
  const v = ctx.createRadialGradient(W * 0.9, H * 1.08, 0, W * 0.9, H * 1.08, R);
  v.addColorStop(0, tone.dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.13)');
  v.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

/* ───────────── Maillage: vivid colour blobs, heavily blurred ───────────── */

function blobs(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  colors: RGB[],
  p: number,
  alpha: number,
  radius: number,
): void {
  const n = colors.length;
  for (let i = 0; i < n; i++) {
    const f1 = 1 + (i % 2);
    const f2 = 1 + ((i + 1) % 2);
    const x = (0.5 + 0.44 * Math.sin(p * f1 + i * 2.4)) * w;
    const y = (0.5 + 0.44 * Math.cos(p * f2 + i * 1.7 + 0.6)) * h;
    const r = Math.max(w, h) * radius;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, css(colors[i], alpha));
    g.addColorStop(0.45, css(colors[i], alpha * 0.55));
    g.addColorStop(1, css(colors[i], 0));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
}

function mesh(env: BgEnv): void {
  const { W, H, style, pal, cache } = env;
  const long = Math.round(lerp(150, 40, style.bgA / 100));
  const lw = W >= H ? long : Math.max(8, Math.round((long * W) / H));
  const lh = W >= H ? Math.max(8, Math.round((long * H) / W)) : long;
  cache.a = fitCanvas(cache.a, lw, lh);
  const c = cache.a.getContext('2d')!;
  const cols = pal.colors.map(hexToRgb);
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = css(cols[0]);
  c.fillRect(0, 0, lw, lh);
  blobs(c, lw, lh, cols.slice(1).concat([cols[0]]), phase(env.t), lerp(0.55, 1, style.bgB / 100), 0.62);
  upscaleSoft(env, cache.a);
}

/* ───────────── ASCII: characters whose density follows the capture and a slow wave ───────────── */

const RAMP = ' .,:;i1tfLCG08@';

function ascii(env: BgEnv): void {
  const { ctx, W, H, u, style, pal, cache, src } = env;
  const tq = Math.floor(env.t * 10) / 10;
  const key = ['ascii', W, H, tq, style.bgA, style.bgB, pal.id, style.dark, src?.id ?? 0, fontEpoch].join('|');
  if (cache.key !== key || !cache.c) {
    cache.key = key;
    const p = phase(tq);
    const tone = toneOf(style, pal);
    const cell = Math.max(3, lerp(17, 7.5, style.bgA / 100) * u);
    const fs = cell / 0.6;
    const rowH = fs * 1.04;
    const cols = Math.ceil(W / cell) + 1;
    const rows = Math.ceil(H / rowH) + 1;

    // brightness field
    cache.a = fitCanvas(cache.a, cols, rows);
    const f = cache.a.getContext('2d', { willReadFrequently: true })!;
    smooth(f);
    f.globalAlpha = 1;
    const g = f.createLinearGradient(0, 0, cols, rows);
    g.addColorStop(0, '#d6d6d6');
    g.addColorStop(1, '#7c7c7c');
    f.fillStyle = g;
    f.fillRect(0, 0, cols, rows);
    blobs(f, cols, rows, [[255, 255, 255], [40, 40, 40], [255, 255, 255]], p, 0.5, 0.5);
    if (src) {
      f.globalAlpha = 0.5;
      drawCover(f, src.canvas, src.w, src.h, 0, 0, cols, rows);
      f.globalAlpha = 1;
    }
    const data = f.getImageData(0, 0, cols, rows).data;

    // colour field
    const inkBase = mix(tone.paper, tone.dark ? WHITE : BLACK, tone.dark ? 0.34 : 0.3);
    cache.b = fitCanvas(cache.b, cols, rows);
    const cf = cache.b.getContext('2d')!;
    smooth(cf);
    cf.globalAlpha = 1;
    cf.fillStyle = css(inkBase);
    cf.fillRect(0, 0, cols, rows);
    if (src) {
      cf.globalAlpha = 0.35;
      drawCover(cf, src.canvas, src.w, src.h, 0, 0, cols, rows);
      cf.globalAlpha = 1;
    }
    blobs(cf, cols, rows, pal.colors.slice(1, 4).map(hexToRgb), p, 0.6, 0.42);
    cf.fillStyle = css(inkBase, 0.3);
    cf.fillRect(0, 0, cols, rows);

    // glyph mask
    cache.c = fitCanvas(cache.c, W, H);
    const m = cache.c.getContext('2d')!;
    m.globalCompositeOperation = 'source-over';
    m.clearRect(0, 0, W, H);
    m.font = `500 ${fs}px "Geist Mono", ui-monospace, Menlo, monospace`;
    m.textBaseline = 'top';
    m.fillStyle = '#000';
    const contrast = lerp(0.7, 2.1, style.bgB / 100);
    const last = RAMP.length - 1;
    for (let r = 0; r < rows; r++) {
      let line = '';
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 4;
        const bright = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
        const d = clamp(((tone.dark ? bright : 1 - bright) - 0.42) * contrast + 0.42, 0, 1);
        line += RAMP[Math.round(d * last)];
      }
      m.fillText(line, 0, r * rowH);
    }
    m.globalCompositeOperation = 'source-in';
    smooth(m);
    m.drawImage(cache.b, 0, 0, cols, rows, 0, 0, cols * cell, rows * rowH);
    m.globalCompositeOperation = 'source-over';
    // paper + faint colour wash under the glyphs
    m.globalCompositeOperation = 'destination-over';
    m.globalAlpha = 0.16;
    m.drawImage(cache.b, 0, 0, cols, rows, 0, 0, W, H);
    m.globalAlpha = 1;
    m.fillStyle = css(tone.paper);
    m.fillRect(0, 0, W, H);
    m.globalCompositeOperation = 'source-over';
  }
  ctx.drawImage(cache.c, 0, 0);
}

/** Bumped when the web fonts finish loading, so cached text is redrawn with the right face. */
let fontEpoch = 0;
export function bumpFontEpoch(): void {
  fontEpoch++;
}
export function getFontEpoch(): number {
  return fontEpoch;
}

/* ───────────── Couches: stepped bars, each a stack of colours melting into one another ───────────── */

function bars(env: BgEnv): void {
  const { ctx, W, H, u, style, pal, cache } = env;
  const p = phase(env.t);
  const tone = toneOf(style, pal);
  const paper = tone.dark ? tone.paper : mix(tone.paper, WHITE, 0.7);
  const soft = style.bgA / 100;
  const blurPx = soft * 30 * u;
  const ds = blurPx > 3 ? clamp(3 / blurPx, 0.06, 1) : 1;
  const BW = Math.max(8, Math.round(W * ds));
  const BH = Math.max(8, Math.round(H * ds));
  cache.a = fitCanvas(cache.a, BW, BH);
  const c = cache.a.getContext('2d')!;
  c.fillStyle = css(paper);
  c.fillRect(0, 0, BW, BH);
  const n = Math.max(1, Math.round(style.bars));
  const bw = BW / n;
  const cols = pal.colors.map(hexToRgb).reverse();
  const K = cols.length;
  const peak = lerp(0.3, 0.92, style.bgB / 100);
  const hold = ((1 - soft) * 0.5) / K;
  for (let i = 0; i < n; i++) {
    const cpos = (i + 0.5) / n;
    const d = Math.abs(cpos - 0.5) * 2;
    const shape = 1 - Math.pow(d, 1.7);
    const wob = 0.045 * Math.sin(p * 2 + i * 0.9) + 0.03 * Math.sin(p * 3 - i * 1.7);
    const height = clamp(peak * (0.4 + 0.6 * shape) + wob, 0.04, 1);
    const top = BH * (1 - height);
    const g = c.createLinearGradient(0, top, 0, BH);
    g.addColorStop(0, css(cols[0], 0));
    for (let kx = 0; kx < K; kx++) {
      const centre = 0.14 + (0.86 * (kx + 0.5)) / K;
      g.addColorStop(clamp(centre - hold, 0.001, 1), css(cols[kx]));
      g.addColorStop(clamp(centre + hold, 0.001, 1), css(cols[kx]));
    }
    c.fillStyle = g;
    c.fillRect(Math.floor(i * bw), Math.floor(top), Math.ceil(bw) + (i < n - 1 ? 0 : 1), BH - Math.floor(top));
  }
  if (ds < 1) {
    smooth(ctx);
    ctx.drawImage(cache.a, 0, 0, W, H);
  } else {
    ctx.drawImage(cache.a, 0, 0);
  }
}

/* ───────────── Arc lumineux: a thin arc of light split into its colours, on a dark sky ───────────── */

function arc(env: BgEnv): void {
  const { W, H, style, pal, cache } = env;
  const tq = Math.floor(env.t * 30) / 30;
  const key = ['arc', W, H, tq, style.bgA, style.bgB, pal.id].join('|');
  const area = 62000;
  const lw = Math.max(16, Math.round(Math.sqrt((area * W) / H)));
  const lh = Math.max(16, Math.round((lw * H) / W));
  if (cache.key !== key || !cache.a) {
    cache.key = key;
    cache.a = fitCanvas(cache.a, lw, lh);
    const c = cache.a.getContext('2d')!;
    const img = c.createImageData(lw, lh);
    const px = img.data;
    const p = phase(tq);
    const asp = W / H;
    const R = Math.max(1.22, 0.64 * asp) + 0.025 * Math.sin(p);
    const Cx = asp * 0.6 + 0.05 * Math.sin(p);
    const Cy = 0.74 - R + 0.02 * Math.cos(p);
    const hotAngle = Math.PI / 2 + 0.45 * Math.sin(p);
    const w = lerp(0.006, 0.03, style.bgA / 100);
    const disp = w * 1.7;
    const E = lerp(0.55, 1.6, style.bgB / 100);
    const night = hexToRgb(pal.night);
    const hz = hexToRgb(pal.colors[Math.min(2, pal.colors.length - 1)]);
    const hzMax = Math.max(hz[0], hz[1], hz[2], 1);
    const haze: RGB = [hz[0] / hzMax, hz[1] / hzMax, hz[2] / hzMax];
    const band = (dc: number) =>
      1.5 * Math.exp(-(dc * dc) / (w * w)) + 0.5 * Math.exp(-Math.abs(dc) / (w * 5)) + 0.14 * Math.exp(-Math.abs(dc) / (w * 24));
    let seed = 1;
    for (let j = 0; j < lh; j++) {
      const y = (j + 0.5) / lh;
      for (let i = 0; i < lw; i++) {
        const x = ((i + 0.5) / lw) * asp;
        const dx = x - Cx;
        const dy = y - Cy;
        const d = Math.hypot(dx, dy) - R;
        const ang = Math.atan2(dy, dx);
        const hot = 0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.cos(ang - hotAngle), 2);
        const inside = d < 0 ? Math.exp(d / (w * 9)) : 1;
        const glow = d > 0 ? 0.42 * Math.exp(-d / 0.3) : 0.1 * Math.exp(d / 0.06);
        const e = E * hot;
        const r = e * (band(d - disp) * inside + glow * haze[0]);
        const g = e * (band(d) * inside + glow * haze[1] * 0.8);
        const b = e * (band(d + disp) * inside + glow * haze[2] * 0.7);
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const dither = (seed / 4294967296 - 0.5) * 1.6;
        const o = (j * lw + i) * 4;
        px[o] = night[0] + (255 - night[0]) * (1 - Math.exp(-r)) + dither;
        px[o + 1] = night[1] + (255 - night[1]) * (1 - Math.exp(-g)) + dither;
        px[o + 2] = night[2] + (255 - night[2]) * (1 - Math.exp(-b)) + dither;
        px[o + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
  }
  upscaleSoft(env, cache.a);
}

/* ───────────── Tramé: an ordered dither of a slow-moving field, in chunky pixels ───────────── */

const BAYER8: number[] = (() => {
  let m = [0];
  let n = 1;
  while (n < 8) {
    const next = new Array(n * n * 4).fill(0);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = m[y * n + x] * 4;
        next[y * 2 * n + x] = v;
        next[y * 2 * n + x + n] = v + 2;
        next[(y + n) * 2 * n + x] = v + 3;
        next[(y + n) * 2 * n + x + n] = v + 1;
      }
    }
    m = next;
    n *= 2;
  }
  return m.map((v) => (v + 0.5) / 64);
})();

function pixels(env: BgEnv): void {
  const { ctx, W, H, u, style, pal, cache } = env;
  const tq = Math.floor(env.t * 12) / 12;
  const cell = Math.max(2, Math.round(lerp(20, 5, style.bgA / 100) * u));
  const cols = Math.ceil(W / cell);
  const rows = Math.ceil(H / cell);
  const key = ['px', W, H, tq, style.bgA, style.bgB, pal.id, style.dark].join('|');
  if (cache.key !== key || !cache.a) {
    cache.key = key;
    cache.a = fitCanvas(cache.a, cols, rows);
    const c = cache.a.getContext('2d')!;
    const img = c.createImageData(cols, rows);
    const px = img.data;
    const p = phase(tq);
    const tone = toneOf(style, pal);
    const paper = tone.paper;
    const cs = pal.colors.map(hexToRgb);
    const c1 = tone.dark ? cs[Math.min(2, cs.length - 1)] : cs[Math.min(2, cs.length - 1)];
    const c2 = tone.dark ? cs[Math.min(3, cs.length - 1)] : cs[Math.min(1, cs.length - 1)];
    const asp = W / H;
    const contrast = lerp(0.6, 1.7, style.bgB / 100);
    for (let y = 0; y < rows; y++) {
      const ny = y / rows;
      for (let x = 0; x < cols; x++) {
        const nx = (x / cols) * asp;
        let v =
          0.1 +
          0.72 * Math.pow(ny, 1.25) +
          0.24 * Math.sin(nx * 3.1 + p) * Math.sin(ny * 2.6 - p) +
          0.1 * Math.sin((nx + ny) * 5.2 + p * 2);
        v = (v - 0.5) * contrast + 0.5;
        const thr = BAYER8[(y & 7) * 8 + (x & 7)];
        const col = v - 0.5 > thr ? c2 : v > thr ? c1 : paper;
        const o = (y * cols + x) * 4;
        px[o] = col[0];
        px[o + 1] = col[1];
        px[o + 2] = col[2];
        px[o + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cache.a!, 0, 0, cols * cell, rows * cell);
  ctx.imageSmoothingEnabled = true;
}

/* ───────────── Uni: one colour and a drifting halo ───────────── */

function solid(env: BgEnv): void {
  const { ctx, W, H, style, pal } = env;
  const p = phase(env.t);
  const tone = toneOf(style, pal);
  ctx.fillStyle = css(tone.paper);
  ctx.fillRect(0, 0, W, H);
  const k = style.bgB / 100;
  if (k <= 0) return;
  const cs = pal.colors.map(hexToRgb);
  const R = Math.max(W, H) * 0.8;
  const halo = (c: RGB, x: number, y: number, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, css(c, a));
    g.addColorStop(1, css(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  halo(cs[Math.min(2, cs.length - 1)], W * (0.3 + 0.2 * Math.sin(p)), H * (0.25 + 0.12 * Math.cos(p)), 0.6 * k);
  halo(cs[Math.min(3, cs.length - 1)], W * (0.78 - 0.18 * Math.sin(p)), H * (0.85 - 0.1 * Math.cos(p)), 0.5 * k);
}

export function drawBackground(env: BgEnv): void {
  const { ctx } = env;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  switch (env.style.bg) {
    case 'dots': dots(env); break;
    case 'mesh': mesh(env); break;
    case 'ascii': ascii(env); break;
    case 'bars': bars(env); break;
    case 'arc': arc(env); break;
    case 'pixels': pixels(env); break;
    default: solid(env);
  }
  ctx.restore();
}

/** Does this background move over time (and so need a running preview loop)? */
export function isAnimated(bg: Style['bg']): boolean {
  void bg;
  return true;
}
