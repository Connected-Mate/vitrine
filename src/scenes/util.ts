/** Pure helpers shared by every scene: no DOM access, safe to unit test. */

/** Every animated scene loops seamlessly over this many seconds. */
export const LOOP_SECONDS = 12;
export const TAU = Math.PI * 2;

export type RGB = [number, number, number];

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Loop phase in radians for a time in seconds: one full turn per LOOP_SECONDS. */
export function loopPhase(time: number): number {
  const t = ((time % LOOP_SECONDS) + LOOP_SECONDS) % LOOP_SECONDS;
  return (t / LOOP_SECONDS) * TAU;
}

/** Small fast seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = (seed | 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash of a lattice point to [0,1). */
export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [0,1]. */
export function noise2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

/** Fractal noise, 0..1. */
export function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x * f, y * f, seed + i * 101) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

export function hexToRgb(hex: string): RGB {
  let s = hex.trim().replace('#', '');
  if (s.length === 3 || s.length === 4) s = s.slice(0, 3).split('').map((c) => c + c).join('');
  const n = parseInt(s.slice(0, 6), 16);
  if (!Number.isFinite(n) || s.length < 6) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgbCss = (c: RGB, a = 1) =>
  a >= 1
    ? `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
    : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Relative luminance 0..1 (sRGB-ish, good enough for picking ink). */
export const luma = (c: RGB) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

/** Palette as RGB, falling back to a default when the given one is empty or too short. */
export function paletteRgb(given: string[] | undefined, fallback: string[], min = 1): RGB[] {
  const src = given && given.length >= min ? given : fallback;
  return src.map(hexToRgb);
}

/** Piecewise-linear sample along a palette, t in 0..1. */
export function samplePalette(cols: RGB[], t: number): RGB {
  if (cols.length === 1) return cols[0];
  const x = clamp(t) * (cols.length - 1);
  const i = Math.min(cols.length - 2, Math.floor(x));
  return mixRgb(cols[i], cols[i + 1], x - i);
}

/**
 * In-place separable box blur on a float RGB(A) buffer (stride channels).
 * Three passes approximate a gaussian. Edges are clamped (no dark rim).
 */
export function boxBlur(buf: Float32Array, w: number, h: number, stride: number, rx: number, ry: number, passes = 3): void {
  const tmp = new Float32Array(Math.max(w, h) * stride);
  const pass = (len: number, count: number, step: number, lineStep: number, r: number) => {
    if (r < 1) return;
    const k = 1 / (2 * r + 1);
    for (let line = 0; line < count; line++) {
      const base = line * lineStep;
      for (let c = 0; c < stride; c++) {
        let acc = 0;
        for (let i = -r; i <= r; i++) acc += buf[base + clampI(i, 0, len - 1) * step + c];
        for (let i = 0; i < len; i++) {
          tmp[i * stride + c] = acc * k;
          const add = clampI(i + r + 1, 0, len - 1), sub = clampI(i - r, 0, len - 1);
          acc += buf[base + add * step + c] - buf[base + sub * step + c];
        }
      }
      for (let i = 0; i < len; i++) for (let c = 0; c < stride; c++) buf[base + i * step + c] = tmp[i * stride + c];
    }
  };
  const irx = Math.round(rx), iry = Math.round(ry);
  for (let p = 0; p < passes; p++) {
    pass(w, h, stride, w * stride, irx);
    pass(h, w, w * stride, stride, iry);
  }
}
const clampI = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Float RGB buffer (0..255) to RGBA bytes. */
export function rgbToRgba(buf: Float32Array, n: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    out[i * 4] = buf[i * 3];
    out[i * 4 + 1] = buf[i * 3 + 1];
    out[i * 4 + 2] = buf[i * 3 + 2];
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** 8x8 Bayer matrix, values in (0,1). */
export const BAYER8: number[] = (() => {
  const m = [
    0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
    3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
  ];
  return m.map((v) => (v + 0.5) / 64);
})();

/** ASCII ramp from empty to dense. */
export const GLYPH_RAMP = ' .,:;i1tfLCG08@';

/** Density 0..1 to a ramp index. */
export const glyphIndex = (density: number) => Math.round(clamp(density) * (GLYPH_RAMP.length - 1));
