import type { SceneBackground } from './types';
import { hexToRgb, mixRgb, rgbCss, smoothstep } from './util';

/** Calm backgrounds for the clean, poster and series scenes: still, no motion. */

const fill = (ctx: CanvasRenderingContext2D, w: number, h: number, c: string) => {
  ctx.fillStyle = c;
  ctx.fillRect(0, 0, w, h);
};

/** One flat colour (white, light grey, black, a neon…). */
export const plain: SceneBackground = {
  id: 'plain',
  name: 'Uni',
  animated: false,
  defaultPalette: ['#f5f5f5', '#f5f5f5', '#e8e8e8'],
  palettes: [
    { name: 'Gris clair', colors: ['#f5f5f5', '#f5f5f5', '#e8e8e8'] },
    { name: 'Blanc', colors: ['#ffffff', '#ffffff', '#f2f2f2'] },
    { name: 'Gris', colors: ['#e4e4e4', '#e4e4e4', '#d6d6d6'] },
    { name: 'Craie', colors: ['#fafaf9', '#fafaf9', '#ecebe8'] },
    { name: 'Noir', colors: ['#0b0b0c', '#0b0b0c', '#1c1c1f'] },
    { name: 'Citron', colors: ['#3be36b', '#3be36b', '#2fc75c'] },
    { name: 'Bleu vif', colors: ['#2f6bff', '#2f6bff', '#1f55e0'] },
    { name: 'Orange vif', colors: ['#ff7a1a', '#ff7a1a', '#f0650a'] },
  ],
  draw(ctx, w, h, o) {
    fill(ctx, w, h, o.palette[0] ?? '#f5f5f5');
  },
};

/** Saturated single-hue gradient, lighter where the eye lands first (top left). */
export const poster: SceneBackground = {
  id: 'poster',
  name: 'Affiche',
  animated: false,
  defaultPalette: ['#ffd23f', '#ff9f1c', '#f76b08'],
  palettes: [
    { name: 'Orange', colors: ['#ffd23f', '#ff9f1c', '#f76b08'] },
    { name: 'Rouge', colors: ['#ff8a7a', '#f2423a', '#b5121b'] },
    { name: 'Bleu', colors: ['#7fd3ff', '#2a7dff', '#1534c4'] },
    { name: 'Vert', colors: ['#c4f27a', '#3fcf6e', '#0d8a52'] },
    { name: 'Violet', colors: ['#d2b0ff', '#8a4dff', '#4c17c2'] },
    { name: 'Magenta', colors: ['#ff6fd0', '#c02cf0', '#3d0f96'] },
    { name: 'Noir', colors: ['#24242a', '#0d0d10', '#000000'] },
  ],
  draw(ctx, w, h, o) {
    const [a, b, c] = (o.palette.length >= 3 ? o.palette : poster.defaultPalette).map(hexToRgb);
    const r = Math.hypot(w, h);
    const g = ctx.createRadialGradient(w * 0.22, h * 0.25, 0, w * 0.22, h * 0.25, r * 0.95);
    g.addColorStop(0, rgbCss(a));
    g.addColorStop(0.5, rgbCss(b));
    g.addColorStop(1, rgbCss(c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // a second, soft light from the bottom right keeps the colour alive under the phones
    const k = Math.max(0, Math.min(1, o.intensity));
    const g2 = ctx.createRadialGradient(w * 0.85, h * 0.9, 0, w * 0.85, h * 0.9, r * 0.5);
    g2.addColorStop(0, rgbCss(mixRgb(a, b, 0.5), 0.35 * k));
    g2.addColorStop(1, rgbCss(b, 0));
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  },
};

/** Pale paper with a faint dot grid (colour 3 = the ink of titles drawn on it). */
export const dotPaper: SceneBackground = {
  id: 'dot-paper',
  name: 'Papier pointé',
  animated: false,
  defaultPalette: ['#eef1f6', '#b4bdcd', '#5d6b86'],
  palettes: [
    { name: 'Brume', colors: ['#eef1f6', '#b4bdcd', '#5d6b86'] },
    { name: 'Craie', colors: ['#f6f4ef', '#cdc6b6', '#6f6656'] },
    { name: 'Menthe', colors: ['#ecf5f0', '#b2cdbf', '#3f6b57'] },
    { name: 'Nuit', colors: ['#14161b', '#3a3f4b', '#aab3c5'] },
  ],
  draw(ctx, w, h, o) {
    const [paper, dot] = o.palette.length >= 3 ? o.palette : dotPaper.defaultPalette;
    fill(ctx, w, h, paper);
    const u = Math.min(w, h);
    const step = Math.max(8, u * 0.028);
    const r = Math.max(0.8, u * 0.0016);
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.4 * Math.max(0, Math.min(1, o.intensity));
    ctx.fillStyle = dot;
    ctx.beginPath();
    for (let y = step / 2; y < h; y += step) {
      for (let x = step / 2; x < w; x += step) {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    ctx.restore();
  },
};

/**
 * "Trame": a vignette drawn as halftone. Dots grow toward the edges (dense at the border),
 * and vanish near the centre where the window sits.
 */
export const halftone: SceneBackground = {
  id: 'halftone',
  name: 'Trame',
  animated: false,
  defaultPalette: ['#ffffff', '#0a0a0a', '#0a0a0a'],
  palettes: [
    { name: 'Noir sur blanc', colors: ['#ffffff', '#0a0a0a', '#0a0a0a'] },
    { name: 'Blanc sur noir', colors: ['#050505', '#f4f4f4', '#f4f4f4'] },
    { name: 'Bleu encre', colors: ['#f4f1ea', '#1d3fd8', '#1d3fd8'] },
    { name: 'Corail', colors: ['#fff4ee', '#ff5a3c', '#ff5a3c'] },
    { name: 'Vert nuit', colors: ['#0c1a14', '#47e08b', '#47e08b'] },
  ],
  draw(ctx, w, h, o) {
    const [paper, ink] = o.palette.length >= 2 ? o.palette : halftone.defaultPalette;
    fill(ctx, w, h, paper);
    const u = Math.min(w, h);
    const step = Math.max(5, u * 0.014);
    const k = Math.max(0, Math.min(1, o.intensity));
    const maxR = step * 0.64;
    // where the dots start: further out when the effect is weaker
    const inner = 0.62 - 0.3 * k;
    ctx.save();
    ctx.fillStyle = ink;
    ctx.beginPath();
    const hw = w / 2, hh = h / 2;
    for (let y = step / 2, row = 0; y < h + step; y += step * 0.866, row++) {
      const off = row % 2 ? step / 2 : 0;
      for (let x = off; x < w + step; x += step) {
        const nx = Math.abs(x - hw) / hw, ny = Math.abs(y - hh) / hh;
        // rounded-rectangle distance: follows the frame, not a circle
        const d = Math.pow(Math.pow(nx, 3) + Math.pow(ny, 3), 1 / 3);
        const t = smoothstep(inner, 1.08, d);
        const r = maxR * Math.pow(t, 1.25);
        if (r < 0.35) continue;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    ctx.restore();
  },
};
