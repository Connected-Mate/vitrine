import type { SceneBackground } from './types';
import { drawGrain, drawSmooth, fieldSize, bytesCanvas } from './canvas';
import { arcField, arcGeometry } from './fields';
import { clamp, loopPhase, mixRgb, paletteRgb, rgbCss } from './util';

/** [background, warm glow, chromatic bands inner -> outer] */
const DEFAULT = ['#050505', '#ff8a2a', '#ffe7a8', '#ffb347', '#ff5f6d', '#c86bff', '#5aa8ff', '#5fffd0'];

/** Near-black wallpaper crossed by a glowing arc of light that splits into a rainbow toward its ends. */
export const lightArc: SceneBackground = {
  id: 'light-arc',
  name: 'Arc de lumière',
  animated: true,
  defaultPalette: DEFAULT,
  palettes: [
    { name: 'Spectre', colors: DEFAULT },
    { name: 'Aurore', colors: ['#03060a', '#1fd1a5', '#c8fff0', '#5fffd0', '#3ac8ff', '#6a7bff', '#b46bff'] },
    { name: 'Braise', colors: ['#070302', '#ff5a1f', '#ffe1b0', '#ffb347', '#ff7a2a', '#ff3d3d', '#b3122e'] },
    { name: 'Glacier', colors: ['#03050b', '#4f7dff', '#e6f0ff', '#a8c8ff', '#6f9bff', '#9b7bff', '#ff8ad8'] },
  ],
  draw(ctx, w, h, o) {
    const cols = paletteRgb(o.palette, DEFAULT, 3);
    const bg = cols[0];
    const k = clamp(o.intensity);
    const ph = loopPhase(o.time);
    const u = Math.min(w, h);

    // deep background with a faint warm lift under the arc
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgbCss(bg));
    g.addColorStop(1, rgbCss(mixRgb(bg, cols[1], 0.025)));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // glow + dispersion field, tone-mapped, added on top
    const [fw, fh] = fieldSize(w, h, Math.min(440, Math.max(160, Math.max(w, h) / 4)));
    const f = arcField(fw, fh, w, h, cols, ph, k);
    const px = new Uint8ClampedArray(fw * fh * 4);
    for (let i = 0; i < fw * fh; i++) {
      px[i * 4] = 255 * (1 - Math.exp(-f[i * 3] / 200));
      px[i * 4 + 1] = 255 * (1 - Math.exp(-f[i * 3 + 1] / 200));
      px[i * 4 + 2] = 255 * (1 - Math.exp(-f[i * 3 + 2] / 200));
      px[i * 4 + 3] = 255;
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawSmooth(ctx, bytesCanvas('arc', px, fw, fh), w, h, 'arc');

    // crisp core line, brightest near theta0, fading toward the ends
    const geo = arcGeometry(w, h, ph);
    const core = mixRgb([255, 250, 240], cols[2] ?? [255, 240, 200], 0.25);
    const span = 1.5;
    const a0 = geo.theta0 - span, a1 = geo.theta0 + span;
    const xAt = (a: number) => geo.cx + Math.cos(a) * geo.R;
    ctx.lineCap = 'butt';
    for (const [lw, alpha] of [[u * 0.01, 0.1], [u * 0.004, 0.3], [u * 0.0016, 0.85]] as const) {
      // fade along the arc with a horizontal gradient (the arc is mostly horizontal)
      const x0 = xAt(a0), x1 = xAt(a1);
      const grad = ctx.createLinearGradient(x0, 0, x1, 0);
      for (let s = 0; s <= 16; s++) {
        const a = a0 + (s / 16) * (a1 - a0);
        const x = xAt(a);
        const am = a - geo.theta0;
        const fall = Math.exp(-(am * am) / (geo.spread * geo.spread * 1.1));
        const pos = clamp((x - x0) / (x1 - x0 || 1));
        grad.addColorStop(pos, rgbCss(core, alpha * fall * (0.6 + 0.4 * k)));
      }
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(1, lw);
      ctx.beginPath();
      ctx.arc(geo.cx, geo.cy, geo.R, a0, a1);
      ctx.stroke();
    }
    ctx.restore();
    drawGrain(ctx, w, h, o.seed, 0.06);
  },
};
