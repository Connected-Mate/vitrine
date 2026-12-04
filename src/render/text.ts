import type { Style } from '../core/state';
import type { Rect } from '../core/formats';
import type { Tone } from './backgrounds';
import { css, roundRectPath } from './util';

const SANS = 'Geist, system-ui, -apple-system, sans-serif';

function setSpacing(ctx: CanvasRenderingContext2D, px: number): void {
  if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${px}px`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const probe = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(probe).width > maxW) {
        out.push(line);
        line = word;
      } else {
        line = probe;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export interface TextLayout {
  /** Where the capture may sit once the text has taken its place. */
  region: Rect;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export function resolveTextPos(style: Style, W: number, H: number): 'left' | 'top' | 'bottom' {
  if (style.textPos !== 'auto') return style.textPos;
  return W / H >= 1.25 ? 'left' : 'top';
}

/**
 * Measure the headline block and return both its drawing routine and the space left for the capture.
 * `textFrac`: for a split post, the share of the width taken by the first image, so a left-hand
 * headline stays inside it and never crosses a seam.
 * `textBand`: for a grid post, the vertical band of the first image (0..1 of H): a left-hand
 * headline is centred in it, so it never crosses the gutter below the first image.
 */
export function layoutText(ctx: CanvasRenderingContext2D, W: number, H: number, style: Style, tone: Tone, accent: string, textFrac?: number, textBand?: { y: number; h: number }): TextLayout | null {
  const headline = style.headline.trim();
  const subline = style.subline.trim();
  const badge = style.badge.trim();
  if (!style.textOn || (!headline && !subline && !badge)) return null;
  const short = Math.min(W, H);
  const m = 0.075 * short;
  const pos = resolveTextPos(style, W, H);
  const split = !!textFrac && textFrac < 1;
  const firstW = split ? textFrac! * W : W;
  const maxW = pos === 'left' ? (split ? firstW - 2 * m : Math.min(0.43 * W, 0.78 * H) - m) : (split ? firstW : W) - 2 * m;
  const bandH = split && textBand ? textBand.h * H : H;
  let fs = pos === 'left' ? Math.min(maxW / 6.2, bandH * 0.135) : Math.min((split ? firstW : W) * 0.09, H * 0.066);
  const headFont = (s: number) => `600 ${s}px ${SANS}`;

  let headLines: string[] = [];
  for (let i = 0; i < 14; i++) {
    ctx.font = headFont(fs);
    setSpacing(ctx, -0.035 * fs);
    headLines = headline ? wrap(ctx, headline, maxW) : [];
    const widest = headLines.reduce((w, l) => Math.max(w, ctx.measureText(l).width), 0);
    if (headLines.length <= (pos === 'left' ? 4 : 2) && widest <= maxW) break;
    fs *= 0.9;
  }
  const fs2 = Math.max(fs * 0.36, short * 0.022);
  ctx.font = `400 ${fs2}px ${SANS}`;
  setSpacing(ctx, -0.01 * fs2);
  const subLines = subline ? wrap(ctx, subline, maxW * 0.96).slice(0, 4) : [];
  const fs3 = fs2 * 0.86;
  const badgeH = fs3 * 2.3;

  const headH = headLines.length * fs * 1.04;
  const subH = subLines.length * fs2 * 1.38;
  const gap1 = headLines.length && subLines.length ? fs * 0.34 : 0;
  const gap2 = badge && (headLines.length || subLines.length) ? fs * 0.6 : 0;
  const total = headH + gap1 + subH + gap2 + (badge ? badgeH : 0);

  let x = m;
  let y0: number;
  let region: Rect;
  if (pos === 'left') {
    y0 = split && textBand ? textBand.y * H + Math.max(m * 0.5, (textBand.h * H - total) / 2) : (H - total) / 2;
    const rx = split ? firstW : m + maxW + m * 0.4;
    region = { x: rx, y: 0, w: W - rx, h: H };
  } else if (pos === 'top') {
    y0 = m;
    const ry = y0 + total + m * 0.5;
    region = { x: 0, y: ry, w: W, h: Math.max(H * 0.2, H - ry) };
  } else {
    y0 = H - m - total;
    region = { x: 0, y: 0, w: W, h: Math.max(H * 0.2, y0 - m * 0.5) };
  }

  const draw = (c: CanvasRenderingContext2D) => {
    c.save();
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    let y = y0;
    c.font = headFont(fs);
    setSpacing(c, -0.035 * fs);
    c.fillStyle = tone.ink;
    for (const line of headLines) {
      c.fillText(line, x, y + fs * 0.86);
      y += fs * 1.04;
    }
    y += gap1;
    c.font = `400 ${fs2}px ${SANS}`;
    setSpacing(c, -0.01 * fs2);
    c.fillStyle = tone.muted;
    for (const line of subLines) {
      c.fillText(line, x, y + fs2 * 1.0);
      y += fs2 * 1.38;
    }
    y += gap2;
    if (badge) {
      c.font = `500 ${fs3}px ${SANS}`;
      setSpacing(c, 0);
      const dot = fs3 * 0.5;
      const padX = badgeH * 0.42;
      const tw = Math.min(c.measureText(badge).width, maxW - padX * 2 - dot * 2);
      const bw = tw + padX * 2 + dot * 1.9;
      roundRectPath(c, x, y, bw, badgeH, badgeH / 2);
      c.fillStyle = tone.ink;
      c.fill();
      c.beginPath();
      c.arc(x + padX + dot / 2, y + badgeH / 2, dot / 2, 0, Math.PI * 2);
      c.fillStyle = accent;
      c.fill();
      c.fillStyle = css(tone.paper);
      c.textBaseline = 'middle';
      c.fillText(badge, x + padX + dot * 1.9, y + badgeH / 2 + fs3 * 0.04, tw);
    }
    setSpacing(c, 0);
    c.restore();
  };
  setSpacing(ctx, 0);
  return { region, draw };
}
