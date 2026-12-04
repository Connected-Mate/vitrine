import { describe, expect, it } from 'vitest';
import {
  composition, exportFileNames, FORMAT_BY_ID, FORMATS, hasSeam, isGrid, NETWORK_LABEL, NETWORKS, proposeFormats,
  sizeLabel, splitGapPx, X_FEED, X_GRID, X_SEAM_FEED_PX, xGridPx, type Format,
} from '../../src/core/formats';
import { FORMAT_SHORT, FORMAT_TILE } from '../../src/ui/logos/formatLabels';
import { LOGO_PATHS } from '../../src/ui/logos/paths';

/** id → [width, height, images] of ONE exported image (the first one for a grid). */
const expected: Record<string, [number, number, number?]> = {
  'x-single': [1600, 900],
  'x-square': [1080, 1080],
  'x-portrait': [1080, 1350],
  'x-split-2': [1080, 1234, 2],
  'x-split-2-tall': [1080, 1350, 2],
  'x-split-3': [1080, 1243, 3],
  'x-split-4': [1080, 596, 4],
  'instagram-portrait': [1080, 1350],
  'instagram-tall': [1080, 1440],
  'instagram-square': [1080, 1080],
  'instagram-story': [1080, 1920],
  'instagram-split-2': [1080, 1350, 2],
  'instagram-split-3': [1080, 1350, 3],
  'instagram-split-4': [1080, 1350, 4],
  'linkedin-square': [1200, 1200],
  'linkedin-landscape': [1200, 627],
  'linkedin-portrait': [1080, 1350],
  'linkedin-carousel': [1080, 1350, 3],
  'threads-square': [1080, 1080],
  'threads-portrait': [1080, 1350],
  'facebook-square': [1080, 1080],
  'bluesky-square': [1080, 1080],
  'facebook-portrait': [1080, 1350],
  'bluesky-landscape': [1200, 675],
  'mastodon-square': [1280, 1280],
  'youtube-thumbnail': [1280, 720],
  'product-hunt': [1270, 760],
  'dribbble-shot': [1600, 1200],
  'github-social': [1280, 640],
  'appstore-69': [1320, 2868],
  'appstore-63': [1206, 2622],
  'googleplay-feature': [1024, 500],
  'open-graph': [1200, 630],
};

const splits = FORMATS.filter((f) => (f.split ?? 1) > 1);
const strips = splits.filter((f) => !isGrid(f));

function checkTiles(f: Format, compensate: boolean) {
  const c = composition(f, compensate);
  expect(c.tiles, f.id).toHaveLength(f.split ?? 1);
  expect([c.tiles[0].w, c.tiles[0].h], f.id).toEqual([f.w, f.h]);
  for (const t of c.tiles) {
    if (!isGrid(f)) expect([t.w, t.h], f.id).toEqual([f.w, f.h]);
    expect(t.x, f.id).toBeGreaterThanOrEqual(0);
    expect(t.y, f.id).toBeGreaterThanOrEqual(0);
    expect(t.x + t.w, f.id).toBeLessThanOrEqual(c.W);
    expect(t.y + t.h, f.id).toBeLessThanOrEqual(c.H);
    for (const v of [t.x, t.y, t.w, t.h]) expect(Number.isInteger(v), f.id).toBe(true);
  }
  for (let i = 0; i < c.tiles.length; i++)
    for (let j = i + 1; j < c.tiles.length; j++) {
      const a = c.tiles[i];
      const b = c.tiles[j];
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect(overlap, `${f.id} ${i}/${j}`).toBe(false);
    }
  const last = c.tiles[c.tiles.length - 1];
  expect(last.x + last.w).toBe(c.W);
  if (isGrid(f)) {
    // a grid: row by row (top first, then left first); it covers the whole visual height
    for (let i = 1; i < c.tiles.length; i++) {
      const a = c.tiles[i - 1], b = c.tiles[i];
      expect(b.y > a.y || (b.y === a.y && b.x > a.x) || (b.x > a.x && a.h > b.h), `${f.id} order ${i}`).toBe(true);
    }
    expect(Math.max(...c.tiles.map((t) => t.y + t.h))).toBe(c.H);
    return c;
  }
  // post order is left to right, and the strip covers the whole visual
  for (let i = 1; i < c.tiles.length; i++) expect(c.tiles[i].x).toBeGreaterThan(c.tiles[i - 1].x);
  return c;
}

describe('formats', () => {
  it('has exactly the expected formats and pixel sizes', () => {
    expect(FORMATS.map((f) => f.id).sort()).toEqual(Object.keys(expected).sort());
    for (const [id, [w, h, n]] of Object.entries(expected)) {
      const f = FORMAT_BY_ID[id];
      expect([f.w, f.h], id).toEqual([w, h]);
      expect(f.split ?? 1, id).toBe(n ?? 1);
    }
  });

  it('ids are unique lowercase-kebab; every format has a known network, names and a logo', () => {
    expect(new Set(FORMATS.map((f) => f.id)).size).toBe(FORMATS.length);
    for (const f of FORMATS) {
      expect(f.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(NETWORKS).toContain(f.network);
      expect(NETWORK_LABEL[f.network]).toBeTruthy();
      expect(FORMAT_SHORT[f.id], f.id).toBeTruthy();
      expect(FORMAT_TILE[f.id], f.id).toBeTruthy();
      if (f.network !== 'web') expect(LOGO_PATHS[f.network as keyof typeof LOGO_PATHS], f.network).toMatch(/^M/);
    }
  });

  it('keeps every image within X limits', () => {
    for (const f of FORMATS) {
      expect(Math.max(f.w, f.h)).toBeLessThanOrEqual(X_FEED.maxSide);
      expect(f.split ?? 1).toBeLessThanOrEqual(X_FEED.maxImages);
    }
  });

  it('split formats say how they are shown; single ones do not', () => {
    for (const f of FORMATS) {
      if ((f.split ?? 1) > 2 && f.network === 'x') expect(f.splitKind, f.id).toBe('grid');
      else if ((f.split ?? 1) > 1) expect(f.splitKind, f.id).toBe({ x: 'carousel', instagram: 'panorama', linkedin: 'document' }[f.network as string]);
      else expect(f.splitKind, f.id).toBeUndefined();
    }
  });

  it('the story carries its safe zone', () => {
    expect(FORMAT_BY_ID['instagram-story'].safe).toEqual({ top: 250, bottom: 420 });
  });

  it('single images are one tile covering the whole visual', () => {
    const c = composition(FORMAT_BY_ID['x-single']);
    expect(c).toEqual({ W: 1600, H: 900, gap: 0, tiles: [{ x: 0, y: 0, w: 1600, h: 900 }] });
    for (const f of FORMATS.filter((x) => !x.split)) expect(composition(f, true).tiles).toEqual([{ x: 0, y: 0, w: f.w, h: f.h }]);
  });

  it('X 2-image splits keep the slides between 3:4 and 4:3 (shown whole in the carousel)', () => {
    for (const f of strips.filter((x) => x.network === 'x')) {
      const r = f.w / f.h;
      expect(r, f.id).toBeGreaterThanOrEqual(0.75);
      expect(r, f.id).toBeLessThanOrEqual(4 / 3);
    }
  });

  it('the default X split is narrower than the old 3 × 4:5 strip', () => {
    const c = composition(FORMAT_BY_ID['x-split-2']);
    expect(c.W / c.H).toBeLessThan((3 * 1080) / 1350);
  });
});

describe('split math', () => {
  it('seam = 1px border + 4px gap + 1px border in the feed', () => {
    expect(X_SEAM_FEED_PX).toBe(6);
  });

  it('hides the seam proportionally to the slide width', () => {
    expect(splitGapPx(1260)).toBe(Math.round((1260 * 6) / X_FEED.tileWidth));
    expect(splitGapPx(1260)).toBe(28);
    expect(splitGapPx(1080)).toBe(24);
    expect(splitGapPx(1080, false)).toBe(0);
  });

  it('compensation is off by default: X slides touch', () => {
    const c = composition(FORMAT_BY_ID['x-split-2']);
    expect(c).toEqual({ W: 2160, H: 1234, gap: 0, tiles: [{ x: 0, y: 0, w: 1080, h: 1234 }, { x: 1080, y: 0, w: 1080, h: 1234 }] });
  });

  it('with compensation, X slides skip the hidden seam', () => {
    const c = composition(FORMAT_BY_ID['x-split-2'], true);
    expect(c.gap).toBe(24);
    expect(c.W).toBe(2 * 1080 + 24);
    expect(c.tiles.map((t) => t.x)).toEqual([0, 1104]);
    for (let i = 1; i < c.tiles.length; i++) expect(c.tiles[i].x - (c.tiles[i - 1].x + c.tiles[i - 1].w)).toBe(c.gap);
  });

  it('Instagram panoramas and LinkedIn documents are seamless, compensation or not', () => {
    for (const id of ['instagram-split-2', 'instagram-split-3', 'instagram-split-4', 'linkedin-carousel']) {
      const f = FORMAT_BY_ID[id];
      expect(hasSeam(f)).toBe(false);
      const c = composition(f, true);
      expect(c.gap).toBe(0);
      expect(c.W).toBe(f.split! * 1080);
      expect(c.tiles.map((t) => t.x)).toEqual(Array.from({ length: f.split! }, (_, i) => i * 1080));
    }
  });

  it('every split: tiles inside the visual, no overlap, exact sizes, in post order', () => {
    for (const f of splits) {
      checkTiles(f, false);
      checkTiles(f, true);
    }
  });

  it('X 2 images are 7:8: shown whole in the composer tiles (≈0.86–0.88) and in the feed carousel (3:4…4:3)', () => {
    const f = FORMAT_BY_ID['x-split-2'];
    expect(f.w / f.h).toBeCloseTo(7 / 8, 2);
    expect(f.w / f.h).toBeGreaterThanOrEqual(0.75);
    expect(f.w / f.h).toBeLessThanOrEqual(4 / 3);
  });

  it('joined sizes of the X splits', () => {
    expect([composition(FORMAT_BY_ID['x-split-2']).W, composition(FORMAT_BY_ID['x-split-2']).H]).toEqual([2160, 1234]);
    expect(composition(FORMAT_BY_ID['x-split-2-tall']).W).toBe(2160);
    expect([composition(FORMAT_BY_ID['x-split-3']).W, composition(FORMAT_BY_ID['x-split-3']).H]).toEqual([2211, 1243]);
    expect([composition(FORMAT_BY_ID['x-split-4']).W, composition(FORMAT_BY_ID['x-split-4']).H]).toEqual([2211, 1243]);
  });
});

describe('X grid (3 and 4 images)', () => {
  it('derives the exported grid from the measured composer grid (504 px columns, 24 px gutter, 580 / 278 px rows)', () => {
    expect(X_GRID.shortH * 2 + X_GRID.gutter).toBe(X_GRID.tallH);
    const g = xGridPx();
    const k = 1080 / 504;
    expect(g).toEqual({ tileW: 1080, gutter: 51, tallH: 1243, shortH: 596 });
    expect(Math.abs(g.gutter - 24 * k)).toBeLessThan(1);
    expect(Math.abs(g.tallH - 580 * k)).toBeLessThan(1);
    expect(Math.abs(g.shortH - 278 * k)).toBeLessThan(1);
    expect(g.shortH * 2 + g.gutter).toBe(g.tallH);
  });

  it('3 images: one tall image on the left, two stacked on the right, at the cells’ exact shape', () => {
    const c = composition(FORMAT_BY_ID['x-split-3']);
    expect(c).toEqual({
      W: 2211, H: 1243, gap: 51,
      tiles: [
        { x: 0, y: 0, w: 1080, h: 1243 },
        { x: 1131, y: 0, w: 1080, h: 596 },
        { x: 1131, y: 647, w: 1080, h: 596 },
      ],
    });
    // same shapes as X's cells: ≈ 504×580 (0.869) and ≈ 504×278 (1.813)
    expect(c.tiles[0].w / c.tiles[0].h).toBeCloseTo(504 / 580, 2);
    expect(c.tiles[1].w / c.tiles[1].h).toBeCloseTo(504 / 278, 2);
    // the whole block has the composer block's shape (1032×580)
    expect(c.W / c.H).toBeCloseTo(1032 / 580, 2);
  });

  it('4 images: a 2×2 grid, row by row (top-left, top-right, bottom-left, bottom-right)', () => {
    const c = composition(FORMAT_BY_ID['x-split-4']);
    expect(c.tiles).toEqual([
      { x: 0, y: 0, w: 1080, h: 596 },
      { x: 1131, y: 0, w: 1080, h: 596 },
      { x: 0, y: 647, w: 1080, h: 596 },
      { x: 1131, y: 647, w: 1080, h: 596 },
    ]);
    expect([c.W, c.H]).toEqual([2211, 1243]);
  });

  it('the gutters are the only parts of the visual left out (a window frame)', () => {
    for (const id of ['x-split-3', 'x-split-4']) {
      const c = composition(FORMAT_BY_ID[id]);
      const covered = c.tiles.reduce((a, t) => a + t.w * t.h, 0);
      // vertical gutter (51 × H) + horizontal gutter on the right (or across both columns for 4)
      const gutters = 51 * c.H + 51 * 1080 * (id === 'x-split-3' ? 1 : 2);
      expect(covered + gutters).toBe(c.W * c.H);
    }
  });

  it('compensation does not change a grid (its gutters are always kept)', () => {
    expect(composition(FORMAT_BY_ID['x-split-3'], true)).toEqual(composition(FORMAT_BY_ID['x-split-3'], false));
  });

  it('size labels say each image size', () => {
    expect(sizeLabel(FORMAT_BY_ID['x-split-3'])).toBe('1080×1243 + 2 × 1080×596');
    expect(sizeLabel(FORMAT_BY_ID['x-split-4'])).toBe('4 × 1080×596');
    expect(sizeLabel(FORMAT_BY_ID['x-split-2'])).toBe('2 × 1080×1234');
  });

  it('names files in post order', () => {
    expect(exportFileNames(FORMAT_BY_ID['x-split-3'], 'png')).toEqual(['x-split-3_1.png', 'x-split-3_2.png', 'x-split-3_3.png']);
    expect(exportFileNames(FORMAT_BY_ID['open-graph'], 'jpg')).toEqual(['open-graph.jpg']);
    for (const f of splits) {
      const names = exportFileNames(f, 'png');
      expect(names).toHaveLength(f.split!);
      expect(names).toEqual(Array.from({ length: f.split! }, (_, i) => `${f.id}_${i + 1}.png`));
    }
  });

  it('size labels', () => {
    expect(sizeLabel(FORMAT_BY_ID['x-split-2'])).toBe('2 × 1080×1234');
    expect(sizeLabel(FORMAT_BY_ID['appstore-69'])).toBe('1320×2868');
  });
});

describe('proposeFormats', () => {
  it('a wide capture gets X 16:9 and the 2-slide carousel', () => {
    const p = proposeFormats(1600, 1000);
    expect(p).toMatchObject({ tall: false, active: 'x-single' });
    expect(p.selected).toContain('x-split-2');
  });
  it('a phone capture gets portrait formats and a story', () => {
    const p = proposeFormats(1179, 2556);
    expect(p).toMatchObject({ tall: true, active: 'x-portrait' });
    expect(p.selected).toContain('instagram-story');
    expect(p.selected).toContain('x-split-2-tall');
  });
  it('only proposes formats that exist', () => {
    for (const p of [proposeFormats(1600, 1000), proposeFormats(1000, 2000)]) {
      for (const id of [p.active, ...p.selected]) expect(FORMAT_BY_ID[id], id).toBeTruthy();
    }
  });
});
