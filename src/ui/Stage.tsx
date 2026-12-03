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
  /** Extra space kept free around the visual, in CSS pixels. */
  inset?: number;
}

/** Live preview: the same renderer as the export, at the size of the screen. */
export function Stage({ comp, style, src, renderer, clock, playing, fontEpoch, label, inset = 32 }: StageProps) {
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
  const availW = Math.max(40, box.w - inset * 2);
  const availH = Math.max(40, box.h - inset * 2);
  const s = Math.min(availW / comp.W, availH / comp.H);
  const dispW = Math.max(1, Math.floor(comp.W * s));
  const dispH = Math.max(1, Math.floor(comp.H * s));

  const latest = useRef({ style, src, comp });
  latest.current = { style, src, comp };

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !box.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(dispW * dpr);
    cv.height = Math.round(dispH * dpr);
    let raf = 0;
    let start = performance.now() / 1000 - clock.current.t;
    const animate = playing && isAnimated(style.bg);
    const frame = () => {
      if (animate) clock.current.t = performance.now() / 1000 - start;
      const l = latest.current;
      renderer.render(cv, l.style, l.src, clock.current.t, renderOptsFor(l.comp));
      if (animate) raf = requestAnimationFrame(frame);
    };
    start = performance.now() / 1000 - clock.current.t;
    frame();
    return () => cancelAnimationFrame(raf);
  }, [renderer, clock, playing, style, src, comp, dispW, dispH, box.w, fontEpoch]);

  const n = comp.tiles.length;
  return (
    <div className="stage" ref={wrap}>
      <div className="stage-frame" style={{ width: dispW, height: dispH }}>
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
