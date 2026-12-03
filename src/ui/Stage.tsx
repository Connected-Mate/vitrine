import { useEffect, useLayoutEffect, useRef, useState, type DragEvent as RDragEvent, type KeyboardEvent as RKeyboardEvent, type MutableRefObject, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import type { Composition } from '../core/formats';
import type { Style } from '../core/state';
import type { SourceImage } from '../render/card';
import { placeCard, renderOptsFor, type Renderer, type RenderOpts } from '../render/renderer';
import { isAnimated } from '../render/backgrounds';
import { anchorOf, bounds, cardQuad, clipSegment, edgeTiltBy, LIMITS, moveBy, rotateBy, snapToSafe, tiltBy, wheelFactor, zoomBy, type Placement } from '../core/manipulate';
import type { CropGuide } from '../core/cropGuide';
import { dragOut } from '../core/dragOut';
import { readingOrder, slotAt, slotNumber, type SlotShape } from '../core/slots';
import './Interactions.css';

export interface Clock {
  /** Seconds shown when paused, and the frame every export uses. */
  t: number;
  playing: boolean;
}

/** Geometry handed to overlays drawn on top of the visual (scene handles…). */
export interface StageGeometry {
  dispW: number;
  dispH: number;
  visualW: number;
  visualH: number;
}

interface StageProps {
  comp: Composition;
  style: Style;
  src: SourceImage | null;
  renderer: Renderer;
  clock: MutableRefObject<Clock>;
  playing: boolean;
  fontEpoch: number;
  label: string;
  /** Extra space kept free around the visual, in CSS pixels: top, right, bottom, left. */
  inset?: [number, number, number, number];
  /** Background animation speed, in % of normal. */
  speed?: number;
  /** Extra render options (second image, stacked images…), merged with the composition's. */
  renderOpts?: RenderOpts;
  /** When set, the capture can be moved, zoomed and tilted by hand on the canvas. */
  onStyle?: (patch: Partial<Style>) => void;
  /** Double-click: back to the scene's own position, zoom and tilt. */
  onReset?: () => void;
  /** Bands hidden by the app's interface (stories), in pixels of one image. */
  safe?: { top: number; bottom: number };
  /** Drawn above the visual, in its displayed size. */
  overlay?: (g: StageGeometry) => ReactNode;
  /** Receives where the card was placed on the last frame (for auto-balance). */
  placementRef?: MutableRefObject<Placement | null>;
  /** Files dropped on one screenshot of the visual (slot index, 0 = main). */
  onSlotFiles?: (index: number, files: File[]) => void;
  /** A click (no drag) on one screenshot: where, in CSS pixels of the displayed visual. */
  onSlotClick?: (index: number, at: { x: number; y: number }) => void;
  /** Called with the number of image slots of the last frame. */
  /** Called with the slot indices in reading order (their count is the number of slots). */
  onSlotOrder?: (order: number[]) => void;
  /** Split formats: the number on each image also copies that image (0-based). */
  onSlideCopy?: (index: number) => void;
  /** Split formats: images already copied (shown with a check). */
  copiedSlides?: boolean[];
  /** What the network really shows ("Zone visible sur X"): the rest is dimmed, and a dragged capture snaps to its edges. */
  cropGuide?: CropGuide | null;
}

type Drag =
  | { mode: 'move'; x: number; y: number; posX: number; posY: number; id: number; bb?: { x: number; y: number; w: number; h: number } }
  | { mode: 'tilt'; x: number; y: number; rotX: number; rotY: number; id: number }
  | { mode: 'scale'; cx: number; cy: number; d0: number; zoom: number; id: number }
  /** Rotate handle: turn around the card's centre (frame pixels), Axe Z. */
  | { mode: 'rotate'; cx: number; cy: number; a0: number; rotZ: number; id: number }
  /** Edge handle: tilt in perspective; (ux, uy) = the card's own axis across that edge. */
  | { mode: 'edgex' | 'edgey'; x: number; y: number; ux: number; uy: number; start: number; id: number };

/** First-time hint near the capture, until the first gesture (remembered in this browser). */
const HINT_KEY = 'vitrine:hint-manip';
const hintSeen = () => {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
};

/** Keep handles this many CSS pixels inside the visual. */
const EDGE_M = 12;

interface Handles {
  scale: { x: number; y: number };
  rotate: { x: number; y: number };
  edges: { side: 'top' | 'right' | 'bottom' | 'left'; x: number; y: number; angle: number }[];
  centre: { x: number; y: number };
  /** Unit vectors of the card's own axes on screen: left → right, top → bottom. */
  u: { x: number; y: number };
  v: { x: number; y: number };
}

/** Where the handles go: on the visible part of the card, never two on the same spot. */
function handlesFor(quad: { x: number; y: number }[], W: number, H: number): Handles {
  const [x0, y0, x1, y1] = [EDGE_M, EDGE_M, W - EDGE_M, H - EDGE_M];
  const inRect = (p: { x: number; y: number }) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  const clampPt = (p: { x: number; y: number }) => ({ x: Math.max(x0, Math.min(x1, p.x)), y: Math.max(y0, Math.min(y1, p.y)) });
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const unit = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  };
  const centre = { x: quad.reduce((s, q) => s + q.x, 0) / 4, y: quad.reduce((s, q) => s + q.y, 0) / 4 };
  const u = unit(mid(quad[0], quad[3]), mid(quad[1], quad[2]));
  const v = unit(mid(quad[0], quad[1]), mid(quad[3], quad[2]));
  // scale: the bottom-right corner, or the first corner that is on screen
  const sc = [2, 3, 1, 0].map((i) => quad[i]).find(inRect) ?? clampPt(quad[2]);
  // rotate: just outside a corner (top-right first), away from the scale handle
  const far = (p: { x: number; y: number }) => Math.hypot(p.x - sc.x, p.y - sc.y) > 34;
  const outside = (i: number) => {
    const d = unit(centre, quad[i]);
    return { x: quad[i].x + d.x * 22, y: quad[i].y + d.y * 22 };
  };
  const rot = [1, 0, 3, 2].map(outside).find((p) => inRect(p) && far(p)) ?? [1, 0, 3, 2].map((i) => clampPt(outside(i))).find(far) ?? clampPt({ x: sc.x - 40, y: sc.y - 40 });
  const sides = [
    ['top', 0, 1],
    ['right', 1, 2],
    ['bottom', 2, 3],
    ['left', 3, 0],
  ] as const;
  const edges: Handles['edges'] = [];
  for (const [side, a, b] of sides) {
    const seg = clipSegment(quad[a], quad[b], x0, y0, x1, y1);
    if (!seg || Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y) < 40) continue;
    const m = mid(seg[0], seg[1]);
    if (Math.hypot(m.x - sc.x, m.y - sc.y) < 26 || Math.hypot(m.x - rot.x, m.y - rot.y) < 26) continue;
    edges.push({ side, x: m.x, y: m.y, angle: (Math.atan2(quad[b].y - quad[a].y, quad[b].x - quad[a].x) * 180) / Math.PI });
  }
  return { scale: sc, rotate: rot, edges, centre, u, v };
}

const fmtDeg = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}°`;

const TRANSPARENT = (style: Style) => !!(style as Style & { transparent?: boolean }).transparent;

/** Live preview: the same renderer as the export, at the size of the screen. Also the place to move the capture by hand. */
export function Stage({ comp, style, src, renderer, clock, playing, fontEpoch, label, inset = [32, 32, 32, 32], speed = 100, renderOpts, onStyle, onReset, safe, overlay, placementRef, onSlotFiles, onSlotClick, onSlotOrder, onSlideCopy, copiedSlides, cropGuide }: StageProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const frameEl = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [drag, setDrag] = useState<Drag['mode'] | null>(null);
  const [guides, setGuides] = useState({ x: false, y: false });
  const [safeSnap, setSafeSnap] = useState<{ x: 'left' | 'right' | null; y: 'top' | 'bottom' | null }>({ x: null, y: null });
  const [slots, setSlots] = useState<SlotShape[]>([]);
  const [hotSlot, setHotSlot] = useState<number | null>(null);
  const down = useRef<{ x: number; y: number; t: number } | null>(null);
  /** Live value next to the pointer while rotating or tilting by a handle. */
  const [readout, setReadout] = useState<{ x: number; y: number; text: string } | null>(null);
  const [hint, setHint] = useState(() => !hintSeen());
  const moved = useRef(false);
  const doneHint = () => {
    setHint(false);
    try {
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      /* not remembered: shown again next time */
    }
  };
  const clickTimer = useRef(0);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // displayed size of the whole visual, ratio kept
  const [it, ir, ib, il] = inset;
  const availW = Math.max(40, box.w - il - ir);
  const availH = Math.max(40, box.h - it - ib);
  const s = Math.min(availW / comp.W, availH / comp.H);
  const dispW = Math.max(1, Math.floor(comp.W * s));
  const dispH = Math.max(1, Math.floor(comp.H * s));
  /** CSS pixels per visual pixel. */
  const k = dispW / comp.W;

  const speedRef = useRef(speed);
  speedRef.current = speed;
  const dragRef = useRef<Drag | null>(null);

  const latest = useRef({ style, src, comp, renderOpts, onStyle, k, placement, slots, onSlotOrder });
  latest.current = { style, src, comp, renderOpts, onStyle, k, placement, slots, onSlotOrder };
  /** Zoom accumulated between two React renders (fast wheel events). */
  const zoomAcc = useRef(style.zoom);
  zoomAcc.current = style.zoom;

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !box.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(dispW * dpr);
    cv.height = Math.round(dispH * dpr);
    let raf = 0;
    let last = performance.now() / 1000;
    let lastKey = '';
    let lastSlotKey = '';
    const animate = playing && isAnimated(style.bg);
    const frame = () => {
      const now = performance.now() / 1000;
      if (animate) clock.current.t += (now - last) * (speedRef.current / 100);
      last = now;
      const l = latest.current;
      renderer.render(cv, l.style, l.src, clock.current.t, { ...renderOptsFor(l.comp), ...l.renderOpts });
      // where the card landed, in visual pixels (the canvas is drawn at dispW × dpr)
      const pl = readPlacement(renderer, cv, l.style, l.src, l.comp);
      const key = pl ? [pl.box.cx, pl.box.cy, pl.box.cw, pl.box.ch, pl.tilt.rotX, pl.tilt.rotY, pl.tilt.rotZ, pl.region.x, pl.region.w].map((v) => Math.round(v)).join('|') : '';
      if (placementRef) placementRef.current = pl;
      const sl = readSlots(renderer, cv, l.comp, pl);
      const slotKey = sl.map((x) => x.index + ':' + x.quad.map((q) => Math.round(q.x) + ',' + Math.round(q.y)).join(' ')).join('|');
      if (slotKey !== lastSlotKey) {
        lastSlotKey = slotKey;
        setSlots(sl);
        l.onSlotOrder?.(sl.length ? readingOrder(sl, l.style.layout === 'stack') : [0]);
      }
      if (key !== lastKey) {
        lastKey = key;
        setPlacement(pl);
      }
      if (animate) raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [renderer, clock, playing, style, src, comp, renderOpts, dispW, dispH, box.w, fontEpoch, placementRef]);

  // wheel and trackpad pinch zoom (non-passive, so the page itself does not scroll)
  useEffect(() => {
    const el = frameEl.current;
    if (!el || !onStyle) return;
    const onWheel = (e: WheelEvent) => {
      const cb = latest.current.onStyle;
      if (!cb) return;
      e.preventDefault();
      const z = zoomBy(zoomAcc.current, wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey));
      zoomAcc.current = z;
      cb({ zoom: z });
    };
    // Safari pinch
    let gestureZoom = 0;
    const gStart = (e: Event) => {
      e.preventDefault();
      gestureZoom = zoomAcc.current;
    };
    const gChange = (e: Event) => {
      e.preventDefault();
      const sc = (e as Event & { scale?: number }).scale ?? 1;
      const z = zoomBy(gestureZoom, sc);
      zoomAcc.current = z;
      latest.current.onStyle?.({ zoom: z });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', gStart);
    el.addEventListener('gesturechange', gChange);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', gStart);
      el.removeEventListener('gesturechange', gChange);
    };
  }, [onStyle]);

  const startDrag = (e: RPointerEvent<HTMLElement>, d: Drag) => {
    dragRef.current = d;
    setDrag(d.mode);
    frameEl.current?.setPointerCapture(e.pointerId);
  };

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!onStyle || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-stage-handle], [data-scene-handle], .scene-handle, [data-slot-menu], [data-slide-copy]')) return;
    down.current = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (e.shiftKey) startDrag(e, { mode: 'tilt', x: e.clientX, y: e.clientY, rotX: style.rotX, rotY: style.rotY, id: e.pointerId });
    else startDrag(e, { mode: 'move', x: e.clientX, y: e.clientY, posX: style.posX, posY: style.posY, id: e.pointerId, bb: placement ? bounds(cardQuad(placement)) : undefined });
  };

  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const cb = latest.current.onStyle;
    if (!d || !cb || e.pointerId !== d.id) return;
    if (d.mode === 'move') {
      const pl = latest.current.placement;
      const anchor = pl ? anchorOf(pl, style.fit) : { x: 0, y: 0, w: comp.W, h: comp.H };
      const r = moveBy(d, (e.clientX - d.x) / k, (e.clientY - d.y) / k, anchor, !e.altKey);
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) moved.current = true;
      setGuides((g) => (g.x === r.snapX && g.y === r.snapY ? g : { x: r.snapX, y: r.snapY }));
      // the crop guide's edges attract the capture too (Alt: no snapping)
      let { posX, posY } = r;
      let edge: { x: 'left' | 'right' | null; y: 'top' | 'bottom' | null } = { x: null, y: null };
      if (cropGuide && d.bb && !e.altKey) {
        const moved = { ...d.bb, x: d.bb.x + ((posX - d.posX) / 100) * anchor.w, y: d.bb.y + ((posY - d.posY) / 100) * anchor.h };
        const sn = snapToSafe(moved, cropGuide.envelope, 8 / k);
        if (sn.x && !r.snapX) posX = Math.round((posX + (sn.dx / anchor.w) * 100) * 10) / 10;
        if (sn.y && !r.snapY) posY = Math.round((posY + (sn.dy / anchor.h) * 100) * 10) / 10;
        edge = { x: r.snapX ? null : sn.x, y: r.snapY ? null : sn.y };
      }
      setSafeSnap((s0) => (s0.x === edge.x && s0.y === edge.y ? s0 : edge));
      cb({ posX, posY });
    } else if (d.mode === 'tilt') {
      cb(tiltBy(d, e.clientX - d.x, e.clientY - d.y));
    } else if (d.mode === 'rotate') {
      const rect = frameEl.current!.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const rotZ = rotateBy(d.rotZ, d.a0, Math.atan2(py - d.cy, px - d.cx), e.shiftKey);
      cb({ rotZ });
      setReadout({ x: px, y: py, text: `Axe Z ${fmtDeg(rotZ)}` });
    } else if (d.mode === 'edgex' || d.mode === 'edgey') {
      const along = (e.clientX - d.x) * d.ux + (e.clientY - d.y) * d.uy;
      const axis = d.mode === 'edgex' ? 'x' : 'y';
      const val = edgeTiltBy(axis, d.start, along, e.shiftKey);
      cb(axis === 'x' ? { rotX: val } : { rotY: val });
      const rect = frameEl.current!.getBoundingClientRect();
      setReadout({ x: e.clientX - rect.left, y: e.clientY - rect.top, text: `Axe ${axis.toUpperCase()} ${fmtDeg(val)}` });
    } else if (d.mode === 'scale') {
      const rect = frameEl.current!.getBoundingClientRect();
      const dist = Math.hypot(e.clientX - rect.left - d.cx, e.clientY - rect.top - d.cy);
      cb({ zoom: zoomBy(d.zoom, dist / Math.max(4, d.d0)) });
    }
  };

  const endDrag = () => {
    const d = dragRef.current;
    // the first real gesture on the capture: the hint has done its job
    if (d && hint && (d.mode !== 'move' || moved.current)) doneHint();
    moved.current = false;
    dragRef.current = null;
    setDrag(null);
    setReadout(null);
    setGuides({ x: false, y: false });
    setSafeSnap({ x: null, y: null });
  };

  /** Pointer in visual pixels. */
  const toVisual = (clientX: number, clientY: number) => {
    const r = frameEl.current!.getBoundingClientRect();
    return { x: (clientX - r.left) / k, y: (clientY - r.top) / k, dx: clientX - r.left, dy: clientY - r.top };
  };

  const onPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = down.current;
    const wasMove = dragRef.current?.mode === 'move';
    endDrag();
    down.current = null;
    if (!d || !wasMove || !onSlotClick || e.shiftKey) return;
    // a click, not a drag: after a short wait (a double-click resets instead), offer to change that screenshot
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || performance.now() - d.t > 600) return;
    const v = toVisual(e.clientX, e.clientY);
    const hit = slotAt(latest.current.slots, v.x, v.y);
    if (hit === null) return;
    window.clearTimeout(clickTimer.current);
    clickTimer.current = window.setTimeout(() => onSlotClick(hit, { x: v.dx, y: v.dy }), 240);
  };

  const hasFiles = (e: RDragEvent) => !dragOut.active && Array.from(e.dataTransfer?.types ?? []).includes('Files');
  const onDragOver = (e: RDragEvent<HTMLDivElement>) => {
    if (!onSlotFiles || !hasFiles(e)) return;
    const v = toVisual(e.clientX, e.clientY);
    const hit = slotAt(latest.current.slots, v.x, v.y);
    setHotSlot((h) => (h === hit ? h : hit));
    if (hit !== null) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };
  const onDrop = (e: RDragEvent<HTMLDivElement>) => {
    const v = toVisual(e.clientX, e.clientY);
    const hit = slotAt(latest.current.slots, v.x, v.y);
    setHotSlot(null);
    if (!onSlotFiles || hit === null || !hasFiles(e)) return;
    const files = Array.from(e.dataTransfer.files ?? []);
    if (!files.length) return;
    e.preventDefault();
    // the window's own drop handler sees this flag and leaves the file to the slot
    (e.nativeEvent as DragEvent & { vitrineSlot?: boolean }).vitrineSlot = true;
    onSlotFiles(hit, files);
  };

  const onKeyDown = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (!onStyle || e.target !== e.currentTarget) return;
    const step = e.shiftKey ? 5 : 1;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const a = arrows[e.key];
    if (a && e.altKey) {
      e.preventDefault();
      onStyle({
        rotY: Math.max(-LIMITS.rotXY, Math.min(LIMITS.rotXY, style.rotY + a[0] * step)),
        rotX: Math.max(-LIMITS.rotXY, Math.min(LIMITS.rotXY, style.rotX - a[1] * step)),
      });
    } else if (a) {
      e.preventDefault();
      onStyle({
        posX: Math.max(-LIMITS.pos, Math.min(LIMITS.pos, style.posX + a[0] * step)),
        posY: Math.max(-LIMITS.pos, Math.min(LIMITS.pos, style.posY + a[1] * step)),
      });
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      onStyle({ zoom: zoomBy(style.zoom, 1.05) });
    } else if (e.key === '-') {
      e.preventDefault();
      onStyle({ zoom: zoomBy(style.zoom, 1 / 1.05) });
    } else if (e.key === '0') {
      e.preventDefault();
      onReset?.();
    }
  };

  const n = comp.tiles.length;
  const order = readingOrder(slots, style.layout === 'stack');
  // the card's outline and handles, in CSS pixels of the displayed visual
  const quad = placement ? cardQuad(placement).map((q) => ({ x: q.x * k, y: q.y * k })) : null;
  const hs = quad ? handlesFor(quad, dispW, dispH) : null;
  const anchor = placement ? anchorOf(placement, style.fit) : null;
  const tileHoles = n > 1 ? comp.tiles.map((t) => `M${t.x * k} ${t.y * k}h${t.w * k}v${t.h * k}h${-t.w * k}z`).join('') : '';

  return (
    <div className="stage" ref={wrap} style={{ padding: `${it}px ${ir}px ${ib}px ${il}px` }}>
      <div
        ref={frameEl}
        className={`stage-frame${onStyle ? ' is-draggable' : ''}${drag ? ` is-${drag}` : ''}${TRANSPARENT(style) ? ' is-transparent' : ''}`}
        style={{ width: dispW, height: dispH }}
        tabIndex={onStyle ? 0 : undefined}
        role={onStyle ? 'group' : undefined}
        aria-roledescription={onStyle ? 'zone de manipulation' : undefined}
        aria-label={onStyle ? `${label}. Glisse pour déplacer la capture, molette pour zoomer, poignée ronde pour tourner, bords pour incliner, Maj et glisser pour l’incliner, double-clic pour revenir. Au clavier : flèches, + et −, 0.` : undefined}
        data-testid="stage-frame"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onDoubleClick={(e) => {
          window.clearTimeout(clickTimer.current);
          if ((e.target as HTMLElement).closest('[data-scene-handle], .scene-handle, [data-slot-menu], [data-slide-copy]')) return;
          onReset?.();
        }}
        onDragOver={onDragOver}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHotSlot(null);
        }}
        onDrop={onDrop}
        data-slots={slots.length}
        onKeyDown={onKeyDown}
      >
        <canvas ref={canvas} className="stage-canvas" style={{ width: dispW, height: dispH }} role="img" aria-label={label} data-testid="stage-canvas" />

        <svg className="stage-svg" width={dispW} height={dispH} aria-hidden="true">
          {n > 1 && comp.gap > 0 && <path className="stage-gap" d={`M0 0h${dispW}v${dispH}h${-dispW}z${tileHoles}`} fillRule="evenodd" />}
          {n > 1 && comp.tiles.map((t, i) => <rect key={i} className="stage-tile" x={t.x * k + 0.5} y={t.y * k + 0.5} width={t.w * k - 1} height={t.h * k - 1} />)}
          {safe &&
            comp.tiles.map((t, i) => (
              <g key={`s${i}`} className="stage-safe">
                <rect x={t.x * k} y={t.y * k} width={t.w * k} height={safe.top * k} />
                <rect x={t.x * k} y={(t.y + t.h - safe.bottom) * k} width={t.w * k} height={safe.bottom * k} />
              </g>
            ))}
          {cropGuide &&
            comp.tiles.map((t, i) => {
              const r = cropGuide.rects[i];
              if (!r) return null;
              return (
                <g key={`crop${i}`} className="stage-crop" data-testid="crop-guide">
                  <path className="stage-crop-dim" fillRule="evenodd" d={`M${t.x * k} ${t.y * k}h${t.w * k}v${t.h * k}h${-t.w * k}z M${r.x * k} ${r.y * k}h${r.w * k}v${r.h * k}h${-r.w * k}z`} />
                  <rect className="stage-crop-line" x={r.x * k + 0.5} y={r.y * k + 0.5} width={Math.max(0, r.w * k - 1)} height={Math.max(0, r.h * k - 1)} data-crop-rect={i} />
                </g>
              );
            })}
          {cropGuide && safeSnap.x && (
            <line className="stage-guide" x1={(safeSnap.x === 'left' ? cropGuide.envelope.x : cropGuide.envelope.x + cropGuide.envelope.w) * k} x2={(safeSnap.x === 'left' ? cropGuide.envelope.x : cropGuide.envelope.x + cropGuide.envelope.w) * k} y1={0} y2={dispH} />
          )}
          {cropGuide && safeSnap.y && (
            <line className="stage-guide" y1={(safeSnap.y === 'top' ? cropGuide.envelope.y : cropGuide.envelope.y + cropGuide.envelope.h) * k} y2={(safeSnap.y === 'top' ? cropGuide.envelope.y : cropGuide.envelope.y + cropGuide.envelope.h) * k} x1={0} x2={dispW} />
          )}
          {quad && onStyle && <polygon className="stage-outline" points={quad.map((q) => `${q.x},${q.y}`).join(' ')} />}
          {slots.length > 1 && slots.map((sl) => <polygon key={`sl${sl.index}`} className="stage-slot" points={sl.quad.map((q) => `${q.x * k},${q.y * k}`).join(' ')} />)}
          {hotSlot !== null &&
            slots
              .filter((sl) => sl.index === hotSlot)
              .map((sl) => <polygon key="hot" className="stage-slot-hot" data-testid="slot-hot" points={sl.quad.map((q) => `${q.x * k},${q.y * k}`).join(' ')} />)}
          {anchor && guides.x && <line className="stage-guide" x1={(anchor.x + anchor.w / 2) * k} x2={(anchor.x + anchor.w / 2) * k} y1={0} y2={dispH} />}
          {anchor && guides.y && <line className="stage-guide" y1={(anchor.y + anchor.h / 2) * k} y2={(anchor.y + anchor.h / 2) * k} x1={0} x2={dispW} />}
        </svg>

        {safe && <span className="stage-safe-label" aria-hidden="true">Zone cachée par l’app</span>}
        {cropGuide && (
          <span className="stage-crop-label" aria-hidden="true" style={{ left: cropGuide.rects[0].x * k + 8, top: (cropGuide.rects[0].y + cropGuide.rects[0].h) * k - 26 }}>
            {cropGuide.label}
          </span>
        )}

        {slots.length > 1 &&
          slots.map((sl) => {
            const xs = sl.quad.map((q) => q.x * k);
            const ys = sl.quad.map((q) => q.y * k);
            const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
            const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
            return (
              <span
                key={`b${sl.index}`}
                className={`stage-slot-badge${hotSlot === sl.index ? ' is-hot' : ''}`}
                aria-hidden="true"
                data-slot-badge={sl.index}
                style={{ left: Math.max(24, Math.min(dispW - 24, cx)), top: Math.max(14, Math.min(dispH - 14, cy)) }}
              >
                {hotSlot === sl.index ? `Lâcher dans l’image ${slotNumber(order, sl.index)}` : `Image ${slotNumber(order, sl.index)}`}
              </span>
            );
          })}
        {slots.length === 1 && hotSlot !== null && (
          <span className="stage-slot-badge is-hot" aria-hidden="true" style={{ left: dispW / 2, top: dispH / 2 }}>
            Lâcher pour remplacer la capture
          </span>
        )}

        {n > 1 &&
          comp.tiles.map((t, i) =>
            onSlideCopy ? (
              <button
                key={`n${i}`}
                type="button"
                className={`stage-num is-copy${copiedSlides?.[i] ? ' is-copied' : ''}`}
                style={{ left: t.x * k + 10, top: t.y * k + 10 }}
                aria-label={copiedSlides?.[i] ? `Image ${i + 1} copiée — la recopier` : `Copier l’image ${i + 1}`}
                data-tip={copiedSlides?.[i] ? `Image ${i + 1} copiée ✓` : `Copier l’image ${i + 1}`}
                data-copied={copiedSlides?.[i] ? 'true' : undefined}
                data-slide-copy={i}
                data-testid={`slide-copy-${i + 1}`}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onSlideCopy(i);
                }}
              >
                <span>{i + 1}</span>
                {copiedSlides?.[i] ? (
                  <svg viewBox="0 0 20 20" width="11" height="11" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4.5 10.5l3.5 3.5 7.5-8" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 20 20" width="11" height="11" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="7.25" y="7.25" width="9.5" height="9.5" rx="2.5" />
                    <path d="M12.75 7.25v-1.5a2.5 2.5 0 0 0-2.5-2.5h-4.5a2.5 2.5 0 0 0-2.5 2.5v4.5a2.5 2.5 0 0 0 2.5 2.5h1.5" />
                  </svg>
                )}
              </button>
            ) : (
              <span key={`n${i}`} className="stage-num" aria-hidden="true" style={{ left: t.x * k + 10, top: t.y * k + 10 }}>
                {i + 1}
              </span>
            ),
          )}

        {hs && onStyle && placement && (
          <>
            <span
              className="stage-handle stage-handle-scale"
              data-stage-handle="scale"
              data-testid="handle-scale"
              data-tip="Agrandir"
              aria-hidden="true"
              style={{ left: hs.scale.x, top: hs.scale.y }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                const rect = frameEl.current!.getBoundingClientRect();
                const cx = placement.box.cx * k;
                const cy = placement.box.cy * k;
                startDrag(e, { mode: 'scale', cx, cy, d0: Math.hypot(e.clientX - rect.left - cx, e.clientY - rect.top - cy), zoom: style.zoom, id: e.pointerId });
              }}
            />
            <span
              className="stage-handle stage-handle-rotate"
              data-stage-handle="rotate"
              data-testid="handle-rotate"
              data-tip="Tourner · Maj : par 15°"
              aria-hidden="true"
              style={{ left: hs.rotate.x, top: hs.rotate.y }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                const rect = frameEl.current!.getBoundingClientRect();
                const { x: cx, y: cy } = hs.centre;
                startDrag(e, { mode: 'rotate', cx, cy, a0: Math.atan2(e.clientY - rect.top - cy, e.clientX - rect.left - cx), rotZ: style.rotZ, id: e.pointerId });
              }}
            >
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                <path d="M13 8.2A5 5 0 1 1 11.3 4.4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                <path d="M11.8 1.6v3.3H8.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            {hs.edges.map((ed) => {
              const axis = ed.side === 'left' || ed.side === 'right' ? 'y' : 'x';
              const dir = axis === 'y' ? hs.u : hs.v;
              return (
                <span
                  key={ed.side}
                  className={`stage-handle stage-handle-edge is-${axis}`}
                  data-stage-handle={`edge-${ed.side}`}
                  data-testid={`handle-edge-${ed.side}`}
                  data-tip={axis === 'y' ? 'Incliner (gauche / droite)' : 'Incliner (haut / bas)'}
                  aria-hidden="true"
                  style={{ left: ed.x, top: ed.y }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    startDrag(e, { mode: axis === 'y' ? 'edgey' : 'edgex', x: e.clientX, y: e.clientY, ux: dir.x, uy: dir.y, start: axis === 'y' ? style.rotY : style.rotX, id: e.pointerId });
                  }}
                >
                  <i style={{ transform: `rotate(${ed.angle}deg)` }} />
                </span>
              );
            })}
          </>
        )}

        {readout && (
          <span className="stage-readout" data-testid="stage-readout" aria-hidden="true" style={{ left: Math.min(dispW - 60, readout.x + 16), top: Math.max(14, readout.y - 26) }}>
            {readout.text}
          </span>
        )}

        {overlay?.({ dispW, dispH, visualW: comp.W, visualH: comp.H })}
      </div>
        {hint && onStyle && placement && (
        <div className="stage-hint" data-testid="stage-hint" data-stage-handle="hint" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <span>
            Glisse pour déplacer · <b>coin</b> pour agrandir · <b>⟳</b> pour tourner · <b>bords</b> pour incliner
          </span>
          <button type="button" aria-label="Compris, masquer l’astuce" data-testid="stage-hint-close" onClick={doneHint}>
            OK
          </button>
        </div>
      )}
    </div>
  );
}

/** The renderer's record of where it put the card, or a computation of it for older renderers. */
function readPlacement(renderer: Renderer, cv: HTMLCanvasElement, style: Style, src: SourceImage | null, comp: Composition): Placement | null {
  if (!src) return null;
  const sx = comp.W / cv.width;
  const rec = (renderer as unknown as { lastPlacement?: Placement | null }).lastPlacement;
  if (rec) {
    const f = comp.W / rec.W;
    return {
      W: comp.W,
      H: comp.H,
      region: { x: rec.region.x * f, y: rec.region.y * f, w: rec.region.w * f, h: rec.region.h * f },
      box: { cx: rec.box.cx * f, cy: rec.box.cy * f, cw: rec.box.cw * f, ch: rec.box.ch * f },
      tilt: rec.tilt,
    };
  }
  const W = cv.width;
  const H = cv.height;
  const region = { x: 0, y: 0, w: W, h: H };
  const b = placeCard(W, H, region, src.w, src.h, style);
  return {
    W: comp.W,
    H: comp.H,
    region: { x: 0, y: 0, w: comp.W, h: comp.H },
    box: { cx: b.cx * sx, cy: b.cy * sx, cw: b.cw * sx, ch: b.ch * sx },
    tilt: { rotX: style.rotX, rotY: style.rotY, rotZ: style.rotZ },
  };
}

/** The renderer's record of each screenshot's outline, in visual pixels; one slot (the card) for older renderers. */
function readSlots(renderer: Renderer, cv: HTMLCanvasElement, comp: Composition, pl: Placement | null): SlotShape[] {
  const rec = (renderer as unknown as { lastSlots?: SlotShape[] | null }).lastSlots;
  const f = comp.W / cv.width;
  if (rec && rec.length) return rec.map((sl) => ({ index: sl.index, quad: sl.quad.map((q) => ({ x: q.x * f, y: q.y * f })) }));
  return pl ? [{ index: 0, quad: cardQuad(pl) }] : [];
}
