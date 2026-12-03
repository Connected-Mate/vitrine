import type { SceneBackground } from './types';
import { ctx2d, makeCanvas, type AnyCanvas } from './canvas';
import { clamp, loopPhase, luma, mixRgb, paletteRgb, rgbCss } from './util';

const DEFAULT = ['#ececec', '#c4c4c4', '#ffffff'];

const tiles = new Map<string, AnyCanvas>();
function dotTile(step: number, radius: number, color: string): AnyCanvas {
  const key = `${step}|${radius.toFixed(2)}|${color}`;
  let t = tiles.get(key);
  if (t) return t;
  t = makeCanvas(step, step);
  const x = ctx2d(t);
  x.fillStyle = color;
  x.beginPath();
  x.arc(step / 2, step / 2, radius, 0, Math.PI * 2);
  x.fill();
  if (tiles.size > 24) tiles.clear();
  tiles.set(key, t);
  return t;
}

/** Light grey studio wall with a fine regular dot grid, a soft moving sheen and a light vignette. */
export const tiltedDots: SceneBackground = {
  id: 'tilted-dots',
  name: 'Grille de points',
  animated: true,
  defaultPalette: DEFAULT,
  palettes: [
    { name: 'Gris perle', colors: DEFAULT },
    { name: 'Craie', colors: ['#f4f1ec', '#cfc7bb', '#fffdf8'] },
    { name: 'Brume bleue', colors: ['#e7ecf2', '#bcc7d4', '#ffffff'] },
    { name: 'Sauge', colors: ['#e6eae2', '#bcc6b4', '#fbfdf9'] },
    { name: 'Graphite', colors: ['#18181a', '#3a3a3f', '#2c2c31'] },
  ],
  draw(ctx, w, h, o) {
    const [bg, dot, light] = paletteRgb(o.palette, DEFAULT, 3);
    const k = clamp(o.intensity);
    const u = Math.min(w, h);
    const dark = luma(bg) < 0.4;
    const ph = loopPhase(o.time);

    // base: very gentle top-left to bottom-right falloff
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, rgbCss(mixRgb(bg, light, 0.35)));
    g.addColorStop(1, rgbCss(mixRgb(bg, dark ? [0, 0, 0] : [200, 200, 200], 0.12)));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // sheen drifting on a slow ellipse (loops)
    const sx = w * (0.5 + 0.28 * Math.cos(ph)), sy = h * (0.42 + 0.2 * Math.sin(ph));
    const sr = Math.max(w, h) * 0.75;
    const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
    sg.addColorStop(0, rgbCss(light, (dark ? 0.18 : 0.55) * (0.4 + 0.6 * k)));
    sg.addColorStop(1, rgbCss(light, 0));
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, w, h);

    // dot grid: integer step so dots never drift or blur at any size
    const step = Math.max(6, Math.round(u / 42));
    const radius = Math.max(0.75, step * (0.075 + 0.03 * k));
    const dotCol = rgbCss(mixRgb(bg, dot, 0.55 + 0.45 * k));
    const pat = ctx.createPattern(dotTile(step, radius, dotCol), 'repeat');
    if (pat) {
      ctx.save();
      // centre the grid so margins are symmetrical
      ctx.translate(Math.round(((w % step) - step) / 2), Math.round(((h % step) - step) / 2));
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, w + step, h + step);
      ctx.restore();
    }

    // vignette
    const vg = ctx.createRadialGradient(w / 2, h / 2, u * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${(dark ? 0.35 : 0.07) * (0.5 + 0.5 * k)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  },
};
