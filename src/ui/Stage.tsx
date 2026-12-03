import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import type { Composition } from '../core/formats';
import type { Style } from '../core/state';
import type { SourceImage } from '../render/card';
import { renderOptsFor, type Renderer } from '../render/renderer';
import { isAnimated } from '../render/backgrounds';

export interface Clock {
  /** Seconds shown when paused, and the frame every export uses. */
  t: number;
  playing: boolean;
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
  /** When set, dragging on the visual moves the capture (delta in % of the visual size). */
  onDrag?: (dxPct: number, dyPct: number) => void;
}

/** Live preview: the same renderer as the export, at the size of the screen. */
export function Stage({ comp, style, src, renderer, clock, playing, fontEpoch, label, inset = [32, 32, 32, 32], speed = 100, onDrag }: StageProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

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

  const speedRef = useRef(speed);
  speedRef.current = speed;
  const drag = useRef<{ x: number; y: number } | null>(null);

  const latest = useRef({ style, src, comp });
  latest.current = { style, src, comp };

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !box.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(dispW * dpr);
    cv.height = Math.round(dispH * dpr);
    let raf = 0;
    let last = performance.now() / 1000;
    const animate = playing && isAnimated(style.bg);
    const frame = () => {
      const now = performance.now() / 1000;
      if (animate) clock.current.t += (now - last) * (speedRef.current / 100);
      last = now;
      const l = latest.current;
      renderer.render(cv, l.style, l.src, clock.current.t, renderOptsFor(l.comp));
      if (animate) raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [renderer, clock, playing, style, src, comp, dispW, dispH, box.w, fontEpoch]);

  const n = comp.tiles.length;
  return (
    <div className="stage" ref={wrap} style={{ padding: `${it}px ${ir}px ${ib}px ${il}px` }}>
      <div
        className={`stage-frame${onDrag ? ' is-draggable' : ''}`}
        style={{ width: dispW, height: dispH }}
        onPointerDown={(e) => {
          if (!onDrag) return;
          drag.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!onDrag || !drag.current) return;
          const dx = e.clientX - drag.current.x;
          const dy = e.clientY - drag.current.y;
          drag.current = { x: e.clientX, y: e.clientY };
          onDrag((dx / dispW) * 100, (dy / dispH) * 100);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <canvas ref={canvas} className="stage-canvas" style={{ width: dispW, height: dispH }} role="img" aria-label={label} data-testid="stage-canvas" />
        {n > 1 &&
          comp.tiles.slice(0, -1).map((t, i) => (
            <span
              key={i}
              className="stage-seam"
              aria-hidden="true"
              style={{ left: (t.x + t.w) * s, width: Math.max(2, comp.gap * s) }}
            />
          ))}
        {n > 1 &&
          comp.tiles.map((t, i) => (
            <span key={`n${i}`} className="stage-num" aria-hidden="true" style={{ left: t.x * s + 10 }}>
              {i + 1}
            </span>
          ))}
      </div>
    </div>
  );
}
