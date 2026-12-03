import type { SceneBackground } from './types';
import { sourceLum } from './canvas';
import { asciiLum, normalizeLum, resampleLum } from './fields';
import { clamp, fbm, GLYPH_RAMP, glyphIndex, loopPhase, luma, mixRgb, paletteRgb, rgbCss, rng, type RGB } from './util';

/** [paper, ink, warm wash, cool ink] */
const DEFAULT = ['#efe9e0', '#7a6a55', '#f6d6a0', '#8ea2b8'];
const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
const TINTS = 3;

/** Warm paper covered in monospace glyphs whose density follows the screenshot (or a soft sun), low contrast. */
export const bannerAscii: SceneBackground = {
  id: 'banner-ascii',
  name: 'Art ASCII',
  animated: true,
  defaultPalette: DEFAULT,
  palettes: [
    { name: 'Papier chaud', colors: DEFAULT },
    { name: 'Sépia', colors: ['#f3ead8', '#6b4a2b', '#f0c27a', '#a07c5a'] },
    { name: 'Encre bleue', colors: ['#eef1f5', '#34506f', '#cfe0f3', '#7c8fb0'] },
    { name: 'Ardoise', colors: ['#18191c', '#cfc6b6', '#3b3122', '#8ea2b8'] },
    { name: 'Terminal', colors: ['#0b0e0b', '#7dff9a', '#12301c', '#3dd6c6'] },
  ],
  draw(ctx, w, h, o) {
    const pal = paletteRgb(o.palette, DEFAULT, 2);
    const paper = pal[0], ink = pal[1];
    const wash: RGB = pal[2] ?? mixRgb(paper, ink, 0.15);
    const cool: RGB = pal[3] ?? ink;
    const k = clamp(o.intensity);
    const ph = loopPhase(o.time);
    const u = Math.min(w, h);
    const r = rng(o.seed * 5 + 2);

    // paper + a soft warm wash where the "sun" sits
    ctx.fillStyle = rgbCss(paper);
    ctx.fillRect(0, 0, w, h);
    const wx = w * (0.62 + r() * 0.18), wy = h * (0.35 + r() * 0.15);
    const wg = ctx.createRadialGradient(wx, wy, 0, wx, wy, Math.max(w, h) * 0.55);
    wg.addColorStop(0, rgbCss(wash, 0.75));
    wg.addColorStop(0.55, rgbCss(wash, 0.22));
    wg.addColorStop(1, rgbCss(wash, 0));
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, w, h);

    // glyph grid
    const fontPx = Math.max(7, Math.round(u / 92));
    const cw = fontPx * 0.6, ch = fontPx * 1.02;
    const cols = Math.ceil(w / cw), rows = Math.ceil(h / ch);
    // sample the source at half resolution, then smooth it back up: shapes stay legible, edges soften
    const hc = Math.max(8, Math.round(cols / 2)), hr = Math.max(8, Math.round(rows / 2));
    const half = o.source ? sourceLum(o.source, hc, hr, cw / ch) : null;
    const fromSrc = half ? resampleLum(half, hc, hr, cols, rows) : null;
    const base = asciiLum(cols, rows, o.seed, ph, cw / ch);
    let lum: Float32Array;
    if (fromSrc) {
      const n = normalizeLum(fromSrc);
      lum = new Float32Array(n.length);
      for (let i = 0; i < n.length; i++) lum[i] = clamp(n[i] * 0.7 + base[i] * 0.3);
    } else lum = base;

    // bucket cells by glyph and tint so we switch fillStyle only ~45 times
    const darkPaper = luma(paper) < 0.4;
    const levels = GLYPH_RAMP.length;
    const buckets: number[][] = Array.from({ length: levels * TINTS }, () => []);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        // a slow travelling shimmer that loops with the phase
        const wave = 0.06 * Math.sin(ph + i * 0.045 + j * 0.09);
        const l = lum[j * cols + i];
        // on dark paper, light areas get the dense glyphs (they glow), on light paper dark areas do
        const d = clamp(0.14 + 0.72 * (darkPaper ? l : 1 - l) + wave);
        const g = glyphIndex(d);
        if (g === 0) continue;
        const tn = fbm(i / cols * 2.2, j / rows * 2.2, o.seed + 77, 2);
        const t = Math.min(TINTS - 1, Math.floor(clamp((tn - 0.38) / 0.3) * TINTS));
        buckets[g * TINTS + t].push(i, j);
      }
    }
    ctx.save();
    ctx.font = `${fontPx}px ${FONT}`;
    ctx.textBaseline = 'top';
    for (let g = 1; g < levels; g++) {
      const dens = g / (levels - 1);
      const strength = (0.24 + 0.5 * dens) * (0.55 + 0.45 * k);
      for (let t = 0; t < TINTS; t++) {
        const list = buckets[g * TINTS + t];
        if (!list.length) continue;
        const inkT = mixRgb(ink, cool, t / (TINTS - 1) * 0.85);
        ctx.fillStyle = rgbCss(mixRgb(paper, inkT, strength));
        const glyph = GLYPH_RAMP[g];
        for (let p = 0; p < list.length; p += 2) ctx.fillText(glyph, list[p] * cw, list[p + 1] * ch);
      }
    }
    ctx.restore();
  },
};
