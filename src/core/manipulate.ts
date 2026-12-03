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
