export type Network =
  | 'x'
  | 'instagram'
  | 'linkedin'
  | 'threads'
  | 'facebook'
  | 'bluesky'
  | 'mastodon'
  | 'youtube'
  | 'producthunt'
  | 'dribbble'
  | 'github'
  | 'appstore'
  | 'googleplay'
  | 'web';

/** How the images of a split format are shown once posted. */
export type SplitKind =
  /** X: swipe carousel, one slide visible and a sliver of the next. */
  | 'carousel'
  /** Instagram: seamless panorama carousel, one slide at a time with dots. */
  | 'panorama'
  /** LinkedIn: document (PDF) carousel, one page at a time with a page counter. */
  | 'document';

export interface Format {
  id: string;
  network: Network;
  name: string;
  /** Size of ONE exported image, in pixels. */
  w: number;
  h: number;
  /** Number of consecutive images the visual is cut into (carousel). */
  split?: number;
  /** How a split format is shown once posted. */
  splitKind?: SplitKind;
  /** Bands, in exported pixels, covered by the app's own interface (stories, reels). */
  safe?: { top: number; bottom: number };
}

export const NETWORK_LABEL: Record<Network, string> = {
  x: 'X',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  threads: 'Threads',
  facebook: 'Facebook',
  bluesky: 'Bluesky',
  mastodon: 'Mastodon',
  youtube: 'YouTube',
  producthunt: 'Product Hunt',
  dribbble: 'Dribbble',
  github: 'GitHub',
  appstore: 'App Store',
  googleplay: 'Google Play',
  web: 'Web',
};

/** Order of the networks in the format picker. */
export const NETWORKS: Network[] = [
  'x', 'instagram', 'linkedin', 'threads', 'facebook', 'bluesky', 'mastodon',
  'youtube', 'producthunt', 'dribbble', 'github', 'appstore', 'googleplay', 'web',
];

/*
 * X split formats.
 * X now shows several images of a post as a swipe carousel: one slide almost the
 * full width, a sliver of the next one on the right. Slides are shown uncropped
 * between roughly 3:4 and 4:3 (4:5 and 20:17 tested); a 16:9 slide is cropped on
 * the sides. In the composer, 2 images sit side by side as two tiles of ≈ 0.86–0.88:1
 * (Alex's composer screenshot). So:
 *  - ×2 (default): two 7:8 slides, 1080×1234 each, joined visual 2160×1234, cut at x=1080.
 *    7:8 (0.875) is shown whole both in the composer's two tiles and in the feed
 *    carousel, so what the canvas shows (two blocks) is exactly what X shows.
 *  - ×2 haut: two 4:5 slides, 2160×1350 overall (1.6:1), for tall captures.
 *  - ×3 and ×4: 3:4 slides (1080×1440), the tallest shown whole, so the joined
 *    picture stays as narrow as a horizontal strip can be (2.25:1 for ×3, 3:1 for ×4).
 * Tiles stay a horizontal strip rather than a 2×2 grid: the carousel is swiped
 * sideways, so the sliver of slide N+1 seen next to slide N must continue the
 * picture to its right. In a grid, slide 2 → 3 would jump back to the left edge.
 */
export const FORMATS: Format[] = [
  { id: 'x-single', network: 'x', name: 'Paysage 16:9', w: 1600, h: 900 },
  { id: 'x-square', network: 'x', name: 'Carré 1:1', w: 1080, h: 1080 },
  { id: 'x-portrait', network: 'x', name: 'Portrait 4:5', w: 1080, h: 1350 },
  { id: 'x-split-2', network: 'x', name: 'Carrousel en 2', w: 1080, h: 1234, split: 2, splitKind: 'carousel' },
  { id: 'x-split-2-tall', network: 'x', name: 'Carrousel en 2 portraits', w: 1080, h: 1350, split: 2, splitKind: 'carousel' },
  { id: 'x-split-3', network: 'x', name: 'Carrousel en 3', w: 1080, h: 1440, split: 3, splitKind: 'carousel' },
  { id: 'x-split-4', network: 'x', name: 'Carrousel en 4 (étapes)', w: 1080, h: 1440, split: 4, splitKind: 'carousel' },

  { id: 'instagram-square', network: 'instagram', name: 'Carré', w: 1080, h: 1080 },
  { id: 'instagram-portrait', network: 'instagram', name: 'Portrait 4:5', w: 1080, h: 1350 },
  { id: 'instagram-tall', network: 'instagram', name: 'Portrait 3:4', w: 1080, h: 1440 },
  { id: 'instagram-story', network: 'instagram', name: 'Story / Reel', w: 1080, h: 1920, safe: { top: 250, bottom: 420 } },
  { id: 'instagram-split-2', network: 'instagram', name: 'Panorama en 2', w: 1080, h: 1350, split: 2, splitKind: 'panorama' },
  { id: 'instagram-split-3', network: 'instagram', name: 'Panorama en 3', w: 1080, h: 1350, split: 3, splitKind: 'panorama' },
  { id: 'instagram-split-4', network: 'instagram', name: 'Panorama en 4', w: 1080, h: 1350, split: 4, splitKind: 'panorama' },

  { id: 'linkedin-landscape', network: 'linkedin', name: 'Paysage (lien)', w: 1200, h: 627 },
  { id: 'linkedin-square', network: 'linkedin', name: 'Carré', w: 1200, h: 1200 },
  { id: 'linkedin-portrait', network: 'linkedin', name: 'Portrait 4:5', w: 1080, h: 1350 },
  { id: 'linkedin-carousel', network: 'linkedin', name: 'Carrousel (document)', w: 1080, h: 1350, split: 3, splitKind: 'document' },

  { id: 'threads-square', network: 'threads', name: 'Carré', w: 1080, h: 1080 },
  { id: 'threads-portrait', network: 'threads', name: 'Portrait 4:5', w: 1080, h: 1350 },
  { id: 'facebook-square', network: 'facebook', name: 'Carré', w: 1080, h: 1080 },
  { id: 'facebook-portrait', network: 'facebook', name: 'Portrait 4:5', w: 1080, h: 1350 },
  { id: 'bluesky-landscape', network: 'bluesky', name: 'Paysage 16:9', w: 1200, h: 675 },
  { id: 'bluesky-square', network: 'bluesky', name: 'Carré', w: 1080, h: 1080 },
  { id: 'mastodon-square', network: 'mastodon', name: 'Carré', w: 1280, h: 1280 },
  { id: 'youtube-thumbnail', network: 'youtube', name: 'Miniature', w: 1280, h: 720 },
  { id: 'product-hunt', network: 'producthunt', name: 'Galerie', w: 1270, h: 760 },
  { id: 'dribbble-shot', network: 'dribbble', name: 'Shot 4:3', w: 1600, h: 1200 },
  { id: 'github-social', network: 'github', name: 'Aperçu social', w: 1280, h: 640 },
  { id: 'appstore-69', network: 'appstore', name: 'iPhone 6,9″', w: 1320, h: 2868 },
  { id: 'appstore-63', network: 'appstore', name: 'iPhone 6,3″', w: 1206, h: 2622 },
  { id: 'googleplay-feature', network: 'googleplay', name: 'Bannière', w: 1024, h: 500 },
  { id: 'open-graph', network: 'web', name: 'Open Graph', w: 1200, h: 630 },
];

export const FORMAT_BY_ID: Record<string, Format> = Object.fromEntries(FORMATS.map((f) => [f.id, f]));

/** How X lays out several images of one post in the feed (swipe carousel). */
export const X_FEED = {
  /** Empty space between two slides, in feed pixels. */
  gap: 4,
  /** Hairline X draws around each slide, in feed pixels. */
  border: 1,
  /** Width of one carousel slide in the mobile feed (≈390px screen), in feed pixels. */
  tileWidth: 272,
  maxImages: 4,
  maxSide: 4096,
} as const;

/** Feed pixels that separate the visible picture of two neighbouring slides: border + gap + border. */
export const X_SEAM_FEED_PX = X_FEED.border + X_FEED.gap + X_FEED.border;

/**
 * Pixels of the visual hidden behind the seam between two X carousel slides.
 * Off by default: the carousel shows slides one by one. When on, the 6 feed pixels
 * between two slides (border, gap, border) are skipped in the same proportion of the
 * exported image, so the peek of the next slide continues the picture exactly.
 */
export function splitGapPx(tileW: number, compensate = true): number {
  if (!compensate) return 0;
  return Math.round((tileW * X_SEAM_FEED_PX) / X_FEED.tileWidth);
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Composition {
  /** Size of the whole visual, gaps included. */
  W: number;
  H: number;
  gap: number;
  /** Where each exported image sits inside the whole visual, in post order. */
  tiles: Rect[];
}

/** Only X has a visible seam between slides; Instagram and LinkedIn carousels are seamless. */
export const hasSeam = (f: Format) => f.network === 'x' && (f.split ?? 1) > 1;

export function composition(f: Format, compensate = false): Composition {
  const n = Math.min(X_FEED.maxImages, Math.max(1, f.split ?? 1));
  const gap = n > 1 && hasSeam(f) ? splitGapPx(f.w, compensate) : 0;
  const tiles: Rect[] = [];
  for (let i = 0; i < n; i++) tiles.push({ x: i * (f.w + gap), y: 0, w: f.w, h: f.h });
  return { W: n * f.w + (n - 1) * gap, H: f.h, gap, tiles };
}

/** File names in post order: x-split-3_1.png, x-split-3_2.png… or x-single.png. */
export function exportFileNames(f: Format, ext: 'png' | 'jpg'): string[] {
  const n = Math.max(1, f.split ?? 1);
  if (n === 1) return [`${f.id}.${ext}`];
  return Array.from({ length: n }, (_, i) => `${f.id}_${i + 1}.${ext}`);
}

export function sizeLabel(f: Format): string {
  return f.split ? `${f.split} × ${f.w}×${f.h}` : `${f.w}×${f.h}`;
}

/** Formats proposed automatically from the shape of the dropped screenshot. */
export function proposeFormats(imgW: number, imgH: number): { selected: string[]; active: string; tall: boolean } {
  const tall = imgH / imgW > 1.35;
  if (tall) {
    // phone captures: portrait posts, a story, and the tall X carousel
    return {
      tall,
      active: 'x-portrait',
      selected: ['x-portrait', 'x-split-2-tall', 'instagram-portrait', 'linkedin-portrait', 'instagram-story'],
    };
  }
  // desktop captures: one wide image, the 2-slide X carousel, link and share cards
  return {
    tall,
    active: 'x-single',
    selected: ['x-single', 'x-split-2', 'instagram-portrait', 'linkedin-landscape', 'open-graph'],
  };
}
