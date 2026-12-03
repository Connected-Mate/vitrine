import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Style } from '../core/state';
import type { SourceImage } from '../render/card';
import { regionFor, scenePoints, shotPointAt, type RenderOpts, type ScenePoint } from '../render/renderer';
import './SceneHandles.css';

export interface SceneHandlesProps {
  style: Style;
  /** Size of the whole visual, in its own pixels (composition W x H). */
  visualW: number;
  visualH: number;
  /** Size it is displayed at on screen, in CSS pixels. */
  dispW: number;
  dispH: number;
  src: SourceImage | null;
  onStyle: (patch: Partial<Style>) => void;
  /** Same options as the render (split posts move the text, hence the card). */
  opts?: RenderOpts;
}

const FIELDS = { focus: ['focusX', 'focusY'], cursor: ['cursorX', 'cursorY'] } as const;
const pct = (v: number) => Math.round(v * 100);

/**
 * Draggable points of the active scene (loupe detail, pointer), laid exactly on
 * the rendered point, tilt included. Place it inside the stage frame: it covers
 * it (inset 0) and only the handles catch the pointer.
 */
export function SceneHandles({ style, visualW, visualH, dispW, dispH, src, onStyle, opts }: SceneHandlesProps) {
  const root = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<ScenePoint['key'] | null>(null);
  if (!src || !visualW || !visualH) return null;
  const region = regionFor(style, visualW, visualH, opts);
  const points = scenePoints(style, visualW, visualH, src, opts, region);
  if (!points.length) return null;
  const k = dispW / visualW;

  const patch = (key: ScenePoint['key'], x: number, y: number) => {
    const [fx, fy] = FIELDS[key];
    onStyle({ [fx]: Math.min(1, Math.max(0, x)), [fy]: Math.min(1, Math.max(0, y)) } as Partial<Style>);
  };

  const moveTo = (key: ScenePoint['key'], e: PointerEvent) => {
    const r = root.current?.getBoundingClientRect();
    if (!r) return;
    const vx = ((e.clientX - r.left) / (r.width || dispW)) * visualW;
    const vy = ((e.clientY - r.top) / (r.height || dispH)) * visualH;
    const p = shotPointAt(style, visualW, visualH, src, vx, vy, opts, region);
    patch(key, p.x, p.y);
  };

  const onKey = (pt: ScenePoint) => (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    patch(pt.key, pt.value.x + d[0], pt.value.y + d[1]);
  };

  return (
    <div className="scene-handles" ref={root} style={{ width: dispW, height: dispH }}>
      {points.map((pt) => (
        <button
          key={pt.key}
          type="button"
          className="scene-handle"
          role="slider"
          aria-label={`${pt.label} : glisser, ou flèches du clavier`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct(pt.value.x)}
          aria-valuetext={`${pct(pt.value.x)} % depuis la gauche, ${pct(pt.value.y)} % depuis le haut`}
          data-testid={`handle-${pt.key}`}
          data-dragging={dragging === pt.key}
          title={pt.label}
          style={{ left: pt.x * k, top: pt.y * k }}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(pt.key);
          }}
          onPointerMove={(e) => {
            if (dragging !== pt.key) return;
            e.stopPropagation();
            moveTo(pt.key, e);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setDragging(null);
          }}
          onPointerCancel={() => setDragging(null)}
          onDoubleClick={(e) => e.stopPropagation()}
          onKeyDown={onKey(pt)}
        />
      ))}
    </div>
  );
}
