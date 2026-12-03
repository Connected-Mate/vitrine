export type Network = 'x' | 'linkedin' | 'instagram' | 'web';

export interface Format {
  id: string;
  network: Network;
  name: string;
  /** Size of ONE exported image, in pixels. */
  w: number;
  h: number;
  /** Number of consecutive images the visual is cut into (X carousel). */
  split?: number;
}

export const NETWORK_LABEL: Record<Network, string> = {
  x: 'X',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  web: 'Web',
};

export const FORMATS: Format[] = [
  { id: 'x-single', network: 'x', name: 'Image 16:9', w: 1600, h: 900 },
  { id: 'x-portrait', network: 'x', name: 'Portrait 4:5', w: 1080, h: 1350 },
  { id: 'x-split-2', network: 'x', name: 'Découpe en 2', w: 1200, h: 1200, split: 2 },
  { id: 'x-split-3', network: 'x', name: 'Découpe en 3', w: 1080, h: 1350, split: 3 },
  { id: 'x-split-4', network: 'x', name: 'Découpe en 4', w: 1080, h: 1350, split: 4 },
  { id: 'linkedin-square', network: 'linkedin', name: 'Carré', w: 1200, h: 1200 },
  { id: 'linkedin-portrait', network: 'linkedin', name: 'Portrait', w: 1080, h: 1350 },
  { id: 'linkedin-landscape', network: 'linkedin', name: 'Paysage', w: 1200, h: 627 },
  { id: 'instagram-square', network: 'instagram', name: 'Carré', w: 1080, h: 1080 },
  { id: 'instagram-portrait', network: 'instagram', name: 'Portrait', w: 1080, h: 1350 },
  { id: 'instagram-story', network: 'instagram', name: 'Story', w: 1080, h: 1920 },
  { id: 'open-graph', network: 'web', name: 'Open Graph', w: 1200, h: 630 },
  { id: 'product-hunt', network: 'web', name: 'Product Hunt', w: 1270, h: 760 },
];

export const FORMAT_BY_ID: Record<string, Format> = Object.fromEntries(FORMATS.map((f) => [f.id, f]));

/** How X lays out several images of one post in the feed. */
export const X_FEED = {
  /** Empty space between two images, in feed pixels. */
  gap: 4,
  /** Hairline X draws around each image, in feed pixels. */
  border: 1,
  /** Width of one image as shown in the feed, in feed pixels. */
  tileWidth: 250,
  maxImages: 4,
  maxSide: 4096,
} as const;

/** Feed pixels that separate the visible picture of two neighbouring images: border + gap + border. */
export const X_SEAM_FEED_PX = X_FEED.border + X_FEED.gap + X_FEED.border;

/**
 * Pixels of the visual hidden behind the seam between two carousel images.
 * In the feed, a 1px border, a 4px gap and the next 1px border sit between two
 * ~250px images, so the same proportion of the exported image is skipped for
 * the picture to read as one continuous visual.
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

export function composition(f: Format, compensate = true): Composition {
  const n = Math.min(X_FEED.maxImages, Math.max(1, f.split ?? 1));
  const gap = n > 1 ? splitGapPx(f.w, compensate) : 0;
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
    return {
      tall,
      active: 'x-portrait',
      selected: ['x-portrait', 'linkedin-portrait', 'instagram-portrait', 'instagram-story'],
    };
  }
  return {
    tall,
    active: 'x-single',
    selected: ['x-single', 'x-split-2', 'linkedin-landscape', 'instagram-square', 'open-graph'],
  };
}
