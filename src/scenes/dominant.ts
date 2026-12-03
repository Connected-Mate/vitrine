/** Dominant colours of an image, and a soft background palette built from them. Pure: no DOM. */
import { luma, mixRgb, type RGB } from './util';

export type Cluster = { rgb: RGB; weight: number };

/**
 * K-means on RGBA bytes (pixels with low alpha are ignored). Deterministic
 * (farthest-point seeding). Clusters come back sorted
 * by weight (share of pixels, sums to 1).
 */
export function dominantColors(rgba: ArrayLike<number>, k = 6, iterations = 10): Cluster[] {
  const pts: RGB[] = [];
  for (let i = 0; i + 3 < rgba.length; i += 4) if (rgba[i + 3] > 32) pts.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
  if (!pts.length) return [];
  // deterministic farthest-point seeding: the most common-ish colour (the mean), then the most different ones
  const kk = Math.max(1, Math.min(k, pts.length));
  const dist = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 * 0.3 + (a[1] - b[1]) ** 2 * 0.59 + (a[2] - b[2]) ** 2 * 0.11;
  const mean: RGB = [0, 0, 0];
  for (const p of pts) { mean[0] += p[0] / pts.length; mean[1] += p[1] / pts.length; mean[2] += p[2] / pts.length; }
  let first = pts[0];
  for (const p of pts) if (dist(p, mean) < dist(first, mean)) first = p;
  const cents: RGB[] = [[...first] as RGB];
  const near = pts.map((p) => dist(p, first));
  while (cents.length < kk) {
    let bi = 0;
    for (let i = 1; i < pts.length; i++) if (near[i] > near[bi]) bi = i;
    if (near[bi] <= 0) break;
    const c = pts[bi];
    cents.push([...c] as RGB);
    for (let i = 0; i < pts.length; i++) near[i] = Math.min(near[i], dist(pts[i], c));
  }
  const assign = new Int32Array(pts.length);
  for (let it = 0; it < iterations; it++) {
    const sum = cents.map(() => [0, 0, 0, 0]);
    for (let p = 0; p < pts.length; p++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < cents.length; c++) {
        const dr = pts[p][0] - cents[c][0], dg = pts[p][1] - cents[c][1], db = pts[p][2] - cents[c][2];
        const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
        if (d < bd) { bd = d; best = c; }
      }
      assign[p] = best;
      const s = sum[best];
      s[0] += pts[p][0]; s[1] += pts[p][1]; s[2] += pts[p][2]; s[3]++;
    }
    for (let c = 0; c < cents.length; c++) if (sum[c][3]) cents[c] = [sum[c][0] / sum[c][3], sum[c][1] / sum[c][3], sum[c][2] / sum[c][3]];
  }
  const count = new Array(cents.length).fill(0);
  for (let p = 0; p < pts.length; p++) count[assign[p]]++;
  return cents
    .map((rgb, i) => ({ rgb, weight: count[i] / pts.length }))
    .filter((c) => c.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

export const chroma = (c: RGB) => (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / 255;

/** Push a colour's saturation a little and keep it out of the extremes. */
function soften(c: RGB, sat: number): RGB {
  const g = (c[0] + c[1] + c[2]) / 3;
  return c.map((v) => Math.max(0, Math.min(255, g + (v - g) * sat))) as RGB;
}

const hex = (c: RGB) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/**
 * A calm mesh palette from the clusters: [base, ink1, ink2, ...]. Colourful
 * clusters lead even when small (a UI is mostly white); a grey capture gets a
 * cool neutral palette. A dark capture gives a dark base.
 */
export function tintPalette(clusters: Cluster[]): string[] {
  if (!clusters.length) return ['#eef1f6', '#c9d4ea', '#e4d9f2', '#d3e8e4'];
  const meanL = clusters.reduce((a, c) => a + luma(c.rgb) * c.weight, 0);
  const dark = meanL < 0.38;
  const accents = clusters
    .filter((c) => chroma(c.rgb) > 0.16 && luma(c.rgb) > 0.08 && luma(c.rgb) < 0.95)
    .sort((a, b) => b.weight * (0.25 + chroma(b.rgb)) - a.weight * (0.25 + chroma(a.rgb)));
  const picks: RGB[] = accents.slice(0, 3).map((c) => soften(c.rgb, 1.15));
  if (!picks.length) picks.push(dark ? [92, 104, 140] : [150, 168, 205]);
  // a second / third hue next to a lone accent: its neighbours on the wheel, gently
  while (picks.length < 3) {
    const a = picks[0];
    picks.push(picks.length === 1 ? [a[1], a[2], a[0]] : [a[2], a[0], a[1]]);
    picks[picks.length - 1] = mixRgb(picks[picks.length - 1], a, 0.55);
  }
  const white: RGB = [255, 255, 255];
  const black: RGB = [8, 9, 12];
  const base = dark ? mixRgb(picks[0], black, 0.86) : mixRgb(picks[0], white, 0.84);
  const inks = picks.map((c, i) => (dark ? mixRgb(c, black, 0.35 + i * 0.08) : mixRgb(c, white, 0.28 + i * 0.1)));
  const lift = dark ? mixRgb(picks[0], black, 0.62) : mixRgb(picks[1], white, 0.62);
  return [base, inks[0], lift, inks[1], inks[2], base].map(hex);
}
