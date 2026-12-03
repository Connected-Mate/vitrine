/** DOM / canvas helpers. Blur never relies on ctx.filter (missing in older Safari). */
import { rgbToRgba, rng } from './util';

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): AnyCanvas {
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(c: AnyCanvas): AnyCtx {
  const x = c.getContext('2d', { willReadFrequently: false }) as AnyCtx | null;
  if (!x) throw new Error('Canvas 2D indisponible');
  return x;
}

const pool = new Map<string, AnyCanvas>();
/** Reusable scratch canvas for a tag and size (cleared). */
export function scratch(tag: string, w: number, h: number): AnyCanvas {
  const key = `${tag}:${Math.round(w)}x${Math.round(h)}`;
  let c = pool.get(key);
  if (!c) {
    if (pool.size > 40) pool.clear();
    c = makeCanvas(w, h);
    pool.set(key, c);
  } else ctx2d(c).clearRect(0, 0, c.width, c.height);
  return c;
}

/** Put RGBA bytes into a scratch canvas of cols x rows. */
export function bytesCanvas(tag: string, rgba: Uint8ClampedArray<ArrayBuffer>, cols: number, rows: number): AnyCanvas {
  const c = scratch(tag, cols, rows);
  ctx2d(c).putImageData(new ImageData(rgba, cols, rows), 0, 0);
  return c;
}

export function floatCanvas(tag: string, rgb: Float32Array, cols: number, rows: number): AnyCanvas {
  return bytesCanvas(tag, rgbToRgba(rgb, cols * rows), cols, rows);
}

/**
 * Smooth upscale of a small canvas to w x h: doubles in steps so the
 * bilinear filter never leaves visible kinks in soft gradients.
 */
export function drawSmooth(ctx: AnyCtx, src: AnyCanvas, w: number, h: number, tag: string): void {
  let cur = src, cw = src.width, ch = src.height, step = 0;
  while (cw * 2 <= w && ch * 2 <= h && step < 4) {
    const next = scratch(`${tag}-up${step}`, cw * 2, ch * 2);
    const n = ctx2d(next);
    n.imageSmoothingEnabled = true;
    n.imageSmoothingQuality = 'high';
    n.drawImage(cur, 0, 0, cw * 2, ch * 2);
    cur = next; cw *= 2; ch *= 2; step++;
  }
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cur, 0, 0, cw, ch, 0, 0, w, h);
  ctx.restore();
}

/** Low-res grid size for a field: long side ~target cells, aspect preserved. */
export function fieldSize(w: number, h: number, target: number): [number, number] {
  const s = target / Math.max(w, h);
  return [Math.max(8, Math.round(w * s)), Math.max(8, Math.round(h * s))];
}

const grainTiles = new Map<number, AnyCanvas>();
function grainTile(seed: number): AnyCanvas {
  let t = grainTiles.get(seed);
  if (t) return t;
  const N = 256;
  const r = rng(seed * 97 + 41);
  const px = new Uint8ClampedArray(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const v = 128 + (r() + r() + r() - 1.5) * 120;
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v;
    px[i * 4 + 3] = 255;
  }
  t = makeCanvas(N, N);
  ctx2d(t).putImageData(new ImageData(px, N, N), 0, 0);
  if (grainTiles.size > 8) grainTiles.clear();
  grainTiles.set(seed, t);
  return t;
}

/** Film grain overlay. amount ~0.03..0.12. Scales with output so it reads the same at any size. */
export function drawGrain(ctx: AnyCtx, w: number, h: number, seed: number, amount: number): void {
  if (amount <= 0) return;
  const tile = grainTile(seed & 7);
  const s = Math.max(1, Math.round(Math.min(w, h) / 900));
  const ts = 256 * s;
  ctx.save();
  ctx.globalAlpha = amount;
  ctx.globalCompositeOperation = 'overlay';
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < h; y += ts) for (let x = 0; x < w; x += ts) ctx.drawImage(tile, x, y, ts, ts);
  ctx.restore();
}

function sourceSize(src: CanvasImageSource): [number, number] {
  const s = src as { naturalWidth?: number; naturalHeight?: number; videoWidth?: number; videoHeight?: number; displayWidth?: number; displayHeight?: number; width?: number | { baseVal: { value: number } }; height?: number | { baseVal: { value: number } } };
  if (s.naturalWidth) return [s.naturalWidth, s.naturalHeight ?? 0];
  if (s.videoWidth) return [s.videoWidth, s.videoHeight ?? 0];
  if (s.displayWidth) return [s.displayWidth, s.displayHeight ?? 0];
  const w = typeof s.width === 'number' ? s.width : s.width?.baseVal.value ?? 0;
  const h = typeof s.height === 'number' ? s.height : s.height?.baseVal.value ?? 0;
  return [w, h];
}

const lumCache = new WeakMap<object, Map<string, Float32Array>>();
/**
 * Luminance grid (0..1) of the source, cover-fitted to cols x rows.
 * Cached per source object and size. Returns null if the source cannot be read.
 */
export function sourceLum(src: CanvasImageSource, cols: number, rows: number, cellAspect = 1): Float32Array | null {
  const [sw, sh] = sourceSize(src);
  if (!sw || !sh) return null;
  const key = `${cols}x${rows}x${cellAspect.toFixed(3)}x${sw}x${sh}`;
  let m = lumCache.get(src as object);
  const hit = m?.get(key);
  if (hit) return hit;
  try {
    const c = makeCanvas(cols, rows);
    const x = ctx2d(c);
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    // cover fit in real pixel space (cells may not be square)
    const fw = cols * cellAspect, fh = rows;
    const s = Math.max(fw / sw, fh / sh);
    const dw = (sw * s) / cellAspect, dh = sh * s;
    x.drawImage(src, (cols - dw) / 2, (rows - dh) / 2, dw, dh);
    const d = x.getImageData(0, 0, cols, rows).data;
    const out = new Float32Array(cols * rows);
    for (let i = 0; i < out.length; i++) out[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
    if (!m) { m = new Map(); lumCache.set(src as object, m); }
    if (m.size > 12) m.clear();
    m.set(key, out);
    return out;
  } catch {
    return null; // tainted or unreadable source: caller falls back to its gradient
  }
}
