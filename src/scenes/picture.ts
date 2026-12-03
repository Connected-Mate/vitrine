import type { SceneBackground } from './types';
import { hexToRgb, rgbCss } from './util';

/**
 * "Paysage": a full-bleed picture behind the capture. Six pictures made for Vitrine
 * (public/backgrounds, generated, free to use), or the user's own image put in the
 * "Fond" slot. The palette picks the picture; its colours paint a gradient while the
 * file loads, so the background is never empty.
 */

export const PICTURES = [
  { name: 'Nuit étoilée', file: 'nuit-etoilee', colors: ['#1b1440', '#3a2a6e', '#b4553a'] },
  { name: 'Orbite', file: 'orbite', colors: ['#020306', '#0d2f6e', '#6fa8e8'] },
  { name: 'Prairie', file: 'prairie', colors: ['#f0c98a', '#7d9a4a', '#3e5a2a'] },
  { name: 'Coucher sur la mer', file: 'coucher-mer', colors: ['#b38ac4', '#f07a4a', '#5a3a5e'] },
  { name: 'Montagnes', file: 'montagnes', colors: ['#9fc3ea', '#f5c39a', '#3c4f78'] },
  { name: 'Huile abstraite', file: 'huile-abstraite', colors: ['#1f4fb0', '#2fa39a', '#e8b04a'] },
];

type Entry = { img: HTMLImageElement; ready: Promise<void>; ok: boolean };
const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();

/** Called once each time a picture finishes loading (the views redraw). */
export function onPictureLoad(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function baseUrl(): string {
  const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const b = env?.BASE_URL ?? '/';
  return b.endsWith('/') ? b : `${b}/`;
}

export function pictureOf(palette: readonly string[]): (typeof PICTURES)[number] {
  const first = (palette[0] ?? '').toLowerCase();
  return PICTURES.find((p) => p.colors[0] === first) ?? PICTURES[0];
}

function load(file: string): Entry | null {
  if (typeof Image === 'undefined') return null;
  let e = cache.get(file);
  if (e) return e;
  const img = new Image();
  img.decoding = 'async';
  const entry: Entry = { img, ok: false, ready: Promise.resolve() };
  entry.ready = new Promise<void>((resolve) => {
    img.onload = () => {
      entry.ok = true;
      resolve();
      listeners.forEach((cb) => cb());
    };
    img.onerror = () => resolve();
  });
  img.src = `${baseUrl()}backgrounds/${file}.webp`;
  cache.set(file, entry);
  return entry;
}

/** Resolves when the picture of this palette is drawable (or failed: the gradient stays). */
export function pictureReady(palette: readonly string[]): Promise<void> {
  return load(pictureOf(palette).file)?.ready ?? Promise.resolve();
}

/** Draw an image so it covers w x h (centred crop). */
export function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, w: number, h: number, ax = 0.5, ay = 0.5): void {
  const iw = (img as HTMLImageElement).naturalWidth || img.width;
  const ih = (img as HTMLImageElement).naturalHeight || img.height;
  if (!iw || !ih) return;
  const s = Math.max(w / iw, h / ih);
  const dw = iw * s, dh = ih * s;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (w - dw) * ax, (h - dh) * ay, dw, dh);
  ctx.restore();
}

export const picture: SceneBackground = {
  id: 'picture',
  name: 'Image',
  animated: false,
  defaultPalette: PICTURES[0].colors,
  palettes: PICTURES.map((p) => ({ name: p.name, colors: p.colors })),
  draw(ctx, w, h, o) {
    if (o.backdrop) return drawCover(ctx, o.backdrop, w, h);
    const pic = pictureOf(o.palette);
    const e = load(pic.file);
    if (e?.ok) return drawCover(ctx, e.img, w, h);
    const [a, b, c] = pic.colors.map(hexToRgb);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgbCss(a));
    g.addColorStop(0.6, rgbCss(b));
    g.addColorStop(1, rgbCss(c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  },
};
