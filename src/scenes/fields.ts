/**
 * Pure pixel-field generators. Each returns plain arrays so they can be unit
 * tested in Node and are identical in every browser (no ctx.filter needed).
 */
import { BAYER8, boxBlur, clamp, fbm, lerp, noise2, rng, smoothstep, TAU, type RGB } from './util';

/* ------------------------------------------------------------------ mesh */

export type MeshBlob = { x: number; y: number; r: number; c: RGB; ax: number; ay: number; px: number; py: number; kx: number; ky: number };

/** Blob layout for a seed: positions in 0..1 of each axis. Colours cycle through palette[1..]. */
export function meshBlobs(colors: RGB[], seed: number): MeshBlob[] {
  const r = rng(seed * 7 + 3);
  const inks = colors.length > 1 ? colors.slice(1) : colors;
  const n = Math.max(6, inks.length + 2);
  const out: MeshBlob[] = [];
  for (let i = 0; i < n; i++) {
    // stratified on a loose ring so colours spread over the frame
    const a = (i / n) * TAU + r() * 0.9;
    const d = 0.18 + r() * 0.42;
    out.push({
      x: 0.5 + Math.cos(a) * d,
      y: 0.5 + Math.sin(a) * d * 0.95,
      r: 0.26 + r() * 0.22,
      c: inks[i % inks.length],
      ax: 0.05 + r() * 0.08,
      ay: 0.04 + r() * 0.08,
      px: r() * TAU,
      py: r() * TAU,
      kx: r() < 0.5 ? 1 : 2,
      ky: r() < 0.5 ? 1 : 2,
    });
  }
  return out;
}

/**
 * Soft vivid mesh gradient as RGB floats (cols x rows). phase is the loop angle.
 * Colours are a normalised weighted blend, so neighbours stay saturated.
 */
export function meshField(cols: number, rows: number, colors: RGB[], seed: number, phase: number, intensity: number): Float32Array {
  const blobs = meshBlobs(colors, seed);
  const base = colors[0];
  const out = new Float32Array(cols * rows * 3);
  const aspect = cols / rows;
  const move = 0.35 + intensity * 0.65;
  const bx = blobs.map((b) => b.x + Math.cos(phase * b.kx + b.px) * b.ax * move);
  const by = blobs.map((b) => b.y + Math.sin(phase * b.ky + b.py) * b.ay * move);
  const sharp = 3.2 + intensity * 2.2;
  const warpP = Math.sin(phase), warpQ = Math.cos(phase);
  const sat = 1.12 + intensity * 0.18;
  for (let j = 0; j < rows; j++) {
    const v = (j + 0.5) / rows;
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) / cols;
      // gentle looping domain warp for organic edges
      const wx = u + 0.06 * (noise2(u * 2.2 + warpP * 0.35, v * 2.2 + warpQ * 0.35, seed) - 0.5);
      const wy = v + 0.06 * (noise2(u * 2.2 + 17 + warpQ * 0.35, v * 2.2 - warpP * 0.35, seed + 9) - 0.5);
      let sr = base[0] * 0.015, sg = base[1] * 0.015, sb = base[2] * 0.015, sw = 0.015;
      for (let k = 0; k < blobs.length; k++) {
        const dx = (wx - bx[k]) * aspect, dy = wy - by[k];
        const rr = blobs[k].r * Math.max(1, aspect * 0.75);
        const wgt = Math.exp(-((dx * dx + dy * dy) / (rr * rr)) * sharp);
        const c = blobs[k].c;
        sr += c[0] * wgt; sg += c[1] * wgt; sb += c[2] * wgt; sw += wgt;
      }
      const o = (j * cols + i) * 3;
      const cr = sr / sw, cg = sg / sw, cb = sb / sw;
      // blends of distant hues drift toward grey: push saturation back up
      const grey = (cr + cg + cb) / 3;
      out[o] = grey + (cr - grey) * sat; out[o + 1] = grey + (cg - grey) * sat; out[o + 2] = grey + (cb - grey) * sat;
    }
  }
  return out;
}

/* ---------------------------------------------------------------- bars */

export type BarsParams = { bars: number; peak: number; edge: number; curve: number };

export function barsParams(seed: number): BarsParams {
  const r = rng(seed * 13 + 5);
  return { bars: 7 + 2 * Math.floor(r() * 3), peak: 0.6 + r() * 0.12, edge: 0.42 + r() * 0.16, curve: 1.1 + r() * 0.5 };
}

/** Column height (fraction of frame height) for column i. */
export function barHeight(i: number, p: BarsParams, phase: number, intensity: number): number {
  const xc = ((i + 0.5) / p.bars) * 2 - 1;
  const profile = p.edge + (1 - p.edge) * (1 - Math.pow(Math.abs(xc), p.curve));
  const breathe = 1 + (0.025 + 0.035 * intensity) * Math.sin(phase + i * 1.3);
  return p.peak * profile * breathe;
}

/**
 * Stacked rounded-column gradient: palette[0] background, palette[1..] layers
 * from the top (outer) layer to the bottom one, then blurred. RGB floats.
 */
export function barsField(cols: number, rows: number, colors: RGB[], seed: number, phase: number, intensity: number): Float32Array {
  const p = barsParams(seed);
  const bg = colors[0];
  const layers = colors.length > 1 ? colors.slice(1) : colors;
  const K = layers.length;
  const out = new Float32Array(cols * rows * 3);
  const heights: number[] = [];
  for (let b = 0; b < p.bars; b++) heights.push(barHeight(b, p, phase, intensity));
  for (let i = 0; i < cols; i++) {
    const b = Math.min(p.bars - 1, Math.floor((i / cols) * p.bars));
    const ht = heights[b];
    // rounded column shoulders: tops dip slightly near the column sides
    const local = ((i + 0.5) / cols) * p.bars - b;
    const shoulder = 1 - 0.035 * Math.pow(Math.abs(local - 0.5) * 2, 6);
    for (let j = 0; j < rows; j++) {
      const s = (1 - (j + 0.5) / rows) / (ht * shoulder); // 0 bottom .. 1 top of column
      let c: RGB;
      if (s > 1) c = bg;
      else {
        // layer bands breathe slightly, offset per layer
        const band = (1 - s) * K;
        const k = Math.min(K - 1, Math.floor(band));
        c = layers[k];
      }
      const o = (j * cols + i) * 3;
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2];
    }
  }
  const soft = 0.6 + intensity * 0.6;
  boxBlur(out, cols, rows, 3, (cols / p.bars) * 0.16 * soft, rows * 0.03 * soft, 3);
  return out;
}

/* ------------------------------------------------------------ light arc */

export type ArcGeom = { cx: number; cy: number; R: number; theta0: number; spread: number };

/** Arc geometry in pixel space of a w x h frame. */
export function arcGeometry(w: number, h: number, phase: number): ArcGeom {
  const R = Math.max(w * 1.08, h * 0.9);
  const top = h * 0.3 + h * 0.012 * Math.sin(phase);
  const cx = w * 0.58;
  return { cx, cy: top + R, R, theta0: -Math.PI / 2 - 0.22 + 0.06 * Math.sin(phase + 1), spread: 0.55 + 0.05 * Math.cos(phase) };
}

/**
 * Additive light field (RGB floats, 0..~1.5) for the glow and dispersed bands.
 * palette: [background, warm glow, band colours from inner to outer...]
 */
export function arcField(cols: number, rows: number, w: number, h: number, colors: RGB[], phase: number, intensity: number): Float32Array {
  const g = arcGeometry(w, h, phase);
  const sx = w / cols, sy = h / rows;
  const warm = colors[1] ?? [255, 160, 80];
  const bands = colors.length > 2 ? colors.slice(2) : [warm];
  const nb = bands.length;
  const u = Math.min(w, h);
  const out = new Float32Array(cols * rows * 3);
  const k = 0.55 + intensity * 0.6;
  for (let j = 0; j < rows; j++) {
    const y = (j + 0.5) * sy;
    for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * sx;
      const dx = x - g.cx, dy = y - g.cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const d = (dist - g.R) / u; // >0 outside (above) the arc
      let a = Math.atan2(dy, dx) - g.theta0;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      const along = Math.exp(-(a * a) / (g.spread * g.spread)); // brightest near theta0
      const ends = clamp(Math.abs(a) / 0.9); // dispersion grows toward the ends
      let r = 0, gg = 0, b = 0;
      // broad warm glow, mostly inside the arc
      const gin = d < 0 ? Math.exp(d * 16) : Math.exp(-d * 30);
      const glow = gin * along * 0.6;
      r += warm[0] * glow; gg += warm[1] * glow; b += warm[2] * glow;
      // halo hugging the line
      const halo = Math.exp(-(d * d) / 0.0004) * (0.25 + along * 0.85) * (1 - ends * 0.6);
      r += 255 * halo * 0.6; gg += 236 * halo * 0.6; b += 210 * halo * 0.6;
      // chromatic bands, spreading outward (only near the line)
      if (d > -0.04 && d < 0.16) for (let n = 0; n < nb; n++) {
        const spread = 0.008 + 0.085 * ends;
        const off = spread * ((n + 0.8) / nb);
        const wdt = 0.0025 + (spread / nb) * 0.42;
        const t = d - off;
        const e = Math.exp(-(t * t) / (wdt * wdt)) * (0.3 + 0.9 * Math.max(along, ends)) * 0.85;
        const c = bands[n];
        r += c[0] * e; gg += c[1] * e; b += c[2] * e;
      }
      const o = (j * cols + i) * 3;
      out[o] = r * k; out[o + 1] = gg * k; out[o + 2] = b * k;
    }
  }
  return out;
}

/* --------------------------------------------------------------- dither */

/** Luminance field 0..1 of a soft looping gradient (used when no source). */
export function gradientLum(cols: number, rows: number, seed: number, phase: number): Float32Array {
  const out = new Float32Array(cols * rows);
  const r = rng(seed * 31 + 11);
  const ang = r() * TAU;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const ox = 0.5 + 0.22 * Math.cos(phase), oy = 0.45 + 0.18 * Math.sin(phase);
  const aspect = cols / rows;
  for (let j = 0; j < rows; j++) {
    const v = j / rows;
    for (let i = 0; i < cols; i++) {
      const uu = i / cols;
      const lin = 0.5 + 0.5 * ((uu - 0.5) * ca + (v - 0.5) * sa) * 1.4;
      const dx = (uu - ox) * aspect, dy = v - oy;
      const spot = Math.exp(-(dx * dx + dy * dy) * 3.2);
      const n = fbm(uu * 2.5 + Math.cos(phase) * 0.3, v * 2.5 + Math.sin(phase) * 0.3, seed, 3);
      out[j * cols + i] = clamp(lin * 0.45 + spot * 0.55 + (n - 0.5) * 0.35);
    }
  }
  return out;
}

/** Ordered (Bayer 8x8) dither of a luminance grid into palette indices. */
export function ditherIndices(lum: Float32Array, cols: number, rows: number, levels: number): Uint8Array {
  const out = new Uint8Array(cols * rows);
  const n = Math.max(2, levels);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const v = clamp(lum[j * cols + i]) * (n - 1);
      const t = BAYER8[(j & 7) * 8 + (i & 7)];
      out[j * cols + i] = Math.min(n - 1, Math.floor(v + t));
    }
  return out;
}

/* ---------------------------------------------------------------- ascii */

/** Soft luminance field for the ASCII scene without a source (a sun dome over drifting haze). */
export function asciiLum(cols: number, rows: number, seed: number, phase: number, cellAspect: number): Float32Array {
  const out = new Float32Array(cols * rows);
  const r = rng(seed * 17 + 1);
  const sunX = 0.55 + r() * 0.25, sunY = 0.42 + r() * 0.15;
  const aspect = (cols * cellAspect) / rows;
  for (let j = 0; j < rows; j++) {
    const v = (j + 0.5) / rows;
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) / cols;
      const dx = (u - sunX) * aspect, dy = (v - sunY) * 1.0;
      const dome = smoothstep(0.62, 0.05, Math.sqrt(dx * dx + dy * dy));
      const haze = fbm(u * 3 + Math.cos(phase) * 0.25, v * 3 + Math.sin(phase) * 0.25, seed, 4);
      const sky = lerp(0.85, 0.55, v);
      out[j * cols + i] = clamp(sky - dome * 0.55 + (haze - 0.5) * 0.5);
    }
  }
  return out;
}

/** Stretch a luminance grid to use the full 0..1 range (robust 2%/98%). */
export function normalizeLum(lum: Float32Array): Float32Array {
  const sorted = Float32Array.from(lum).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)] ?? 0;
  const hi = sorted[Math.floor(sorted.length * 0.98)] ?? 1;
  const span = Math.max(1e-3, hi - lo);
  const out = new Float32Array(lum.length);
  for (let i = 0; i < lum.length; i++) out[i] = clamp((lum[i] - lo) / span);
  return out;
}

/** Bilinear resample of a luminance grid (used to turn a tiny source sample into a soft field). */
export function resampleLum(src: Float32Array, sw: number, sh: number, cols: number, rows: number): Float32Array {
  const out = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    const y = clamp(((j + 0.5) / rows) * sh - 0.5, 0, sh - 1);
    const y0 = Math.floor(y), y1 = Math.min(sh - 1, y0 + 1), fy = y - y0;
    for (let i = 0; i < cols; i++) {
      const x = clamp(((i + 0.5) / cols) * sw - 0.5, 0, sw - 1);
      const x0 = Math.floor(x), x1 = Math.min(sw - 1, x0 + 1), fx = x - x0;
      const a = lerp(src[y0 * sw + x0], src[y0 * sw + x1], fx);
      const b = lerp(src[y1 * sw + x0], src[y1 * sw + x1], fx);
      out[j * cols + i] = lerp(a, b, fy);
    }
  }
  return out;
}
