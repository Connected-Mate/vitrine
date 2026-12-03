import type { SceneBackground } from './types';
import { drawGrain, drawSmooth, fieldSize, floatCanvas } from './canvas';
import { meshField } from './fields';
import { clamp, loopPhase, paletteRgb } from './util';

const DEFAULT = ['#8fd0f0', '#7cc6ec', '#f4a7c8', '#f2603e', '#f8a63c', '#2ba36d', '#b9e4f7'];

/** Vivid blurred mesh gradient: soft colour blobs drifting on looping paths, with film grain. */
export const floatingMesh: SceneBackground = {
  id: 'floating-mesh',
  name: 'Dégradé vivant',
  animated: true,
  defaultPalette: DEFAULT,
  palettes: [
    { name: 'Ciel corail', colors: DEFAULT },
    { name: 'Lagune', colors: ['#0d3b8f', '#0aa8c4', '#5fe6c6', '#f3eea3', '#3b6ff6', '#0d3b8f'] },
    { name: 'Pêche', colors: ['#ffe2cc', '#ff8a65', '#ffb3c8', '#c48cff', '#ffe7a3', '#ff6f91'] },
    { name: 'Nuit boréale', colors: ['#0a0f2c', '#3e1d7b', '#00c2a8', '#7b5cff', '#ff5fa2', '#0a0f2c'] },
    { name: 'Agrume', colors: ['#fff4d6', '#ffcf3f', '#ff7a1a', '#ff3d5a', '#8fe36b', '#ffe68a'] },
  ],
  draw(ctx, w, h, o) {
    const cols = paletteRgb(o.palette, DEFAULT, 2);
    const k = clamp(o.intensity);
    const [fw, fh] = fieldSize(w, h, Math.min(160, Math.max(96, Math.max(w, h) / 8)));
    const field = meshField(fw, fh, cols, o.seed, loopPhase(o.time), k);
    drawSmooth(ctx, floatCanvas('mesh', field, fw, fh), w, h, 'mesh');
    drawGrain(ctx, w, h, o.seed, 0.05 + 0.08 * k);
  },
};
