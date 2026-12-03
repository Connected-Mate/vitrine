import { useEffect, useLayoutEffect, useRef, useState, type DragEvent as RDragEvent, type KeyboardEvent as RKeyboardEvent, type MutableRefObject, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import type { Composition } from '../core/formats';
import type { Style } from '../core/state';
import type { SourceImage } from '../render/card';
import { placeCard, renderOptsFor, type Renderer, type RenderOpts } from '../render/renderer';
import { isAnimated } from '../render/backgrounds';
import { anchorOf, cardQuad, LIMITS, moveBy, tiltBy, wheelFactor, zoomBy, type Placement } from '../core/manipulate';
import { dragOut } from '../core/dragOut';
import { readingOrder, slotAt, slotNumber, type SlotShape } from '../core/slots';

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
}

type Drag =
  | { mode: 'move'; x: number; y: number; posX: number; posY: number; id: number }
  | { mode: 'tilt'; x: number; y: number; rotX: number; rotY: number; id: number }
  | { mode: 'scale'; cx: number; cy: number; d0: number; zoom: number; id: number };

const TRANSPARENT = (style: Style) => !!(style as Style & { transparent?: boolean }).transparent;

/** Live preview: the same renderer as the export, at the size of the screen. Also the place to move the capture by hand. */
export function Stage({ comp, style, src, renderer, clock, playing, fontEpoch, label, inset = [32, 32, 32, 32], speed = 100, renderOpts, onStyle, onReset, safe, overlay, placementRef, onSlotFiles, onSlotClick, onSlotOrder, onSlideCopy }: StageProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const frameEl = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [drag, setDrag] = useState<Drag['mode'] | null>(null);
  const [guides, setGuides] = useState({ x: false, y: false });
  const [slots, setSlots] = useState<SlotShape[]>([]);
  const [hotSlot, setHotSlot] = useState<number | null>(null);
  const down = useRef<{ x: number; y: number; t: number } | null>(null);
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
    else startDrag(e, { mode: 'move', x: e.clientX, y: e.clientY, posX: style.posX, posY: style.posY, id: e.pointerId });
  };

  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const cb = latest.current.onStyle;
    if (!d || !cb || e.pointerId !== d.id) return;
    if (d.mode === 'move') {
      const pl = latest.current.placement;
      const anchor = pl ? anchorOf(pl, style.fit) : { x: 0, y: 0, w: comp.W, h: comp.H };
      const r = moveBy(d, (e.clientX - d.x) / k, (e.clientY - d.y) / k, anchor, !e.altKey);
      setGuides((g) => (g.x === r.snapX && g.y === r.snapY ? g : { x: r.snapX, y: r.snapY }));
      cb({ posX: r.posX, posY: r.posY });
    } else if (d.mode === 'tilt') {
      cb(tiltBy(d, e.clientX - d.x, e.clientY - d.y));
    } else {
      const rect = frameEl.current!.getBoundingClientRect();
      const dist = Math.hypot(e.clientX - rect.left - d.cx, e.clientY - rect.top - d.cy);
      cb({ zoom: zoomBy(d.zoom, dist / Math.max(4, d.d0)) });
    }
  };

  const endDrag = () => {
    dragRef.current = null;
    setDrag(null);
    setGuides({ x: false, y: false });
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
  const inside = (v: number, max: number) => Math.max(9, Math.min(max - 9, v));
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
        aria-label={onStyle ? `${label}. Glisse pour déplacer la capture, molette pour zoomer, Maj et glisser pour l’incliner, double-clic pour revenir. Au clavier : flèches, + et −, 0.` : undefined}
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
                className="stage-num is-copy"
                style={{ left: t.x * k + 10, top: t.y * k + 10 }}
                aria-label={`Copier l’image ${i + 1}`}
                data-tip={`Copier l’image ${i + 1}`}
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
                <svg viewBox="0 0 20 20" width="11" height="11" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="7.25" y="7.25" width="9.5" height="9.5" rx="2.5" />
                  <path d="M12.75 7.25v-1.5a2.5 2.5 0 0 0-2.5-2.5h-4.5a2.5 2.5 0 0 0-2.5 2.5v4.5a2.5 2.5 0 0 0 2.5 2.5h1.5" />
                </svg>
              </button>
            ) : (
              <span key={`n${i}`} className="stage-num" aria-hidden="true" style={{ left: t.x * k + 10, top: t.y * k + 10 }}>
                {i + 1}
              </span>
            ),
          )}

        {quad && onStyle && placement && (
          <>
            <span
              className="stage-handle stage-handle-scale"
              data-stage-handle="scale"
              data-testid="handle-scale"
              title="Glisser pour agrandir ou réduire"
              aria-hidden="true"
              style={{ left: inside(quad[2].x, dispW), top: inside(quad[2].y, dispH) }}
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
              className="stage-handle stage-handle-tilt"
              data-stage-handle="tilt"
              data-testid="handle-tilt"
              title="Glisser pour incliner en 3D (ou Maj + glisser n’importe où)"
              aria-hidden="true"
              style={{ left: inside(quad[1].x, dispW), top: inside(quad[1].y, dispH) }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                startDrag(e, { mode: 'tilt', x: e.clientX, y: e.clientY, rotX: style.rotX, rotY: style.rotY, id: e.pointerId });
              }}
            >
              <svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true">
                <path d="M3.5 8a4.5 4.5 0 0 1 8.2-2.6M12.5 8a4.5 4.5 0 0 1-8.2 2.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                <path d="M11.9 2.6v2.9H9M4.1 13.4v-2.9H7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </>
        )}

        {overlay?.({ dispW, dispH, visualW: comp.W, visualH: comp.H })}
      </div>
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
