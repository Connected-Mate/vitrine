import type { FrameKind } from '../core/state';
import { cardMetrics } from './geometry';
import { clamp, makeCanvas, roundRectPath } from './util';

/** The user's screenshot, decoded once and capped to a workable size. */
export interface SourceImage {
  id: number;
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
  /** Size of the file as dropped, before any downscale. */
  origW: number;
  origH: number;
  /** The top of the screenshot is dark: window chrome should be dark too. */
  topDark: boolean;
  hasAlpha: boolean;
  name: string;
}

export const MAX_SOURCE_SIDE = 4096;
export const SMALL_IMAGE_SIDE = 700;

let nextId = 1;

export function sourceFromDrawable(img: CanvasImageSource, w: number, h: number, name: string): SourceImage {
  const s = Math.min(1, MAX_SOURCE_SIDE / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * s));
  const ch = Math.max(1, Math.round(h * s));
  const canvas = makeCanvas(cw, ch);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, cw, ch);
  // look at a coarse copy to learn two things: dark top, transparency
  const probe = makeCanvas(24, 24);
  const pctx = probe.getContext('2d', { willReadFrequently: true })!;
  pctx.drawImage(canvas, 0, 0, 24, 24);
  const data = pctx.getImageData(0, 0, 24, 24).data;
  let hasAlpha = false;
  let topLum = 0;
  let topCount = 0;
  for (let i = 0; i < 24 * 24; i++) {
    const a = data[i * 4 + 3];
    if (a < 250) hasAlpha = true;
    if (i < 24 * 2 && a > 20) {
      topLum += (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
      topCount++;
    }
  }
  return {
    id: nextId++,
    canvas,
    w: cw,
    h: ch,
    origW: w,
    origH: h,
    topDark: topCount > 0 ? topLum / topCount < 0.42 : false,
    hasAlpha,
    name,
  };
}

/** The flat card (screenshot + frame) that gets tilted. `pad` is a transparent margin that keeps edges smooth. */
export interface Card {
  canvas: HTMLCanvasElement;
  pad: number;
  w: number;
  h: number;
}

const PAD = 6;

export function buildCard(src: SourceImage, frame: FrameKind, radius: number, maxTex: number): Card {
  // working width of the screenshot inside the card (same numbers as cardMetrics)
  const { inner } = cardMetrics(src.w, src.h, frame, maxTex);
  const tw = inner.w;
  const th = inner.h;
  const k = tw / 1000;
  const dark = src.topDark;

  if (frame === 'iphone') {
    const bezel = Math.round(30 * k);
    const W = tw + bezel * 2;
    const H = th + bezel * 2;
    const outerR = Math.min(168 * k, W / 2.4);
    const innerR = Math.max(0, outerR - bezel);
    const canvas = makeCanvas(W + PAD * 2, H + PAD * 2);
    const ctx = canvas.getContext('2d')!;
    ctx.translate(PAD, PAD);
    // body
    roundRectPath(ctx, 0, 0, W, H, outerR);
    const body = ctx.createLinearGradient(0, 0, W, H);
    body.addColorStop(0, '#3b3b40');
    body.addColorStop(0.5, '#18181b');
    body.addColorStop(1, '#2c2c30');
    ctx.fillStyle = body;
    ctx.fill();
    roundRectPath(ctx, 5 * k, 5 * k, W - 10 * k, H - 10 * k, outerR - 5 * k);
    ctx.fillStyle = '#050506';
    ctx.fill();
    // screen
    ctx.save();
    roundRectPath(ctx, bezel, bezel, tw, th, innerR);
    ctx.clip();
    ctx.fillStyle = dark ? '#000' : '#fff';
    ctx.fillRect(bezel, bezel, tw, th);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src.canvas, bezel, bezel, tw, th);
    ctx.restore();
    // dynamic island
    const iw = 262 * k;
    const ih = 76 * k;
    roundRectPath(ctx, W / 2 - iw / 2, bezel + 24 * k, iw, ih, ih / 2);
    ctx.fillStyle = '#050506';
    ctx.fill();
    return { canvas, pad: PAD, w: W, h: H };
  }

  const bar = frame === 'macos' ? Math.round(42 * k) : frame === 'browser' ? Math.round(56 * k) : 0;
  const W = tw;
  const H = th + bar;
  const r = clamp(radius, 0, 80) * k;
  const canvas = makeCanvas(W + PAD * 2, H + PAD * 2);
  const ctx = canvas.getContext('2d')!;
  ctx.translate(PAD, PAD);
  ctx.save();
  roundRectPath(ctx, 0, 0, W, H, r);
  ctx.clip();
  if (bar > 0) {
    ctx.fillStyle = dark ? '#1b1b1d' : '#ffffff';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src.canvas, 0, bar, tw, th);
  if (bar > 0) {
    ctx.fillStyle = dark ? '#28282b' : '#f3f3f4';
    ctx.fillRect(0, 0, W, bar);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(0, bar - Math.max(1, k), W, Math.max(1, k));
    const lights = ['#ff5f57', '#febc2e', '#28c840'];
    lights.forEach((c, i) => {
      ctx.beginPath();
      ctx.arc((24 + i * 21) * k, bar / 2, 6.4 * k, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    });
    if (frame === 'browser') {
      const pw = Math.min(460 * k, W * 0.5);
      const ph = 30 * k;
      roundRectPath(ctx, W / 2 - pw / 2, bar / 2 - ph / 2, pw, ph, ph / 2);
      ctx.fillStyle = dark ? '#3a3a3e' : '#e6e6e9';
      ctx.fill();
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.62)' : 'rgba(0,0,0,0.5)';
      ctx.font = `500 ${13.5 * k}px Geist, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('votre-site.com', W / 2, bar / 2 + 0.5 * k);
    }
  }
  ctx.restore();
  if (!src.hasAlpha || bar > 0) {
    // hairline so a light capture keeps an edge on a light background
    const lw = Math.max(1, 1.2 * k);
    roundRectPath(ctx, lw / 2, lw / 2, W - lw, H - lw, Math.max(0, r - lw / 2));
    ctx.lineWidth = lw;
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)';
    ctx.stroke();
  }
  return { canvas, pad: PAD, w: W, h: H };
}

const greys = new WeakMap<SourceImage, SourceImage>();

/** The same screenshot, desaturated and dimmed: the "Avant" side when there is no second image. */
export function greyCopy(src: SourceImage): SourceImage {
  const hit = greys.get(src);
  if (hit) return hit;
  const canvas = makeCanvas(src.w, src.h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src.canvas, 0, 0);
  try {
    const img = ctx.getImageData(0, 0, src.w, src.h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      // grey, a little flatter and darker
      const v = 18 + y * 0.78;
      d[i] = v + (d[i] - y) * 0.08;
      d[i + 1] = v + (d[i + 1] - y) * 0.08;
      d[i + 2] = v + 4 + (d[i + 2] - y) * 0.08;
    }
    ctx.putImageData(img, 0, 0);
  } catch {
    /* unreadable pixels: keep the plain copy */
  }
  const grey: SourceImage = { ...src, id: -src.id, canvas, name: `${src.name} (avant)` };
  greys.set(src, grey);
  return grey;
}
