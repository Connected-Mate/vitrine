import { describe, expect, it } from 'vitest';
import { balance, bounds, cardQuad, clipSegment, edgeTiltBy, rotateBy, moveBy, resetGeometry, tiltBy, wheelFactor, zoomBy, type Placement } from '../../src/core/manipulate';
import { scaleComposition, scaledName } from '../../src/core/export';
import { DEFAULT_STYLE, SCENE_BY_ID, applyScene } from '../../src/core/state';

const full = { x: 0, y: 0, w: 1600, h: 900 };

describe('moveBy', () => {
  it('turns pointer pixels into % of the anchor', () => {
    const r = moveBy({ posX: 0, posY: 0 }, 160, 90, full, false);
    expect(r).toMatchObject({ posX: 10, posY: 10 });
  });
  it('snaps to the centre within the snap distance, not beyond', () => {
    expect(moveBy({ posX: 5, posY: 5 }, -70, 0, full)).toMatchObject({ posX: 0, snapX: true, snapY: false });
    expect(moveBy({ posX: 5, posY: 0 }, -40, 0, full).snapX).toBe(false);
    expect(moveBy({ posX: 5, posY: 0 }, -70, 0, full, false).posX).toBeCloseTo(0.6, 5);
  });
  it('stays in the slider range', () => {
    expect(moveBy({ posX: 50, posY: -50 }, 9999, -9999, full)).toMatchObject({ posX: 60, posY: -60 });
  });
});

describe('zoom and tilt', () => {
  it('wheel up zooms in, wheel down zooms out, pinch is stronger', () => {
    expect(wheelFactor(-100, 0, false)).toBeGreaterThan(1);
    expect(wheelFactor(100, 0, false)).toBeLessThan(1);
    expect(wheelFactor(-10, 0, true)).toBeGreaterThan(wheelFactor(-10, 0, false));
    expect(wheelFactor(-3, 1, false)).toBeCloseTo(wheelFactor(-48, 0, false));
  });
  it('zoom is clamped to 40..260', () => {
    expect(zoomBy(100, 10)).toBe(260);
    expect(zoomBy(100, 0.01)).toBe(40);
  });
  it('dragging right turns the card around Y, dragging up around X', () => {
    expect(tiltBy({ rotX: 0, rotY: 0 }, 100, 0).rotY).toBe(35);
    expect(tiltBy({ rotX: 0, rotY: 0 }, 0, -100).rotX).toBe(35);
    expect(tiltBy({ rotX: 50, rotY: 50 }, 1000, -1000)).toEqual({ rotX: 60, rotY: 60 });
  });
});

describe('reset and balance', () => {
  it('reset brings back the scene placement and keeps everything else', () => {
    const st = { ...applyScene(DEFAULT_STYLE, 'arc', false), posX: 40, zoom: 230, rotY: -50, headline: 'Mon titre' };
    const r = resetGeometry(st);
    const pre = SCENE_BY_ID.arc.preset;
    expect(r).toEqual({ posX: pre.posX, posY: pre.posY, zoom: pre.zoom, rotX: pre.rotX, rotY: pre.rotY, rotZ: pre.rotZ });
  });

  it('balance centres a tilted, off-centre, oversized card with even margins', () => {
    const style = { ...DEFAULT_STYLE, zoom: 200, posX: 30, posY: -20, rotX: 15, rotY: 20, rotZ: -10, fit: 'fit' as const };
    const W = 1600;
    const H = 900;
    // what placeCard would give at zoom 100 = base size; the box scales linearly with zoom
    const base = { cw: 1000, ch: 600 };
    const at = (zoom: number, posX: number, posY: number): Placement => ({
      W,
      H,
      region: { x: 0, y: 0, w: W, h: H },
      box: { cx: W / 2 + (posX / 100) * W, cy: H / 2 + (posY / 100) * H, cw: (base.cw * zoom) / 100, ch: (base.ch * zoom) / 100 },
      tilt: { rotX: style.rotX, rotY: style.rotY, rotZ: style.rotZ },
    });
    const r = balance(at(style.zoom, style.posX, style.posY), style);
    const bb = bounds(cardQuad(at(r.zoom!, r.posX!, r.posY!)));
    const left = bb.x;
    const right = W - (bb.x + bb.w);
    const top = bb.y;
    const bottom = H - (bb.y + bb.h);
    expect(Math.min(left, right, top, bottom)).toBeGreaterThan(0);
    expect(Math.abs(left - right)).toBeLessThan(W * 0.02);
    expect(Math.abs(top - bottom)).toBeLessThan(H * 0.06);
    expect(Math.max(bb.w / W, bb.h / H)).toBeGreaterThan(0.75);
  });
});

describe('export 2×', () => {
  it('scales every tile and names files @2x', () => {
    const c = scaleComposition({ W: 2526, H: 1071, gap: 6, tiles: [{ x: 0, y: 0, w: 1260, h: 1071 }, { x: 1266, y: 0, w: 1260, h: 1071 }] }, 2);
    expect(c).toEqual({ W: 5052, H: 2142, gap: 12, tiles: [{ x: 0, y: 0, w: 2520, h: 2142 }, { x: 2532, y: 0, w: 2520, h: 2142 }] });
    expect(scaledName('x-split-2_1.png', 2)).toBe('x-split-2_1@2x.png');
    expect(scaledName('x-single.jpg', 1)).toBe('x-single.jpg');
  });
});

describe('rotate and edge tilt handles', () => {
  it('rotateBy follows the angle, wraps the shortest way and snaps with Shift', () => {
    expect(rotateBy(0, 0, Math.PI / 18)).toBe(10);
    expect(rotateBy(-16, 0, Math.PI / 18)).toBe(-6);
    expect(rotateBy(0, Math.PI - 0.05, -Math.PI + 0.05)).toBe(Math.round((0.1 * 180) / Math.PI));
    expect(rotateBy(0, 0, (22 * Math.PI) / 180, true)).toBe(15);
    expect(rotateBy(40, 0, 1)).toBe(45);
  });
  it('edgeTiltBy: pulling the right edge out lowers Axe Y, the bottom edge raises Axe X', () => {
    expect(edgeTiltBy('y', 0, 40)).toBe(-14);
    expect(edgeTiltBy('x', 0, 40)).toBe(14);
    expect(edgeTiltBy('y', 0, 40, true)).toBe(-15);
    expect(edgeTiltBy('x', 50, 400)).toBe(60);
  });
  it('clipSegment keeps the visible part of an edge', () => {
    expect(clipSegment({ x: -10, y: 5 }, { x: 10, y: 5 }, 0, 0, 20, 20)).toEqual([
      { x: 0, y: 5 },
      { x: 10, y: 5 },
    ]);
    expect(clipSegment({ x: -10, y: -5 }, { x: 10, y: -5 }, 0, 0, 20, 20)).toBeNull();
  });
});
