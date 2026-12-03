import type { FeedImage } from '../layout';

/** Fake app screenshots on gradients, drawn on a canvas: no brands, no people. */
type Spec = { w: number; h: number; from: string; to: string; accent: string; kind: 'desktop' | 'phone' | 'card' };

const SPECS: Spec[] = [
  { w: 1600, h: 1000, from: '#2b1d5c', to: '#f0743e', accent: '#8b7bff', kind: 'desktop' },
  { w: 1200, h: 1500, from: '#0f3d3a', to: '#8fd6b4', accent: '#2fbf8f', kind: 'phone' },
  { w: 1200, h: 1200, from: '#f6d3c4', to: '#7c8cf2', accent: '#ff6a3d', kind: 'card' },
  { w: 1600, h: 900, from: '#10131a', to: '#3c6df0', accent: '#6ee7ff', kind: 'desktop' },
  { w: 1179, h: 2556, from: '#f9e7a8', to: '#e6608a', accent: '#5b3df5', kind: 'phone' },
  { w: 2400, h: 800, from: '#1f2a44', to: '#c2e9fb', accent: '#ffcf5a', kind: 'desktop' },
];

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function draw(spec: Spec): string {
  const c = document.createElement('canvas');
  c.width = spec.w / 2;
  c.height = spec.h / 2;
  const W = c.width, H = c.height;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, spec.from);
  g.addColorStop(1, spec.to);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.8, H * 0.2, 0, W * 0.8, H * 0.2, Math.max(W, H) * 0.6);
  glow.addColorStop(0, 'rgba(255,255,255,0.35)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  if (spec.kind === 'desktop') {
    const ww = W * 0.78, wh = Math.min(H * 0.74, ww * 0.62), x = (W - ww) / 2, y = (H - wh) / 2 + H * 0.04;
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
    rr(ctx, x, y, ww, wh, 12, '#16181d');
    ctx.shadowColor = 'transparent';
    ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => { ctx.beginPath(); ctx.arc(x + 16 + i * 14, y + 14, 4.5, 0, 7); ctx.fillStyle = col; ctx.fill(); });
    rr(ctx, x + 10, y + 30, ww * 0.22, wh - 40, 8, '#1f2229');
    for (let i = 0; i < 6; i++) rr(ctx, x + 20, y + 44 + i * 22, ww * 0.16 - (i % 3) * 10, 8, 4, i === 1 ? spec.accent : '#3a3f4b');
    const cx = x + ww * 0.26, cw = ww * 0.7;
    rr(ctx, cx, y + 36, cw * 0.4, 14, 5, '#e8eaf0');
    for (let i = 0; i < 3; i++) rr(ctx, cx + i * (cw / 3), y + 64, cw / 3 - 10, wh * 0.28, 10, i === 0 ? spec.accent : '#262a33');
    for (let i = 0; i < 4; i++) rr(ctx, cx, y + 80 + wh * 0.28 + i * 18, cw * (0.9 - i * 0.15), 7, 4, '#343946');
  } else if (spec.kind === 'phone') {
    const ph = H * 0.84, pw = ph * 0.46, x = (W - pw) / 2, y = (H - ph) / 2;
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
    rr(ctx, x, y, pw, ph, pw * 0.14, '#0d0f12');
    ctx.shadowColor = 'transparent';
    rr(ctx, x + 6, y + 6, pw - 12, ph - 12, pw * 0.12, '#f6f7fb');
    rr(ctx, x + pw * 0.36, y + 14, pw * 0.28, 12, 6, '#0d0f12');
    rr(ctx, x + 20, y + 50, pw * 0.5, 16, 6, '#111');
    rr(ctx, x + 20, y + 80, pw - 40, ph * 0.22, 14, spec.accent);
    for (let i = 0; i < 5; i++) {
      rr(ctx, x + 20, y + 100 + ph * 0.22 + i * 40, 28, 28, 8, i % 2 ? '#dfe3ee' : spec.accent + '66');
      rr(ctx, x + 58, y + 104 + ph * 0.22 + i * 40, pw * 0.45, 8, 4, '#2a2d36');
      rr(ctx, x + 58, y + 118 + ph * 0.22 + i * 40, pw * 0.3, 6, 3, '#b5bac8');
    }
  } else {
    const s = Math.min(W, H) * 0.62, x = (W - s) / 2, y = (H - s) / 2;
    ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
    rr(ctx, x, y, s, s, 22, '#ffffff');
    ctx.shadowColor = 'transparent';
    rr(ctx, x + 24, y + 24, s * 0.4, 14, 6, '#1b1d24');
    ctx.font = `700 ${Math.round(s * 0.2)}px -apple-system, sans-serif`;
    ctx.fillStyle = spec.accent;
    ctx.fillText('+42 %', x + 24, y + s * 0.42);
    ctx.lineWidth = 4; ctx.strokeStyle = spec.accent; ctx.beginPath();
    for (let i = 0; i <= 8; i++) { const px = x + 24 + i * (s - 48) / 8, py = y + s * 0.82 - Math.sin(i * 0.7) * 20 - i * 9; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke();
  }
  return c.toDataURL('image/png');
}

let cache: FeedImage[] | null = null;
export function sampleImages(): FeedImage[] {
  cache ??= SPECS.map((s) => ({ src: draw(s), width: s.w, height: s.h }));
  return cache;
}
