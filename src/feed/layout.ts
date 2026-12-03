export interface FeedImage {
  src: string;
  width: number;
  height: number;
}

export const MAX_IMAGES = 4;

/** Width / height, safe for broken sizes. */
export function ratioOf(img: Pick<FeedImage, 'width' | 'height'>): number {
  const r = img.width / img.height;
  return Number.isFinite(r) && r > 0 ? r : 1;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number) => Math.round(v * 1000) / 1000;

/* ---------------- X ---------------- */

/** Tallest a single image may be in the X timeline before it is cropped (3:4). */
export const X_MIN_RATIO = 0.75;
/** Widest: very wide panoramas still get a minimum height. */
export const X_MAX_RATIO = 2.4;
/** Gap between tiles of a multi-image post, in CSS pixels. */
export const X_GAP = 4;

export interface XMediaLayout {
  kind: 'none' | 'single' | 'strip';
  /** Width / height of every tile (all tiles share one height in the strip). */
  aspect: number;
  /** CSS width of one tile. */
  tileWidth: string;
  /** More tiles than fit: the strip scrolls sideways and the next tile peeks in. */
  scrollable: boolean;
  /** Image cropped (top and bottom or sides) to fit the tile. */
  cropped: boolean[];
}

export function xMediaLayout(images: Pick<FeedImage, 'width' | 'height'>[]): XMediaLayout {
  const list = images.slice(0, MAX_IMAGES);
  const n = list.length;
  if (n === 0) return { kind: 'none', aspect: 1, tileWidth: '0', scrollable: false, cropped: [] };
  if (n === 1) {
    const r = ratioOf(list[0]);
    const aspect = clamp(r, X_MIN_RATIO, X_MAX_RATIO);
    return { kind: 'single', aspect: round(aspect), tileWidth: '100%', scrollable: false, cropped: [Math.abs(aspect - r) > 0.001] };
  }
  // Several images: one row of same-height rounded tiles. Landscape shots are squared off,
  // portrait ones keep up to 3:4.
  const avg = list.reduce((s, i) => s + ratioOf(i), 0) / n;
  const aspect = round(clamp(avg, X_MIN_RATIO, 1));
  const tileWidth = n === 2 ? `calc((100% - ${X_GAP}px) / 2)` : '44%';
  return {
    kind: 'strip',
    aspect,
    tileWidth,
    scrollable: n > 2,
    cropped: list.map((i) => Math.abs(ratioOf(i) - aspect) > 0.02),
  };
}

/* ---------------- LinkedIn ---------------- */

export const LI_MIN_RATIO = 0.8; // 4:5
export const LI_MAX_RATIO = 1.91;
export const LI_GAP = 2;

export interface LinkedInMediaLayout {
  kind: 'none' | 'single' | 'pair' | 'hero-top' | 'hero-left' | 'grid';
  /** Width / height of the whole media block. */
  aspect: number;
  columns: string;
  rows: string;
  /** grid-template-areas, one quoted row per entry. */
  areas: string[];
  /** Grid area name for each image, in post order. */
  cells: string[];
}

export function linkedInMediaLayout(images: Pick<FeedImage, 'width' | 'height'>[]): LinkedInMediaLayout {
  const list = images.slice(0, MAX_IMAGES);
  const n = list.length;
  switch (n) {
    case 0:
      return { kind: 'none', aspect: 1, columns: '1fr', rows: '1fr', areas: [], cells: [] };
    case 1:
      return { kind: 'single', aspect: round(clamp(ratioOf(list[0]), LI_MIN_RATIO, LI_MAX_RATIO)), columns: '1fr', rows: '1fr', areas: ['a'], cells: ['a'] };
    case 2:
      return { kind: 'pair', aspect: 2, columns: '1fr 1fr', rows: '1fr', areas: ['a b'], cells: ['a', 'b'] };
    case 3:
      // One big image and two small: on top when the first is landscape, on the left when portrait.
      return ratioOf(list[0]) >= 1
        ? { kind: 'hero-top', aspect: 1, columns: '1fr 1fr', rows: '1.4fr 1fr', areas: ['a a', 'b c'], cells: ['a', 'b', 'c'] }
        : { kind: 'hero-left', aspect: 1, columns: '2fr 1fr', rows: '1fr 1fr', areas: ['a b', 'a c'], cells: ['a', 'b', 'c'] };
    default:
      return { kind: 'grid', aspect: 1, columns: '1fr 1fr', rows: '1fr 1fr', areas: ['a b', 'c d'], cells: ['a', 'b', 'c', 'd'] };
  }
}
