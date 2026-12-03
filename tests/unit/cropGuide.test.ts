import { describe, expect, it } from 'vitest';
import { composition, FORMAT_BY_ID } from '../../src/core/formats';
import { cropGuideFor, cropToAspect, X_COMPOSER_TILE } from '../../src/core/cropGuide';
import { bounds, cardQuad, fitInside, snapToSafe, type Placement } from '../../src/core/manipulate';
import { DEFAULT_STYLE } from '../../src/core/state';

const guide = (id: string) => cropGuideFor(FORMAT_BY_ID[id], composition(FORMAT_BY_ID[id]));

describe('crop guide: what X really shows', () => {
  it('cropToAspect crops only the excess, centred', () => {
    expect(cropToAspect({ x: 0, y: 0, w: 1600, h: 900 }, { min: 0.75, max: 4 / 3 })).toEqual({ x: 200, y: 0, w: 1200, h: 900 });
    expect(cropToAspect({ x: 0, y: 0, w: 1080, h: 1350 }, X_COMPOSER_TILE).h).toBeCloseTo(1080 / 0.86);
    expect(cropToAspect({ x: 0, y: 0, w: 1000, h: 1000 }, { min: 0.75, max: 2 })).toEqual({ x: 0, y: 0, w: 1000, h: 1000 });
  });
  it('X 2 images (1260×1071): each image loses its sides in the composer (0.86:1)', () => {
    const g = guide('x-split-2')!;
    expect(g.label).toBe('Zone visible sur X');
    expect(g.rects).toHaveLength(2);
    const w = 1071 * 0.86;
    expect(g.rects[0].w).toBeCloseTo(w);
    expect(g.rects[0].x).toBeCloseTo((1260 - w) / 2);
    expect(g.rects[0].h).toBe(1071);
    const t2 = composition(FORMAT_BY_ID['x-split-2']).tiles[1];
    expect(g.rects[1].x).toBeCloseTo(t2.x + (1260 - w) / 2);
    expect(g.envelope.x).toBeCloseTo(g.rects[0].x);
    expect(g.envelope.x + g.envelope.w).toBeCloseTo(g.rects[1].x + g.rects[1].w);
  });
  it('X 2 portraits (4:5): top and bottom are cut', () => {
    const g = guide('x-split-2-tall')!;
    expect(g.rects[0].w).toBe(1080);
    expect(g.rects[0].h).toBeCloseTo(1080 / 0.86);
  });
  it('formats X shows whole have no guide; the story keeps its app bands', () => {
    expect(guide('x-single')).toBeNull();
    expect(guide('x-split-3')).toBeNull();
    const s = guide('instagram-story')!;
    expect(s.rects[0]).toEqual({ x: 0, y: 250, w: 1080, h: 1920 - 250 - 420 });
  });
});

describe('auto-fit into the safe area', () => {
  const pl = (cx: number, cw: number): Placement => ({ W: 2520, H: 1071, region: { x: 0, y: 0, w: 2520, h: 1071 }, box: { cx, cy: 535, cw, ch: 600 }, tilt: { rotX: 0, rotY: 0, rotZ: 0 } });
  const safe = { x: 170, y: 0, w: 2180, h: 1071 };
  it('a capture already inside does not move', () => {
    expect(fitInside(pl(1260, 1600), { ...DEFAULT_STYLE, zoom: 100, posX: 0, posY: 0 }, safe, 10)).toBeNull();
  });
  it('a capture past the safe edge (but inside the visual) is moved back in', () => {
    const p = pl(400, 600); // spans 100..700: the left edge is in X's cropped band
    const r = fitInside(p, { ...DEFAULT_STYLE, zoom: 100, posX: 0, posY: 0, fit: 'fill' }, safe, 0)!;
    expect(r.zoom).toBe(100);
    expect(r.posX).toBeCloseTo((70 / 2520) * 100, 1);
  });
  it('too wide: it is zoomed down to fit between both safe edges', () => {
    const p = pl(1260, 2400); // 60..2460
    const r = fitInside(p, { ...DEFAULT_STYLE, zoom: 100, posX: 0, posY: 0, fit: 'fill' }, safe, 0)!;
    expect(r.zoom).toBeLessThanOrEqual(Math.floor((2180 / 2400) * 100) + 1);
    const b = bounds(cardQuad({ ...p, box: { ...p.box, cw: (p.box.cw * r.zoom!) / 100, ch: (p.box.ch * r.zoom!) / 100 } }));
    expect(b.x).toBeGreaterThanOrEqual(safe.x - 15);
  });
  it('a side that bleeds out of the visual on purpose is left alone', () => {
    const p = pl(100, 600); // -200..400: bleeds left
    expect(fitInside(p, { ...DEFAULT_STYLE, zoom: 100, posX: 0, posY: 0 }, safe, 0)).toBeNull();
  });
  it('snapToSafe pulls a close edge onto the safe edge', () => {
    expect(snapToSafe({ x: 176, y: 300, w: 500, h: 300 }, safe, 10)).toEqual({ dx: -6, dy: 0, x: 'left', y: null });
    expect(snapToSafe({ x: 400, y: 300, w: 500, h: 300 }, safe, 10)).toEqual({ dx: 0, dy: 0, x: null, y: null });
  });
});
