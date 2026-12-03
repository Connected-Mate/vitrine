import type { Rect } from './formats';
import { SCENE_BY_ID, type Style } from './state';
import { projector, type Projected } from '../render/warp';

/**
 * Direct manipulation of the capture on the canvas: move, zoom, tilt, reset and
 * auto-balance. Pure functions, all in "visual pixels" (the joined visual, before
 * it is shown smaller on screen).
 */

/** Where the renderer put the main card on the last frame. */
export interface Placement {
  W: number;
  H: number;
  region: Rect;
  box: { cx: number; cy: number; cw: number; ch: number };
  tilt: { rotX: number; rotY: number; rotZ: number };
}

export const LIMITS = {
  pos: 60,
  zoom: [40, 260] as const,
  rotXY: 60,
  rotZ: 45,
};

/** Within this many % of the centre, the capture snaps onto it. */
export const SNAP_PCT = 1.6;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

/** The rectangle posX / posY are measured against (see placeCard). */
export function anchorOf(p: Placement, fit: Style['fit']): Rect {
  return fit === 'fill' ? { x: 0, y: 0, w: p.W, h: p.H } : p.region;
}

/** The four projected corners of the card (top-left, top-right, bottom-right, bottom-left). */
export function cardQuad(p: Placement): Projected[] {
  const proj = projector(p.box.cx, p.box.cy, p.box.cw, p.box.ch, p.tilt);
  return [proj(0, 0), proj(1, 0), proj(1, 1), proj(0, 1)];
}

export function bounds(pts: { x: number; y: number }[]): Rect {
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export interface MoveResult {
  posX: number;
  posY: number;
  snapX: boolean;
  snapY: boolean;
}

/** New position after the pointer moved by (dx, dy) visual pixels since the drag started. */
export function moveBy(start: Pick<Style, 'posX' | 'posY'>, dx: number, dy: number, anchor: Rect, snap = true): MoveResult {
  let posX = clamp(start.posX + (dx / Math.max(1, anchor.w)) * 100, -LIMITS.pos, LIMITS.pos);
  let posY = clamp(start.posY + (dy / Math.max(1, anchor.h)) * 100, -LIMITS.pos, LIMITS.pos);
  const snapX = snap && Math.abs(posX) < SNAP_PCT;
  const snapY = snap && Math.abs(posY) < SNAP_PCT;
  if (snapX) posX = 0;
  if (snapY) posY = 0;
  return { posX: round1(posX), posY: round1(posY), snapX, snapY };
}

/** Zoom multiplied by `factor`, kept in the slider's range. */
export function zoomBy(zoom: number, factor: number): number {
  return Math.round(clamp(zoom * factor, LIMITS.zoom[0], LIMITS.zoom[1]));
}

/** Wheel / trackpad pinch to a zoom factor (pinch arrives as a wheel event with ctrlKey). */
export function wheelFactor(deltaY: number, deltaMode: number, pinch: boolean): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(-px * (pinch ? 0.01 : 0.0015));
}

/** 3D tilt after dragging by (dx, dy) screen pixels with Shift held. */
export function tiltBy(start: Pick<Style, 'rotX' | 'rotY'>, dx: number, dy: number): Pick<Style, 'rotX' | 'rotY'> {
  return {
    rotY: Math.round(clamp(start.rotY + dx * 0.35, -LIMITS.rotXY, LIMITS.rotXY)),
    rotX: Math.round(clamp(start.rotX - dy * 0.35, -LIMITS.rotXY, LIMITS.rotXY)),
  };
}

/** Position, zoom and tilt of the current scene, as it was when picked (the user's words are kept). */
export function resetGeometry(style: Style): Partial<Style> {
  const pre = SCENE_BY_ID[style.scene]?.preset ?? {};
  return {
    posX: pre.posX ?? 0,
    posY: pre.posY ?? 0,
    zoom: pre.zoom ?? 100,
    rotX: pre.rotX ?? 0,
    rotY: pre.rotY ?? 0,
    rotZ: pre.rotZ ?? 0,
  };
}

/**
 * Auto-balance: zoom and move the capture so its visible (tilted) shape fills
 * `fill` of the free area and sits in its optical centre, with even margins.
 */
export function balance(p: Placement, style: Style, fill = 0.8): Partial<Style> {
  const quad = cardQuad(p);
  const bb = bounds(quad);
  if (bb.w < 1 || bb.h < 1) return {};
  const target = p.region;
  const k = Math.min((target.w * fill) / bb.w, (target.h * fill) / bb.h);
  const zoom = zoomBy(style.zoom, k);
  const kk = zoom / style.zoom;
  // the projection scales around the card centre, so the bbox centre's offset scales too
  const offX = (bb.x + bb.w / 2 - p.box.cx) * kk;
  // a little more room below than above: the shadow falls downwards
  const offY = (bb.y + bb.h / 2 - p.box.cy) * kk;
  const wantCx = target.x + target.w / 2 - offX;
  const wantCy = target.y + target.h / 2 - offY - target.h * 0.015;
  const anchor = anchorOf(p, style.fit);
  return {
    zoom,
    posX: round1(clamp(((wantCx - anchor.x - anchor.w / 2) / anchor.w) * 100, -LIMITS.pos, LIMITS.pos)),
    posY: round1(clamp(((wantCy - anchor.y - anchor.h / 2) / anchor.h) * 100, -LIMITS.pos, LIMITS.pos)),
  };
}

/** Shift held while rotating or tilting by a handle: steps of this many degrees. */
export const SNAP_DEG = 15;

const snapDeg = (v: number, snap: boolean) => (snap ? Math.round(v / SNAP_DEG) * SNAP_DEG : Math.round(v));

/**
 * Rotation in the plane (Axe Z) from the rotate handle: the pointer turns around
 * the card's centre (cx, cy); a0 and a1 are its start and current angles, in radians.
 */
export function rotateBy(startZ: number, a0: number, a1: number, snap = false): number {
  let d = ((a1 - a0) * 180) / Math.PI;
  // the shortest way round, so crossing ±180° does not jump
  d = ((((d + 180) % 360) + 360) % 360) - 180;
  return clamp(snapDeg(startZ + d, snap), -LIMITS.rotZ, LIMITS.rotZ);
}

/**
 * Tilt in perspective from an edge handle. `along` is how far the pointer went
 * across that edge, along the card's own axis (pixels, outwards positive for the
 * right / bottom edges): pulling an edge outwards brings it closer.
 *  - left / right edges turn around the vertical axis (Axe Y),
 *  - top / bottom edges turn around the horizontal axis (Axe X).
 */
export function edgeTiltBy(axis: 'x' | 'y', start: number, along: number, snap = false): number {
  const v = axis === 'y' ? start - along * 0.35 : start + along * 0.35;
  return clamp(snapDeg(v, snap), -LIMITS.rotXY, LIMITS.rotXY);
}

type Pt = { x: number; y: number };

/** The part of segment a-b inside the rectangle [x0, x1] × [y0, y1] (Liang–Barsky), or null. */
export function clipSegment(a: Pt, b: Pt, x0: number, y0: number, x1: number, y1: number): [Pt, Pt] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const edges: [number, number][] = [
    [-dx, a.x - x0],
    [dx, x1 - a.x],
    [-dy, a.y - y0],
    [dy, y1 - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return null;
  }
  return [
    { x: a.x + t0 * dx, y: a.y + t0 * dy },
    { x: a.x + t1 * dx, y: a.y + t1 * dy },
  ];
}

/**
 * Auto-fit into the part of the visual a network really shows (crop guide): zoom
 * down and move the capture so its visible shape stays inside `safe`, with `pad`
 * pixels of margin. A side where the capture already bleeds out of the visual on
 * purpose (a cropped scene) is left alone. Returns null when nothing needs to move.
 */
export function fitInside(p: Placement, style: Style, safe: Rect, pad = 0): Partial<Style> | null {
  const bb = bounds(cardQuad(p));
  if (bb.w < 1 || bb.h < 1) return null;
  const eps = 0.5;
  // allowed span on each axis; a bleeding side has no limit
  const lo = { x: bb.x < -eps ? -Infinity : safe.x + pad, y: bb.y < -eps ? -Infinity : safe.y + pad };
  const hi = { x: bb.x + bb.w > p.W + eps ? Infinity : safe.x + safe.w - pad, y: bb.y + bb.h > p.H + eps ? Infinity : safe.y + safe.h - pad };
  const inside = bb.x >= lo.x - eps && bb.y >= lo.y - eps && bb.x + bb.w <= hi.x + eps && bb.y + bb.h <= hi.y + eps;
  if (inside) return null;
  const room = (a: number, b: number, size: number) => (Number.isFinite(a) && Number.isFinite(b) ? (b - a) / size : Infinity);
  const k = Math.min(1, room(lo.x, hi.x, bb.w), room(lo.y, hi.y, bb.h));
  const zoom = k < 1 ? zoomBy(style.zoom, k) : style.zoom;
  const kk = zoom / style.zoom;
  // the projection scales around the card centre
  const nb = { x: p.box.cx + (bb.x - p.box.cx) * kk, y: p.box.cy + (bb.y - p.box.cy) * kk, w: bb.w * kk, h: bb.h * kk };
  const shift = (start: number, size: number, a: number, b: number) => (start < a ? a - start : start + size > b ? b - (start + size) : 0);
  const dx = shift(nb.x, nb.w, lo.x, hi.x);
  const dy = shift(nb.y, nb.h, lo.y, hi.y);
  const anchor = anchorOf(p, style.fit);
  return {
    zoom,
    posX: round1(clamp(style.posX + (dx / Math.max(1, anchor.w)) * 100, -LIMITS.pos, LIMITS.pos)),
    posY: round1(clamp(style.posY + (dy / Math.max(1, anchor.h)) * 100, -LIMITS.pos, LIMITS.pos)),
  };
}

/**
 * While dragging: a box `b` (visual pixels) close to an edge of `safe` snaps onto it.
 * Returns the shift to apply and which edges snapped.
 */
export function snapToSafe(b: Rect, safe: Rect, dist: number): { dx: number; dy: number; x: 'left' | 'right' | null; y: 'top' | 'bottom' | null } {
  let dx = 0;
  let dy = 0;
  let x: 'left' | 'right' | null = null;
  let y: 'top' | 'bottom' | null = null;
  if (Math.abs(b.x - safe.x) < dist) [dx, x] = [safe.x - b.x, 'left'];
  else if (Math.abs(b.x + b.w - (safe.x + safe.w)) < dist) [dx, x] = [safe.x + safe.w - (b.x + b.w), 'right'];
  if (Math.abs(b.y - safe.y) < dist) [dy, y] = [safe.y - b.y, 'top'];
  else if (Math.abs(b.y + b.h - (safe.y + safe.h)) < dist) [dy, y] = [safe.y + safe.h - (b.y + b.h), 'bottom'];
  return { dx, dy, x, y };
}
