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
  | 'document'
  /** X, 3 or 4 images: a grid (1 tall + 2 stacked, or 2×2), see X_GRID. */
  | 'grid';

export interface Format {
  id: string;
  network: Network;
  name: string;
  /** Size of ONE exported image (the first one for a grid), in pixels. */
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
 * 2 images: X shows them side by side, two tiles of ≈ 0.86–0.88:1 (composer, Alex's
 * screenshot), and as a swipe carousel in the mobile feed (slides shown whole between
 * ≈ 3:4 and 4:3). So:
 *  - ×2 (default): two 7:8 slides, 1080×1234 each, joined visual 2160×1234, cut at x=1080.
 *    7:8 (0.875) is shown whole both in the composer's two tiles and in the feed carousel.
 *  - ×2 portraits: two 4:5 slides, 2160×1350 overall (1.6:1), for tall captures.
 * 3 and 4 images: X does NOT lay them side by side. Its composer (and web timeline)
 * shows a GRID, measured on Alex's composer screenshot (dark mode web), see X_GRID:
 *  - 3 images: one tall tile on the left (≈ 504×580 CSS px), two tiles stacked on the
 *    right (≈ 504×278 each, 24 px apart);
 *  - 4 images: a 2×2 grid of equal tiles (≈ 504×278), filled row by row:
 *    top-left, top-right, bottom-left, bottom-right.
 * One visual covers the whole grid; each image is the part under one cell, at that
 * cell's exact shape, so X shows it uncropped there. The gutters between cells are
 * kept in the visual and simply skipped (a window frame): the picture continues
 * across cells as if seen through the grid.
 */
export const FORMATS: Format[] = [
  { id: 'x-single', network: 'x', name: 'Paysage 16:9', w: 1600, h: 900 },
  { id: 'x-square', network: 'x', name: 'Carré 1:1', w: 1080, h: 1080 },
  { id: 'x-portrait', network: 'x', name: 'Portrait 4:5', w: 1080, h: 1350 },
  { id: 'x-split-2', network: 'x', name: 'Carrousel en 2', w: 1080, h: 1234, split: 2, splitKind: 'carousel' },
  { id: 'x-split-2-tall', network: 'x', name: 'Carrousel en 2 portraits', w: 1080, h: 1350, split: 2, splitKind: 'carousel' },
  { id: 'x-split-3', network: 'x', name: 'Grille en 3', w: 1080, h: 1243, split: 3, splitKind: 'grid' },
  { id: 'x-split-4', network: 'x', name: 'Grille en 4', w: 1080, h: 596, split: 4, splitKind: 'grid' },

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

/**
 * X's grid for 3 and 4 images, measured in CSS pixels on Alex's composer screenshot
 * (web, dark mode): two columns 504 px wide with a 24 px gutter; the whole block is
 * 1032×580; the right-hand tiles of 3 images (and every tile of 4) are 278 px tall,
 * 24 px apart (278 + 24 + 278 = 580).
 */
export const X_GRID = {
  colW: 504,
  gutter: 24,
  tallH: 580,
  shortH: 278,
  /** Exported width of every cell, in pixels. */
  tileW: 1080,
} as const;

/**
 * The grid in exported pixels, scaled so a cell is 1080 px wide (k = 1080 / 504 ≈ 2.143):
 *  - gutter 24 × k = 51.4 → 51 px;
 *  - tall cell 580 × k = 1242.9 → 1243 px (image 1 of 3: 1080×1243, ≈ 0.869:1);
 *  - short cell (1243 − 51) / 2 = 596 px (≈ 278 × k = 595.7; images 2–3 of 3 and all 4 of 4: 1080×596, ≈ 1.81:1).
 * Whole visual: 1080 + 51 + 1080 = 2211 × 1243.
 */
export function xGridPx(): { tileW: number; gutter: number; tallH: number; shortH: number } {
  const k = X_GRID.tileW / X_GRID.colW;
  const gutter = Math.round(X_GRID.gutter * k);
  const tallH = Math.round(X_GRID.tallH * k);
  return { tileW: X_GRID.tileW, gutter, tallH, shortH: (tallH - gutter) / 2 };
}

/** Only X has a visible seam between slides; Instagram and LinkedIn carousels are seamless. */
export const hasSeam = (f: Format) => f.network === 'x' && (f.split ?? 1) > 1;

/** A format whose images are laid out as a 2D grid once posted (X, 3 or 4 images). */
export const isGrid = (f: Format) => f.splitKind === 'grid' && (f.split ?? 1) > 2;

export function composition(f: Format, compensate = false): Composition {
  const n = Math.min(X_FEED.maxImages, Math.max(1, f.split ?? 1));
  if (isGrid(f)) {
    const g = xGridPx();
    const x2 = g.tileW + g.gutter;
    const y2 = g.shortH + g.gutter;
    const tiles: Rect[] =
      n === 3
        ? [
            { x: 0, y: 0, w: g.tileW, h: g.tallH },
            { x: x2, y: 0, w: g.tileW, h: g.shortH },
            { x: x2, y: y2, w: g.tileW, h: g.shortH },
          ]
        : [
            { x: 0, y: 0, w: g.tileW, h: g.shortH },
            { x: x2, y: 0, w: g.tileW, h: g.shortH },
            { x: 0, y: y2, w: g.tileW, h: g.shortH },
            { x: x2, y: y2, w: g.tileW, h: g.shortH },
          ];
    return { W: 2 * g.tileW + g.gutter, H: g.tallH, gap: g.gutter, tiles };
  }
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
  if (isGrid(f)) {
    const t = composition(f).tiles;
    const rest = t.filter((r) => r.w === t[t.length - 1].w && r.h === t[t.length - 1].h).length;
    return rest === t.length ? `${rest} × ${t[0].w}×${t[0].h}` : `${t[0].w}×${t[0].h} + ${rest} × ${t[t.length - 1].w}×${t[t.length - 1].h}`;
  }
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
