import type { SceneBackground } from './types';
import { ctx2d, drawSmooth, scratch, type AnyCtx } from './canvas';
import { hexToRgb, loopPhase, mixRgb, rgbCss, rng, type RGB } from './util';

/**
 * "Fond d'écran": desktop-wallpaper-like pictures drawn from scratch (no image file),
 * in the spirit of system wallpapers without copying any: a blue wave, a flower-like
 * bloom, warm dunes and a dark aurora. The palette picks the look and its colours.
 * The motion is a slow drift that loops every LOOP_SECONDS.
 */

const WAVE = ['#0b1466', '#2233c9', '#3f7cff', '#9fd0ff'];
const BLOOM = ['#e8f1fb', '#9cc3ee', '#2a62e0', '#0b2a9e'];
const DUNE = ['#fbe3c6', '#f3a76f', '#d4643c', '#7a2e2a'];
const AURORA = ['#04060f', '#123a6b', '#25e3a0', '#9a6bff'];

const PALETTES = [
  { name: 'Vague bleue', colors: WAVE },
  { name: 'Floraison', colors: BLOOM },
  { name: 'Dune', colors: DUNE },
  { name: 'Aurore', colors: AURORA },
  { name: 'Vague violette', colors: ['#1a0b4d', '#5b2bd6', '#b45cff', '#ffc6f2'] },
  { name: 'Floraison rose', colors: ['#fdf0f4', '#f6bfd3', '#e0457f', '#8e1449'] },
];
const LOOKS = ['wave', 'bloom', 'dune', 'aurora', 'wave', 'bloom'] as const;
type Look = (typeof LOOKS)[number];

function lookOf(palette: string[]): { look: Look; cols: RGB[] } {
  const i = PALETTES.findIndex((p) => p.colors[0].toLowerCase() === (palette[0] ?? '').toLowerCase());
  const look = i >= 0 ? LOOKS[i] : 'wave';
  const cols = (palette.length >= 4 ? palette : WAVE).map(hexToRgb);
  return { look, cols };
}

const css = rgbCss;

/** A smooth ribbon whose centre line follows `y(t)` (t: 0..1 across), thickness `th(t)`. */
function ribbon(c: AnyCtx, w: number, y: (t: number) => number, th: (t: number) => number, x0 = -0.1, x1 = 1.1): Path2D {
  const p = new Path2D();
  const N = 120;
  for (let i = 0; i <= N; i++) {
    const t = x0 + ((x1 - x0) * i) / N;
    const X = t * w, Y = y(t) - th(t) / 2;
    if (i) p.lineTo(X, Y);
    else p.moveTo(X, Y);
  }
  for (let i = N; i >= 0; i--) {
    const t = x0 + ((x1 - x0) * i) / N;
    p.lineTo(t * w, y(t) + th(t) / 2);
  }
  p.closePath();
  void c;
  return p;
}

function edge(w: number, y: (t: number) => number, x0 = -0.1, x1 = 1.1): Path2D {
  const p = new Path2D();
  const N = 120;
  for (let i = 0; i <= N; i++) {
    const t = x0 + ((x1 - x0) * i) / N;
    if (i) p.lineTo(t * w, y(t));
    else p.moveTo(t * w, y(t));
  }
  return p;
}

function drawWave(c: AnyCtx, w: number, h: number, cols: RGB[], ph: number, k: number): void {
  const [deep, mid, bright, light] = cols;
  const u = Math.min(w, h);
  const g = c.createLinearGradient(0, 0, w * 0.4, h);
  g.addColorStop(0, css(mixRgb(deep, mid, 0.55)));
  g.addColorStop(0.55, css(deep));
  g.addColorStop(1, css(mixRgb(deep, [0, 0, 0], 0.35)));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const glow = (x: number, y: number, r: number, col: RGB, a: number) => {
    const rg = c.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, css(col, a));
    rg.addColorStop(1, css(col, 0));
    c.fillStyle = rg;
    c.fillRect(0, 0, w, h);
  };
  glow(w * 0.92, h * 0.05, u * 0.9, bright, 0.55 * k + 0.15);
  glow(w * 0.05, h * 0.95, u * 0.8, mid, 0.5);
  // sweeping ribbons, from bottom-left to top-right, back to front
  const bands = [
    { a: 0.9, b: -0.9, amp: 0.07, f: 1.1, p: 0.3, t: 0.34, light: 0.2 },
    { a: 1.08, b: -0.82, amp: 0.06, f: 1.4, p: 1.9, t: 0.26, light: 0.4 },
    { a: 1.25, b: -0.8, amp: 0.08, f: 0.9, p: 3.1, t: 0.36, light: 0.6 },
    { a: 0.4, b: -0.66, amp: 0.05, f: 1.6, p: 4.2, t: 0.14, light: 0.85 },
  ];
  const sway = Math.sin(ph);
  for (const bd of bands) {
    const y = (t: number) => h * (bd.a + bd.b * t + bd.amp * Math.sin(t * Math.PI * 2 * bd.f + bd.p + ph * 0.5) + 0.012 * sway);
    const th = (t: number) => h * bd.t * (0.55 + 0.45 * Math.sin(t * Math.PI * 1.2 + bd.p));
    const path = ribbon(c, w, y, th);
    const mid0 = y(0.5);
    const lg = c.createLinearGradient(w * 0.5, mid0 - h * bd.t * 0.6, w * 0.6, mid0 + h * bd.t * 0.6);
    lg.addColorStop(0, css(mixRgb(bright, light, bd.light), 0.98));
    lg.addColorStop(0.22, css(bright, 0.92));
    lg.addColorStop(0.6, css(mid, 0.7));
    lg.addColorStop(1, css(mixRgb(mid, deep, 0.6), 0.15));
    c.save();
    c.shadowColor = css(mixRgb(deep, [0, 0, 0], 0.5), 0.55);
    c.shadowBlur = u * 0.06;
    c.shadowOffsetY = u * 0.02;
    c.fillStyle = lg;
    c.fill(path);
    c.restore();
    // bright rim on the upper edge
    c.save();
    c.strokeStyle = css(light, 0.35 + 0.3 * bd.light);
    c.lineWidth = Math.max(1, u * 0.0028);
    c.shadowColor = css(light, 0.9);
    c.shadowBlur = u * 0.012;
    c.stroke(edge(w, (t) => y(t) - th(t) / 2));
    c.restore();
  }
}

function drawBloom(c: AnyCtx, w: number, h: number, cols: RGB[], ph: number): void {
  const [sky, pale, petal, deep] = cols;
  const u = Math.min(w, h);
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, css(sky));
  g.addColorStop(1, css(pale));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const bx = w * 0.5, by = h * 1.22;
  const L = Math.max(h * 1.05, w * 0.42);
  const N = 9;
  const order = [0, 8, 1, 7, 2, 6, 3, 5, 4];
  for (const i of order) {
    const f = i / (N - 1) - 0.5; // -0.5..0.5
    const ang = f * 2.1 + 0.03 * Math.sin(ph + i);
    const len = L * (0.82 + 0.18 * Math.cos(f * Math.PI));
    const wid = len * 0.26;
    c.save();
    c.translate(bx, by);
    c.rotate(ang);
    const p = new Path2D();
    p.moveTo(0, 0);
    p.bezierCurveTo(-wid * 1.25, -len * 0.35, -wid * 0.9, -len * 0.85, wid * 0.15, -len);
    p.bezierCurveTo(wid * 0.55, -len * 0.82, wid * 1.05, -len * 0.4, 0, 0);
    const lg = c.createLinearGradient(-wid, -len * 0.5, wid, -len * 0.5);
    lg.addColorStop(0, css(mixRgb(petal, sky, 0.35), 0.97));
    lg.addColorStop(0.45, css(petal, 0.97));
    lg.addColorStop(1, css(deep, 0.97));
    c.shadowColor = css(deep, 0.35);
    c.shadowBlur = u * 0.05;
    c.fillStyle = lg;
    c.fill(p);
    c.shadowColor = 'transparent';
    // fold: a lighter inner sheet
    const q = new Path2D();
    q.moveTo(0, 0);
    q.bezierCurveTo(-wid * 0.6, -len * 0.4, -wid * 0.35, -len * 0.8, wid * 0.15, -len);
    q.bezierCurveTo(-wid * 0.05, -len * 0.7, wid * 0.1, -len * 0.35, 0, 0);
    const lq = c.createLinearGradient(0, 0, 0, -len);
    lq.addColorStop(0, css(sky, 0));
    lq.addColorStop(0.6, css(mixRgb(petal, sky, 0.6), 0.5));
    lq.addColorStop(1, css(sky, 0.75));
    c.fillStyle = lq;
    c.fill(q);
    c.strokeStyle = css(sky, 0.35);
    c.lineWidth = Math.max(1, u * 0.002);
    c.stroke(p);
    c.restore();
  }
  // haze at the base
  const hz = c.createLinearGradient(0, h * 0.75, 0, h);
  hz.addColorStop(0, css(pale, 0));
  hz.addColorStop(1, css(deep, 0.25));
  c.fillStyle = hz;
  c.fillRect(0, 0, w, h);
}

function drawDune(c: AnyCtx, w: number, h: number, cols: RGB[], ph: number): void {
  const [sky, warm, hot, dark] = cols;
  const u = Math.min(w, h);
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, css(sky));
  g.addColorStop(0.55, css(mixRgb(sky, warm, 0.6)));
  g.addColorStop(1, css(warm));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const sx = w * (0.7 + 0.02 * Math.sin(ph)), sy = h * 0.3;
  const sun = c.createRadialGradient(sx, sy, 0, sx, sy, u * 0.6);
  sun.addColorStop(0, 'rgba(255,250,235,0.95)');
  sun.addColorStop(0.12, 'rgba(255,240,210,0.7)');
  sun.addColorStop(1, 'rgba(255,230,200,0)');
  c.fillStyle = sun;
  c.fillRect(0, 0, w, h);
  const layers = 5;
  for (let i = 0; i < layers; i++) {
    const d = i / (layers - 1);
    const base = 0.48 + d * 0.38;
    const amp = 0.05 + d * 0.06;
    const fr = 0.55 + i * 0.22;
    const p0 = i * 1.7 + ph * (0.15 + d * 0.1);
    const y = (t: number) => h * (base + amp * Math.sin(t * Math.PI * 2 * fr + p0) + amp * 0.25 * Math.sin(t * Math.PI * 2.7 * fr + p0 * 1.3));
    const top = edge(w, y);
    const p = new Path2D(top);
    p.lineTo(w * 1.1, h * 1.1);
    p.lineTo(-w * 0.1, h * 1.1);
    p.closePath();
    const col = mixRgb(mixRgb(warm, hot, d), dark, d * d * 0.7);
    const lg = c.createLinearGradient(0, h * (base - amp), w * 0.3, h * (base + 0.3));
    lg.addColorStop(0, css(mixRgb(col, sky, 0.35)));
    lg.addColorStop(0.4, css(col));
    lg.addColorStop(1, css(mixRgb(col, dark, 0.45)));
    c.save();
    c.shadowColor = css(dark, 0.25);
    c.shadowBlur = u * 0.04;
    c.shadowOffsetY = -u * 0.005;
    c.fillStyle = lg;
    c.fill(p);
    c.restore();
    c.save();
    c.strokeStyle = 'rgba(255,240,220,0.45)';
    c.lineWidth = Math.max(1, u * 0.002);
    c.stroke(top);
    c.restore();
  }
}

function drawAurora(c: AnyCtx, w: number, h: number, cols: RGB[], ph: number, k: number): void {
  const [night, blue, green, violet] = cols;
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, css(night));
  g.addColorStop(0.7, css(mixRgb(night, blue, 0.45)));
  g.addColorStop(1, css(mixRgb(night, blue, 0.75)));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // stars
  const r = rng(77);
  const n = Math.round((w * h) / 2600);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h * 0.8, s = r();
    c.fillStyle = `rgba(255,255,255,${0.15 + s * 0.55})`;
    c.fillRect(x, y, s > 0.95 ? 2 : 1, s > 0.95 ? 2 : 1);
  }
  // curtains drawn small, then upscaled: soft for free
  const sw = Math.max(96, Math.round(w / 3)), sh = Math.max(54, Math.round(h / 3));
  const sc = scratch('aurora', sw, sh);
  const s = ctx2d(sc);
  s.globalCompositeOperation = 'lighter';
  const curtains = [
    { base: 0.5, amp: 0.12, f: 1.2, p: 0.4, len: 0.42, col: green, a: 0.55 },
    { base: 0.38, amp: 0.1, f: 0.8, p: 2.3, len: 0.34, col: mixRgb(green, violet, 0.5), a: 0.4 },
    { base: 0.3, amp: 0.08, f: 1.7, p: 4.1, len: 0.28, col: violet, a: 0.45 },
  ];
  for (const cu of curtains) {
    for (let x = 0; x < sw; x++) {
      const t = x / sw;
      const yc = sh * (cu.base + cu.amp * Math.sin(t * Math.PI * 2 * cu.f + cu.p + ph * 0.5));
      const flick = 0.5 + 0.5 * Math.sin(t * 61 + cu.p * 3 + ph) * Math.sin(t * 23 + ph * 2) * Math.sin(t * 7 + cu.p);
      const len = sh * cu.len * (0.7 + 0.3 * flick);
      const lg = s.createLinearGradient(0, yc - len, 0, yc);
      lg.addColorStop(0, css(cu.col, 0));
      lg.addColorStop(0.75, css(cu.col, cu.a * (0.4 + 0.6 * flick) * (0.6 + 0.4 * k)));
      lg.addColorStop(1, css(cu.col, 0));
      s.fillStyle = lg;
      s.fillRect(x, yc - len, 1.2, len);
    }
  }
  c.save();
  c.globalCompositeOperation = 'screen';
  drawSmooth(c, sc, w, h, 'aurora');
  c.restore();
  const hz = c.createLinearGradient(0, h * 0.82, 0, h);
  hz.addColorStop(0, css(night, 0));
  hz.addColorStop(1, css(night, 0.9));
  c.fillStyle = hz;
  c.fillRect(0, 0, w, h);
}

export const wallpaper: SceneBackground = {
  id: 'wallpaper',
  name: 'Fond d’écran',
  animated: true,
  defaultPalette: WAVE,
  palettes: PALETTES,
  draw(ctx, w, h, o) {
    const { look, cols } = lookOf(o.palette);
    const ph = loopPhase(o.time);
    const k = Math.max(0, Math.min(1, o.intensity));
    ctx.save();
    if (look === 'wave') drawWave(ctx, w, h, cols, ph, k);
    else if (look === 'bloom') drawBloom(ctx, w, h, cols, ph);
    else if (look === 'dune') drawDune(ctx, w, h, cols, ph);
    else drawAurora(ctx, w, h, cols, ph, k);
    ctx.restore();
  },
};
