import { getBackground, onPictureLoad, type SceneBackground, type SceneId } from '../scenes';
import type { Style } from '../core/state';
import type { SourceImage } from './card';
import { makeCanvas, type RGB } from './util';

/**
 * Thin bridge to the scene backgrounds (src/scenes): picks the background and
 * palette a style asks for, and tells the text which ink reads well on it.
 */

export function backgroundOf(style: Pick<Style, 'bg'>): SceneBackground {
  return getBackground(style.bg);
}

/** Colours of the palette chosen for this background ('' or unknown name = its default). */
export function paletteOf(style: Pick<Style, 'bg' | 'palette'>): string[] {
  const bg = backgroundOf(style);
  return bg.palettes.find((p) => p.name === style.palette)?.colors ?? bg.defaultPalette;
}

export function isAnimated(bg: SceneId): boolean {
  return getBackground(bg).animated;
}

export function drawBackground(ctx: CanvasRenderingContext2D, W: number, H: number, style: Style, src: SourceImage | null, t: number, backdrop?: HTMLCanvasElement): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  backgroundOf(style).draw(ctx, W, H, {
    time: t,
    palette: paletteOf(style),
    seed: 7,
    intensity: Math.min(1, Math.max(0, style.intensity / 100)),
    source: src?.canvas,
    backdrop,
  });
  ctx.restore();
}

export interface Tone {
  dark: boolean;
  paper: RGB;
  ink: string;
  muted: string;
}

const toneCache = new Map<string, Tone>();

/** Is the background dark where text goes? Measured on a small render, cached per look. */
export function toneOf(style: Style, W: number, H: number, src: SourceImage | null): Tone {
  const aspect = Math.round((W / H) * 20) / 20;
  const key = [style.bg, style.palette, Math.round(style.intensity / 10), aspect, src?.id ?? 0].join('|');
  const hit = toneCache.get(key);
  if (hit) return hit;
  const w = 48;
  const h = Math.max(8, Math.round(w / aspect));
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  drawBackground(ctx, w, h, style, src, 0);
  const d = ctx.getImageData(0, 0, w, h).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i];
    g += d[i + 1];
    b += d[i + 2];
  }
  const n = d.length / 4;
  const paper: RGB = [r / n, g / n, b / n];
  const lum = (0.2126 * paper[0] + 0.7152 * paper[1] + 0.0722 * paper[2]) / 255;
  const dark = lum < 0.55;
  const tone: Tone = dark
    ? { dark, paper, ink: '#ffffff', muted: 'rgba(255,255,255,0.68)' }
    : { dark, paper, ink: '#141416', muted: 'rgba(20,20,22,0.58)' };
  if (toneCache.size > 64) toneCache.clear();
  toneCache.set(key, tone);
  return tone;
}

/** Bumped when the web fonts finish loading, so cached text is redrawn with the right face. */
let fontEpoch = 0;
export function bumpFontEpoch(): void {
  fontEpoch++;
}

/** Event fired on window when a background picture has loaded: views redraw. */
export const ASSET_EVENT = 'vitrine:asset';
onPictureLoad(() => {
  toneCache.clear();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(ASSET_EVENT));
});
export function getFontEpoch(): number {
  return fontEpoch;
}
