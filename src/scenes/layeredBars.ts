import type { SceneBackground } from './types';
import { drawGrain, drawSmooth, fieldSize, floatCanvas } from './canvas';
import { barsField } from './fields';
import { clamp, loopPhase, paletteRgb } from './util';

const DEFAULT = ['#f7f7f5', '#ffc2ef', '#ff2bd6', '#ff5a36', '#ffd21f', '#e3ecff', '#5b8def', '#1f5bff', '#0b2fb8'];

/** Stacked rounded columns forming a soft peak, each colour a layer, softly blurred. */
export const layeredBars: SceneBackground = {
  id: 'layered-bars',
  name: 'Colonnes de lumière',
  animated: true,
  defaultPalette: DEFAULT,
  palettes: [
    { name: 'Prisme', colors: DEFAULT },
    { name: 'Océan', colors: ['#f3f7fb', '#c8f0ff', '#62d4ff', '#1aa0ff', '#0a62d6', '#06307a', '#031437'] },
    { name: 'Couchant', colors: ['#fbf6f1', '#ffd8a8', '#ff9e6b', '#ff5e7e', '#b33fd1', '#5a2bb5', '#24124f'] },
    { name: 'Aurore', colors: ['#06090d', '#0f3b3a', '#0f7c6b', '#21c08b', '#a8f070', '#f3ffb5'] },
    { name: 'Braise', colors: ['#100605', '#3b0b06', '#8f1d0b', '#e3460f', '#ff8b1f', '#ffd36b'] },
    { name: 'Mono', colors: ['#f5f5f4', '#dcdcda', '#a9a9a6', '#6f6f6c', '#3b3b39', '#151514'] },
  ],
  draw(ctx, w, h, o) {
    const cols = paletteRgb(o.palette, DEFAULT, 2);
    const k = clamp(o.intensity);
    const [fw, fh] = fieldSize(w, h, Math.min(320, Math.max(160, Math.max(w, h) / 4)));
    const field = barsField(fw, fh, cols, o.seed, loopPhase(o.time), k);
    drawSmooth(ctx, floatCanvas('bars', field, fw, fh), w, h, 'bars');
    drawGrain(ctx, w, h, o.seed, 0.04 + 0.05 * k);
  },
};
