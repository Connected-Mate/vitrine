/** Small drawing helpers of the recipe scenes: icon, ribbon, button, words that fit, hand-drawn arrow. */
import type { Projected } from './warp';
import { roundRectPath } from './util';

export const SANS = 'Geist, system-ui, -apple-system, sans-serif';
export const MONO = "'Geist Mono', ui-monospace, 'SF Mono', Menlo, monospace";
export const SERIF = "Didot, 'Bodoni 72', 'Bodoni MT', 'Playfair Display', Georgia, 'Times New Roman', serif";

export function setSpacing(ctx: CanvasRenderingContext2D, px: number): void {
  if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${px}px`;
}

/** Words wrapped into at most `maxLines` lines of `maxW`, shrinking the size until they fit. */
export function fitLines(ctx: CanvasRenderingContext2D, text: string, font: (fs: number) => string, maxW: number, maxLines: number, fs0: number, minFs: number, spacing = 0): { fs: number; lines: string[] } {
  let fs = fs0;
  let lines: string[] = [];
  for (let i = 0; i < 24; i++) {
    ctx.font = font(fs);
    setSpacing(ctx, spacing * fs);
    lines = wrapWords(ctx, text, maxW);
    const widest = lines.reduce((w, l) => Math.max(w, ctx.measureText(l).width), 0);
    if ((lines.length <= maxLines && widest <= maxW) || fs <= minFs) break;
    fs = Math.max(minFs, fs * 0.92);
  }
  setSpacing(ctx, 0);
  return { fs, lines: lines.slice(0, maxLines) };
}

export function wrapWords(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const probe = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(probe).width > maxW) {
        out.push(line);
        line = word;
      } else line = probe;
    }
    if (line) out.push(line);
  }
  return out;
}

/** An app icon: rounded square (iOS-like corner), soft shadow, faint top gloss. */
export function drawIcon(ctx: CanvasRenderingContext2D, img: CanvasImageSource, crop: { x: number; y: number; w: number; h: number }, x: number, y: number, s: number, shadow = 1): void {
  const r = s * 0.225;
  ctx.save();
  roundRectPath(ctx, x, y, s, s, r);
  ctx.shadowColor = `rgba(0,0,0,${0.28 * shadow})`;
  ctx.shadowBlur = s * 0.18;
  ctx.shadowOffsetY = s * 0.06;
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRectPath(ctx, x, y, s, s, r);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, x, y, s, s);
  const g = ctx.createLinearGradient(0, y, 0, y + s);
  g.addColorStop(0, 'rgba(255,255,255,0.22)');
  g.addColorStop(0.45, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, s, s);
  ctx.restore();
  ctx.save();
  roundRectPath(ctx, x + 0.5, y + 0.5, s - 1, s - 1, r);
  ctx.lineWidth = Math.max(1, s * 0.008);
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.stroke();
  ctx.restore();
}

/** Generic dark pill with a download arrow (never an official store badge). Returns its width. */
export function drawCta(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, h: number, maxW: number, align: 'left' | 'center'): number {
  ctx.save();
  const fs = h * 0.36;
  ctx.font = `600 ${fs}px ${SANS}`;
  const icon = h * 0.42;
  const padX = h * 0.42;
  const tw = Math.min(ctx.measureText(text).width, maxW - padX * 2 - icon - h * 0.22);
  const w = padX * 2 + icon + h * 0.22 + tw;
  const x0 = align === 'center' ? x - w / 2 : x;
  roundRectPath(ctx, x0, y, w, h, h * 0.28);
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = h * 0.4;
  ctx.shadowOffsetY = h * 0.08;
  ctx.fillStyle = '#0d0d0f';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = Math.max(1, h * 0.02);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.stroke();
  // round download glyph
  const cx = x0 + padX + icon / 2, cy = y + h / 2;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.2, h * 0.045);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, icon / 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - icon * 0.22);
  ctx.lineTo(cx, cy + icon * 0.2);
  ctx.moveTo(cx - icon * 0.17, cy + icon * 0.04);
  ctx.lineTo(cx, cy + icon * 0.21);
  ctx.lineTo(cx + icon * 0.17, cy + icon * 0.04);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x0 + padX + icon + h * 0.22, cy + fs * 0.04, tw);
  ctx.restore();
  return w;
}

/** Diagonal ribbon across the top-left corner. */
export function drawRibbon(ctx: CanvasRenderingContext2D, text: string, unit: number): void {
  const d = unit * 0.15;
  const bw = unit * 0.07;
  ctx.save();
  ctx.rotate(-Math.PI / 4);
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = unit * 0.02;
  ctx.shadowOffsetY = unit * 0.006;
  ctx.fillStyle = '#e3262e';
  ctx.fillRect(-d * 3, d - bw / 2, d * 6, bw);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(-d * 3, d - bw / 2 + unit * 0.004, d * 6, Math.max(1, unit * 0.0015));
  ctx.fillRect(-d * 3, d + bw / 2 - unit * 0.0055, d * 6, Math.max(1, unit * 0.0015));
  const visible = d * 2 * 0.82;
  const { fs } = fitLines(ctx, text.toUpperCase(), (s) => `700 ${s}px ${SANS}`, visible, 1, bw * 0.44, bw * 0.2, 0.06);
  ctx.font = `700 ${fs}px ${SANS}`;
  setSpacing(ctx, fs * 0.06);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), 0, d + fs * 0.05, visible);
  setSpacing(ctx, 0);
  ctx.restore();
}

/** Thin curved arrow drawn by hand, from (x0, y0) to (x1, y1), arching up by `lift`. */
export function drawHandArrow(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, lift: number, width: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const cx = (x0 + x1) / 2 - (x1 - x0) * 0.08, cy = Math.min(y0, y1) - lift;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.stroke();
  // head: two strokes along the end tangent
  const a = Math.atan2(y1 - cy, x1 - cx);
  const L = Math.max(width * 5, Math.hypot(x1 - x0, y1 - y0) * 0.12);
  ctx.beginPath();
  ctx.moveTo(x1 - L * Math.cos(a - 0.5), y1 - L * Math.sin(a - 0.5));
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 - L * Math.cos(a + 0.55), y1 - L * Math.sin(a + 0.55));
  ctx.stroke();
  ctx.restore();
}

/** Outline of a rounded card after projection (corners sampled), for the edge light. */
export function projectedRoundRect(map: (u: number, v: number) => Projected, cw: number, ch: number, r: number): { x: number; y: number }[] {
  const rx = Math.min(0.5, r / cw), ry = Math.min(0.5, r / ch);
  const pts: { x: number; y: number }[] = [];
  const corner = (cu: number, cv: number, a0: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + (i / 6) * (Math.PI / 2);
      const p = map(cu + Math.cos(a) * rx, cv + Math.sin(a) * ry);
      pts.push({ x: p.x, y: p.y });
    }
  };
  corner(1 - rx, ry, -Math.PI / 2);
  corner(1 - rx, 1 - ry, 0);
  corner(rx, 1 - ry, Math.PI / 2);
  corner(rx, ry, Math.PI);
  return pts;
}
