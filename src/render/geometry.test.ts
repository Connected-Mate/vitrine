import { describe, expect, it } from 'vitest';
import { bentoCells, cardMetrics, cardToScreenUv, comparePanels, loupeGeometry, placeCard, projectShot, screenToCardUv, smartCrops, stackCards, unprojector } from './geometry';
import { projector } from './warp';
import { renderOptsFor, scenePoints, shotPointAt } from './renderer';
import { DEFAULT_STYLE, applyScene } from '../core/state';

const inside = (r: { x: number; y: number; w: number; h: number }, o: { x: number; y: number; w: number; h: number }, eps = 0.5) =>
  r.x >= o.x - eps && r.y >= o.y - eps && r.x + r.w <= o.x + o.w + eps && r.y + r.h <= o.y + o.h + eps;

describe('card metrics', () => {
  it('frames add a bar or a bezel around the screenshot', () => {
    const none = cardMetrics(1600, 1000, 'none');
    expect(none.inner).toEqual({ x: 0, y: 0, w: none.w, h: none.h });
    const mac = cardMetrics(1600, 1000, 'macos');
    expect(mac.inner.y).toBeGreaterThan(0);
    expect(mac.h).toBe(mac.inner.h + mac.inner.y);
    const phone = cardMetrics(1170, 2532, 'iphone');
    expect(phone.inner.x).toBe(phone.inner.y);
    expect(phone.w).toBe(phone.inner.w + 2 * phone.inner.x);
  });
  it('screen <-> card uv round trip', () => {
    const m = cardMetrics(1400, 900, 'browser');
    const [u, v] = screenToCardUv(m, 0.3, 0.7);
    const [x, y] = cardToScreenUv(m, u, v);
    expect(x).toBeCloseTo(0.3, 9);
    expect(y).toBeCloseTo(0.7, 9);
  });
});

describe('unprojector inverts the 3D tilt', () => {
  for (const tilt of [{ rotX: 0, rotY: 0, rotZ: 0 }, { rotX: 20, rotY: -15, rotZ: 0 }, { rotX: 16, rotY: 20, rotZ: -16 }, { rotX: -30, rotY: 40, rotZ: 25 }]) {
    it(JSON.stringify(tilt), () => {
      const map = projector(800, 450, 900, 560, tilt);
      const inv = unprojector(map);
      for (const [u, v] of [[0.5, 0.5], [0.1, 0.9], [0.83, 0.21], [0, 0], [1, 1]]) {
        const p = map(u, v);
        const [a, b] = inv(p.x, p.y);
        expect(a).toBeCloseTo(u, 6);
        expect(b).toBeCloseTo(v, 6);
      }
    });
  }
});

describe('gros plan', () => {
  const sizes: [number, number][] = [[1600, 900], [1080, 1350], [1080, 1920], [2580, 1071], [228, 144]];
  for (const [W, H] of sizes) {
    it(`loupe stays inside the visual and magnifies 2.2x at ${W}x${H}`, () => {
      for (const [sw, sh] of [[1600, 1000], [1170, 2532]]) {
        const style = applyScene(DEFAULT_STYLE, 'gros-plan', sh > sw);
        const m = cardMetrics(sw, sh, style.frame);
        const region = { x: 0, y: 0, w: W, h: H };
        const box = placeCard(W, H, region, m.w, m.h, style);
        const L = loupeGeometry(W, H, region, box, style, m, sw, 0.3, 0.3);
        expect(L.r).toBeGreaterThan(0);
        expect(L.x - L.r).toBeGreaterThanOrEqual(-0.5);
        expect(L.x + L.r).toBeLessThanOrEqual(W + 0.5);
        expect(L.y - L.r).toBeGreaterThanOrEqual(-0.5);
        expect(L.y + L.r).toBeLessThanOrEqual(H + 0.5);
        const onCard = (box.cw / m.w) * (m.inner.w / sw);
        expect(L.scale / onCard).toBeCloseTo(2.2, 1);
        const p = projectShot(box, style, m, 0.3, 0.3);
        expect(L.fx).toBeCloseTo(p.x, 6);
      }
    });
  }
});

describe('avant / après', () => {
  it('two panels that never overlap, side by side on wide, stacked on tall', () => {
    const card = { w: 1600, h: 1000 };
    const wide = comparePanels({ x: 0, y: 0, w: 1600, h: 900 }, card, card, { zoom: 100, posX: 0, posY: 0 }, 900);
    expect(wide.side).toBe(true);
    expect(wide.boxes[0].cx + wide.boxes[0].cw / 2).toBeLessThan(wide.boxes[1].cx - wide.boxes[1].cw / 2);
    const tall = comparePanels({ x: 0, y: 0, w: 1080, h: 1920 }, card, card, { zoom: 100, posX: 0, posY: 0 }, 1080);
    expect(tall.side).toBe(false);
    expect(tall.boxes[0].cy + tall.boxes[0].ch / 2).toBeLessThan(tall.boxes[1].cy - tall.boxes[1].ch / 2);
    const phone = comparePanels({ x: 0, y: 0, w: 1080, h: 1350 }, { w: 1230, h: 2592 }, { w: 1230, h: 2592 }, { zoom: 100, posX: 0, posY: 0 }, 1080);
    expect(phone.side).toBe(true);
  });
});

describe('pile', () => {
  it('three cards back to front, the front one keeps the tilt, the group stays centred', () => {
    const front = { cx: 500, cy: 400, cw: 600, ch: 400 };
    const cards = stackCards(front, { rotX: 10, rotY: -14, rotZ: -3 });
    expect(cards.map((c) => c.depth)).toEqual([2, 1, 0]);
    expect(cards[2].tilt.rotZ).toBe(-3);
    expect(cards[0].tilt.rotZ).not.toBe(-3);
    const mx = cards.reduce((a, c) => a + c.box.cx, 0) / 3;
    expect(mx).toBeCloseTo(500, 6);
  });
});

describe('bento', () => {
  const region = (W: number, H: number) => ({ x: 0, y: 0, w: W, h: H });
  for (const [W, H, n] of [[1600, 900, 3], [1080, 1080, 4], [1080, 1920, 3]] as const) {
    it(`${W}x${H}: ${n} cells inside the visual, one whole, no overlap`, () => {
      const cells = bentoCells(region(W, H), Math.min(W, H));
      expect(cells.length).toBe(n);
      expect(cells.filter((c) => c.kind === 'whole').length).toBe(1);
      for (const c of cells) expect(inside(c, region(W, H))).toBe(true);
      for (let i = 0; i < cells.length; i++)
        for (let j = i + 1; j < cells.length; j++) {
          const a = cells[i], b = cells[j];
          const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          expect(ix <= 0.01 || iy <= 0.01).toBe(true);
        }
    });
  }
  it('split posts: one column per image, no cell across a seam', () => {
    const comp = { W: 3 * 1080 + 2 * 20, H: 1440, tiles: [0, 1, 2].map((i) => ({ x: i * 1100, y: 0, w: 1080, h: 1440 })) };
    const opts = renderOptsFor(comp);
    const cols = opts.tiles!.map((t) => ({ x: t.x * comp.W, w: t.w * comp.W }));
    const cells = bentoCells(region(comp.W, comp.H), comp.H, cols);
    expect(cells.length).toBe(5);
    for (const c of cells) expect(cols.some((t) => inside(c, { x: t.x, y: 0, w: t.w, h: comp.H }))).toBe(true);
  });
  it('smart crops land on the detailed part of the image', () => {
    const gw = 40, gh = 40;
    const lum = new Float32Array(gw * gh).fill(1);
    // a checkerboard of detail in the bottom-right quarter
    for (let y = 26; y < 38; y++) for (let x = 24; x < 38; x++) lum[y * gw + x] = (x + y) % 2;
    const [a, b] = smartCrops(lum, gw, gh, 1, [1, 1], 0.3);
    expect(a.x + a.w / 2).toBeGreaterThan(0.55);
    expect(a.y + a.h / 2).toBeGreaterThan(0.55);
    expect(a.w).toBeCloseTo(0.3, 1);
    for (const r of [a, b]) expect(inside(r, { x: 0, y: 0, w: 1, h: 1 }, 1e-9)).toBe(true);
    // a very tall crop is shrunk to fit the image
    const [t] = smartCrops(lum, gw, gh, 1, [0.2], 0.5);
    expect(t.h).toBeLessThanOrEqual(1);
  });
});

describe('scene points (handles)', () => {
  const src = { w: 1600, h: 1000 };
  it('none for scenes without points', () => {
    expect(scenePoints(applyScene(DEFAULT_STYLE, 'flottante', false), 1600, 900, src)).toEqual([]);
    expect(scenePoints(applyScene(DEFAULT_STYLE, 'gros-plan', false), 1600, 900, null)).toEqual([]);
  });
  for (const [W, H] of [[1600, 900], [1080, 1920], [2180, 1440]]) {
    it(`cursor point follows the tilt and inverts exactly at ${W}x${H}`, () => {
      const style = { ...applyScene(DEFAULT_STYLE, 'curseur', false), cursorX: 0.7, cursorY: 0.25 };
      const [p] = scenePoints(style, W, H, src);
      expect(p.key).toBe('cursor');
      const m = cardMetrics(src.w, src.h, style.frame);
      const box = placeCard(W, H, { x: 0, y: 0, w: W, h: H }, m.w, m.h, style);
      const q = projectShot(box, style, m, 0.7, 0.25);
      expect(p.x).toBeCloseTo(q.x, 6);
      const back = shotPointAt(style, W, H, src, p.x, p.y);
      expect(back.x).toBeCloseTo(0.7, 5);
      expect(back.y).toBeCloseTo(0.25, 5);
      const zoomStyle = applyScene(style, 'gros-plan', false);
      expect(scenePoints(zoomStyle, W, H, src)[0].key).toBe('focus');
    });
  }
  it('a point dragged off the card is clamped to the screenshot', () => {
    const style = applyScene(DEFAULT_STYLE, 'curseur', false);
    const p = shotPointAt(style, 1600, 900, src, -5000, 99999);
    expect(p).toEqual({ x: 0, y: 1 });
  });
});
