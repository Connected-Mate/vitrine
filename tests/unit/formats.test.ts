import { describe, expect, it } from 'vitest';
import { composition, exportFileNames, FORMAT_BY_ID, FORMATS, splitGapPx, X_FEED, X_SEAM_FEED_PX } from '../../src/core/formats';

const expected: Record<string, [number, number, number?]> = {
  'x-single': [1600, 900],
  'x-portrait': [1080, 1350],
  'x-split-2': [1200, 1200, 2],
  'x-split-3': [1080, 1350, 3],
  'x-split-4': [1080, 1350, 4],
  'linkedin-square': [1200, 1200],
  'linkedin-portrait': [1080, 1350],
  'linkedin-landscape': [1200, 627],
  'instagram-square': [1080, 1080],
  'instagram-portrait': [1080, 1350],
  'instagram-story': [1080, 1920],
  'open-graph': [1200, 630],
  'product-hunt': [1270, 760],
};

describe('formats', () => {
  it('has exactly the expected formats and pixel sizes', () => {
    expect(FORMATS.map((f) => f.id).sort()).toEqual(Object.keys(expected).sort());
    for (const [id, [w, h, n]] of Object.entries(expected)) {
      const f = FORMAT_BY_ID[id];
      expect([f.w, f.h], id).toEqual([w, h]);
      expect(f.split ?? 1, id).toBe(n ?? 1);
    }
  });

  it('keeps every image within X limits', () => {
    for (const f of FORMATS) {
      expect(Math.max(f.w, f.h)).toBeLessThanOrEqual(X_FEED.maxSide);
      expect(f.split ?? 1).toBeLessThanOrEqual(X_FEED.maxImages);
    }
  });

  it('single images are one tile covering the whole visual', () => {
    const c = composition(FORMAT_BY_ID['x-single']);
    expect(c).toEqual({ W: 1600, H: 900, gap: 0, tiles: [{ x: 0, y: 0, w: 1600, h: 900 }] });
  });
});

describe('split math', () => {
  it('seam = 1px border + 4px gap + 1px border in the feed', () => {
    expect(X_SEAM_FEED_PX).toBe(6);
  });

  it('hides the seam proportionally to the image width', () => {
    expect(splitGapPx(1080)).toBe(Math.round((1080 * 6) / 250)); // 26
    expect(splitGapPx(1080)).toBe(26);
    expect(splitGapPx(1200)).toBe(29);
    expect(splitGapPx(1080, false)).toBe(0);
  });

  it('cuts 3 consecutive tiles with the gap skipped between them', () => {
    const c = composition(FORMAT_BY_ID['x-split-3']);
    expect(c.gap).toBe(26);
    expect(c.W).toBe(3 * 1080 + 2 * 26);
    expect(c.H).toBe(1350);
    expect(c.tiles.map((t) => t.x)).toEqual([0, 1106, 2212]);
    for (const t of c.tiles) expect([t.w, t.h]).toEqual([1080, 1350]);
    // tiles never overlap and the last one ends exactly at the edge
    for (let i = 1; i < c.tiles.length; i++) expect(c.tiles[i].x - (c.tiles[i - 1].x + c.tiles[i - 1].w)).toBe(c.gap);
    expect(c.tiles[2].x + c.tiles[2].w).toBe(c.W);
  });

  it('split in 2 and 4', () => {
    const c2 = composition(FORMAT_BY_ID['x-split-2']);
    expect(c2.W).toBe(2 * 1200 + 29);
    expect(c2.tiles).toHaveLength(2);
    const c4 = composition(FORMAT_BY_ID['x-split-4']);
    expect(c4.W).toBe(4 * 1080 + 3 * 26);
    expect(c4.tiles).toHaveLength(4);
  });

  it('without compensation the tiles touch', () => {
    const c = composition(FORMAT_BY_ID['x-split-3'], false);
    expect(c.W).toBe(3240);
    expect(c.tiles.map((t) => t.x)).toEqual([0, 1080, 2160]);
  });

  it('names files in post order', () => {
    expect(exportFileNames(FORMAT_BY_ID['x-split-3'], 'png')).toEqual(['x-split-3_1.png', 'x-split-3_2.png', 'x-split-3_3.png']);
    expect(exportFileNames(FORMAT_BY_ID['open-graph'], 'jpg')).toEqual(['open-graph.jpg']);
  });
});
