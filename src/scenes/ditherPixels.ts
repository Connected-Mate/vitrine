import type { SceneBackground } from './types';
import { bytesCanvas, sourceLum } from './canvas';
import { ditherIndices, gradientLum, resampleLum } from './fields';
import { clamp, loopPhase, luma, paletteRgb, rgbCss } from './util';

/** Palette is ordered dark -> light. */
const DEFAULT = ['#0b0a1a', '#2a1f6b', '#6b3cf0', '#ff7ac8', '#ffe3f1'];

/** Ordered-dither pixel grid of a soft gradient, or of the screenshot when one is given. */
export const ditherPixels: SceneBackground = {
  id: 'dither-pixels',
  name: 'Pixels tramés',
  animated: true,
  defaultPalette: DEFAULT,
  palettes: [
    { name: 'Néon', colors: DEFAULT },
    { name: 'Phosphore', colors: ['#060906', '#0f3d1f', '#1f8a3c', '#7dff8a', '#e6ffe0'] },
    { name: 'Papier', colors: ['#2b2620', '#8a7f6e', '#c9bfae', '#ece6da'] },
    { name: 'Bleu nuit', colors: ['#070b1f', '#1b2c6b', '#3d6bff', '#a8c4ff', '#f2f6ff'] },
    { name: 'Coucher', colors: ['#1d0b14', '#6e1f3a', '#e2493f', '#ffb04a', '#fff0c9'] },
  ],
  draw(ctx, w, h, o) {
    const pal = paletteRgb(o.palette, DEFAULT, 2);
    const k = clamp(o.intensity);
    const ph = loopPhase(o.time);
    const u = Math.min(w, h);
    const cell = Math.max(2, Math.round(u / (150 - 40 * k)));
    const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);

    // the screenshot sits on top of this background, so only a soft echo of its light and shade
    const sc = 14, sr = Math.max(4, Math.round((14 * rows) / cols));
    const tiny = o.source ? sourceLum(o.source, sc, sr) : null;
    let lum = tiny ? resampleLum(tiny, sc, sr, cols, rows) : null;
    const grad = gradientLum(cols, rows, o.seed, ph);
    if (lum) {
      // the screenshot, with a slow light sweep so it stays alive
      const mixed = new Float32Array(lum.length);
      for (let i = 0; i < lum.length; i++) mixed[i] = clamp(lum[i] * 0.55 + grad[i] * 0.45);
      lum = mixed;
    } else lum = grad;

    const idx = ditherIndices(lum, cols, rows, pal.length);
    const px = new Uint8ClampedArray(cols * rows * 4);
    for (let i = 0; i < idx.length; i++) {
      const c = pal[idx[i]];
      px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; px[i * 4 + 3] = 255;
    }
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bytesCanvas('dither', px, cols, rows), 0, 0, cols * cell, rows * cell);
    ctx.restore();

    // pixel grid lines in the darkest colour: reads as a real pixel display
    if (cell >= 4) {
      const lw = Math.max(1, Math.round(cell * 0.1));
      const dark = luma(pal[0]) < luma(pal[pal.length - 1]) ? pal[0] : pal[pal.length - 1];
      ctx.fillStyle = rgbCss(dark, 0.22 + 0.25 * k);
      for (let x = 0; x < w; x += cell) ctx.fillRect(x, 0, lw, h);
      for (let y = 0; y < h; y += cell) ctx.fillRect(0, y, w, lw);
    }
  },
};
