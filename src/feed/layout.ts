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
/** Gap between two carousel slides, in CSS pixels. */
export const X_GAP = 4;
/** Carousel slides are shown whole between 3:4 and 4:3; beyond, they are cropped (16:9 loses its sides). */
export const X_CAROUSEL_MIN_RATIO = 0.75;
export const X_CAROUSEL_MAX_RATIO = 4 / 3;
/**
 * Width of the next slide's sliver plus the gap, in CSS pixels. In the ~318px wide
 * mobile post body, a slide is then 272px wide: X_FEED.tileWidth in core/formats.
 */
export const X_PEEK = 46;

export interface XMediaLayout {
  kind: 'none' | 'single' | 'carousel';
  /** Width / height of every slide (all slides share one size). */
  aspect: number;
  /** CSS width of one slide. */
  tileWidth: string;
  /** Several slides: the carousel scrolls sideways and the next slide peeks in. */
  scrollable: boolean;
  /** Image cropped (top and bottom or sides) to fit its slide. */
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
  // Several images: a swipe carousel. One slide almost the full width, a sliver of the
  // next on the right. The first image sets the slide shape, kept whole within 3:4…4:3.
  const aspect = round(clamp(ratioOf(list[0]), X_CAROUSEL_MIN_RATIO, X_CAROUSEL_MAX_RATIO));
  return {
    kind: 'carousel',
    aspect,
    tileWidth: `calc(100% - ${X_PEEK}px)`,
    scrollable: true,
    cropped: list.map((i) => Math.abs(ratioOf(i) - aspect) > 0.02),
  };
}

/* ---------------- Instagram ---------------- */

/** Instagram feed posts: from 3:4 (tallest) to 1.91:1 (widest). */
export const IG_MIN_RATIO = 0.75;
export const IG_MAX_RATIO = 1.91;

export interface InstagramMediaLayout {
  kind: 'none' | 'single' | 'carousel';
  /** Width / height of the post (every slide shares the first one's shape). */
  aspect: number;
  /** One dot per slide under the image; 0 for a single image. */
  dots: number;
  cropped: boolean[];
}

export function instagramMediaLayout(images: Pick<FeedImage, 'width' | 'height'>[]): InstagramMediaLayout {
  const list = images.slice(0, MAX_IMAGES);
  const n = list.length;
  if (n === 0) return { kind: 'none', aspect: 1, dots: 0, cropped: [] };
  const aspect = round(clamp(ratioOf(list[0]), IG_MIN_RATIO, IG_MAX_RATIO));
  return {
    kind: n === 1 ? 'single' : 'carousel',
    aspect,
    dots: n === 1 ? 0 : n,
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

/** LinkedIn document (PDF) carousel: one page at a time, page counter "1 / N". */
export interface LinkedInDocumentLayout {
  pages: number;
  /** Width / height of a page. */
  aspect: number;
  counter: string;
}

export function linkedInDocumentLayout(images: Pick<FeedImage, 'width' | 'height'>[], page = 0): LinkedInDocumentLayout {
  const n = images.length;
  if (n === 0) return { pages: 0, aspect: 1, counter: '' };
  const i = clamp(Math.round(page), 0, n - 1);
  return { pages: n, aspect: round(ratioOf(images[0])), counter: `${i + 1} / ${n}` };
}
