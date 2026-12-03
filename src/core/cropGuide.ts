import { NETWORK_LABEL, type Composition, type Format, type Rect } from './formats';

/**
 * Where a network crops what it shows, so the visual can keep the important part
 * inside ("Zone visible sur X").
 *
 * X (research in formats.ts, plus Alex's composer screenshot):
 *  - feed carousel (2 images or more): each slide shown whole between 3:4 and 4:3,
 *    wider slides lose their sides;
 *  - feed single image: shown whole between 3:4 and 2:1;
 *  - composer, 2 images: two tiles side by side, each cropped to ≈ 0.86:1.
 * Instagram story / reel: the bands covered by the app (Format.safe).
 */

/** Allowed width / height range of one shown image; min === max = a fixed box. */
export interface AspectRange {
  min: number;
  max: number;
}

export const X_FEED_CAROUSEL: AspectRange = { min: 3 / 4, max: 4 / 3 };
export const X_FEED_SINGLE: AspectRange = { min: 3 / 4, max: 2 };
/** One of the two tiles of X's composer preview (measured ≈ 0.86:1). */
export const X_COMPOSER_TILE: AspectRange = { min: 0.86, max: 0.86 };

/** The centred part of `r` that a viewer with this aspect range shows (crop of the excess only). */
export function cropToAspect(r: Rect, range: AspectRange): Rect {
  const a = r.w / r.h;
  if (a > range.max) {
    const w = r.h * range.max;
    return { x: r.x + (r.w - w) / 2, y: r.y, w, h: r.h };
  }
  if (a < range.min) {
    const h = r.w / range.min;
    return { x: r.x, y: r.y + (r.h - h) / 2, w: r.w, h };
  }
  return { ...r };
}

export function intersect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.w, b.x + b.w);
  const bt = Math.min(a.y + a.h, b.y + b.h);
  return { x, y, w: Math.max(0, r - x), h: Math.max(0, bt - y) };
}

/** The viewers that crop one image of this format (several: the shown part is what all of them show). */
export function viewersOf(f: Format): AspectRange[] {
  if (f.network !== 'x') return [];
  const n = f.split ?? 1;
  if (n > 1) return n === 2 ? [X_FEED_CAROUSEL, X_COMPOSER_TILE] : [X_FEED_CAROUSEL];
  return [X_FEED_SINGLE];
}

export interface CropGuide {
  /** Shown part of each image, in pixels of the whole visual (one per tile). */
  rects: Rect[];
  /** Outer box of the shown parts: what auto-fit keeps the capture inside. */
  envelope: Rect;
  /** "Zone visible sur X". */
  label: string;
  /** Network name, for messages. */
  network: string;
}

const same = (a: Rect, b: Rect) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;

/** The crop guide of a format, or null when nothing of it is cropped. */
export function cropGuideFor(f: Format, comp: Composition): CropGuide | null {
  const viewers = viewersOf(f);
  const rects = comp.tiles.map((t) => {
    let r: Rect = { ...t };
    for (const v of viewers) r = intersect(r, cropToAspect(t, v));
    if (f.safe) r = intersect(r, { x: t.x, y: t.y + f.safe.top, w: t.w, h: t.h - f.safe.top - f.safe.bottom });
    return r;
  });
  if (rects.every((r, i) => same(r, comp.tiles[i]))) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const envelope = { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
  const network = NETWORK_LABEL[f.network];
  return { rects, envelope, label: `Zone visible sur ${network}`, network };
}

/** Is the guide on by default for this format? X only (the other crops are shown anyway). */
export const guideOnByDefault = (f: Format) => f.network === 'x';
