import type { SceneBackground } from './types';
import { ctx2d, drawGrain, drawSmooth, fieldSize, floatCanvas, makeCanvas } from './canvas';
import { dominantColors, tintPalette } from './dominant';
import { meshField } from './fields';
import { clamp, loopPhase, paletteRgb } from './util';

/**
 * Sentinel palette meaning "take the colours from the screenshot". Compared by
 * reference: its hex values are only what shows when there is no screenshot.
 */
export const AUTO_PALETTE: string[] = ['#eef1f6', '#b8c6ea', '#f1d9e6', '#cfe6e0', '#e6dcf6', '#eef1f6'];

const AUTO_KEY = AUTO_PALETTE.join();
/** Is this the "Auto" palette? (by reference, or by value after a hot reload duplicated the module) */
export const isAutoPalette = (p: string[] | undefined) => !!p && (p === AUTO_PALETTE || p.join() === AUTO_KEY);

const cache = new WeakMap<object, string[]>();
const SAMPLE = 48;

/** Palette derived from the source's dominant colours, on a small point-sampled copy, cached per source. */
export function autoPaletteOf(source: CanvasImageSource | undefined): string[] {
  if (!source) return AUTO_PALETTE;
  const hit = cache.get(source as object);
  if (hit) return hit;
  let pal = AUTO_PALETTE;
  try {
    // point sampling, not averaging: thin accents (a chart line, a button) keep their real colour
    const c = makeCanvas(SAMPLE, SAMPLE);
    const x = ctx2d(c);
    x.imageSmoothingEnabled = false;
    x.drawImage(source, 0, 0, SAMPLE, SAMPLE);
    pal = tintPalette(dominantColors(x.getImageData(0, 0, SAMPLE, SAMPLE).data, 6));
  } catch {
    /* unreadable source: neutral palette */
  }
  cache.set(source as object, pal);
  return pal;
}

/** Soft mesh gradient in the screenshot's own colours, drifting slowly. */
export const autoTint: SceneBackground = {
  id: 'auto-tint',
  name: 'Couleur auto',
  animated: true,
  defaultPalette: AUTO_PALETTE,
  palettes: [
    { name: 'Auto', colors: AUTO_PALETTE },
    { name: 'Brume', colors: ['#f2f4f8', '#c9d6f2', '#e9dcf3', '#d6ece6', '#f6e7d8', '#f2f4f8'] },
    { name: 'Sable', colors: ['#f7f1e8', '#f1d2b4', '#efc6c0', '#e7dcc4', '#f9e6c9', '#f7f1e8'] },
    { name: 'Encre', colors: ['#0c0e14', '#24345e', '#3b2550', '#123d44', '#2b2f45', '#0c0e14'] },
  ],
  draw(ctx, w, h, o) {
    const hexes = isAutoPalette(o.palette) ? autoPaletteOf(o.source) : o.palette;
    const cols = paletteRgb(hexes, AUTO_PALETTE, 3);
    // calmer than the vivid mesh: intensity drives motion and contrast only a little
    const k = 0.25 + clamp(o.intensity) * 0.45;
    const [fw, fh] = fieldSize(w, h, Math.min(140, Math.max(80, Math.max(w, h) / 9)));
    const field = meshField(fw, fh, cols, o.seed + 5, loopPhase(o.time), k);
    drawSmooth(ctx, floatCanvas('tint', field, fw, fh), w, h, 'tint');
    drawGrain(ctx, w, h, o.seed, 0.045);
  },
};
