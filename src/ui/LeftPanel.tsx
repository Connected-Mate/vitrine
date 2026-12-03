import { useEffect, useRef } from 'react';
import { FORMATS, NETWORK_LABEL, sizeLabel, type Format, type Network } from '../core/formats';
import { applyScene, DEFAULT_STYLE, SCENES, type Style } from '../core/state';
import type { SourceImage } from '../render/card';
import type { Renderer } from '../render/renderer';
import { Section } from './controls';

function RatioGlyph({ f }: { f: Format }) {
  const n = f.split ?? 1;
  // all glyphs share one height scale so ratios compare at a glance
  const maxH = 22;
  const maxW = 40;
  const s = Math.min(maxH / f.h, (maxW - (n - 1) * 2) / (n * f.w), 22 / 1080);
  const w = Math.max(4, f.w * s);
  const h = Math.max(6, f.h * s);
  return (
    <span className="ratio" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} style={{ width: w, height: h }} />
      ))}
    </span>
  );
}

interface LeftProps {
  active: string;
  selected: string[];
  style: Style;
  src: SourceImage | null;
  thumbSrc: SourceImage | null;
  renderer: Renderer;
  fontEpoch: number;
  onActivate: (id: string) => void;
  onToggle: (id: string) => void;
  onScene: (id: string) => void;
}

const GROUPS: Network[] = ['x', 'linkedin', 'instagram', 'web'];

export function LeftPanel({ active, selected, style, src, thumbSrc, renderer, fontEpoch, onActivate, onToggle, onScene }: LeftProps) {
  const thumbs = useRef<Record<string, HTMLCanvasElement | null>>({});

  // Scene thumbnails are real renders of the current capture, one scene per idle slot.
  useEffect(() => {
    const image = src ?? thumbSrc;
    if (!image) return;
    let cancelled = false;
    const tall = image.h / image.w > 1.35;
    const queue = [...SCENES];
    const work = makeWork();
    function makeWork() {
      return () => {
        if (cancelled) return;
        const scene = queue.shift();
        if (!scene) return;
        const cv = thumbs.current[scene.id];
        if (cv) {
          cv.width = 232;
          cv.height = 146;
          const st = applyScene({ ...DEFAULT_STYLE, headline: 'Votre titre', subline: '', badge: '' }, scene.id, tall);
          renderer.render(cv, st, image, 2.4);
        }
        setTimeout(work, 30);
      };
    }
    const id = setTimeout(work, 60);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [src, thumbSrc, renderer, fontEpoch]);

  return (
    <aside className="panel panel-left" aria-label="Formats et scènes">
      <header className="panel-head">
        <span className="brand">
          <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="#141416" />
            <path d="M8 21 14 9h10l-6 12z" fill="#f5f5f5" />
            <path d="M8 21h10l-1.600 3.200H6.400z" fill="#ff5a3c" />
          </svg>
          Vitrine
        </span>
        <span className="panel-count" aria-live="polite">{selected.length} format{selected.length > 1 ? 's' : ''} à exporter</span>
      </header>
      <div className="panel-scroll">
        <Section title="Formats">
          {GROUPS.map((net) => (
            <div className="format-group" key={net} role="group" aria-label={`Formats ${NETWORK_LABEL[net]}`}>
              <h3>{NETWORK_LABEL[net]}</h3>
              <div className="format-grid">
                {FORMATS.filter((f) => f.network === net).map((f) => {
                  const isActive = f.id === active;
                  const isSel = selected.includes(f.id);
                  return (
                    <div key={f.id} className={`format${isActive ? ' is-active' : ''}${isSel ? ' is-selected' : ''}`}>
                      <button
                        type="button"
                        className="format-main"
                        aria-pressed={isActive}
                        aria-label={`${NETWORK_LABEL[f.network]} ${f.name}, ${sizeLabel(f)} pixels : afficher`}
                        data-format={f.id}
                        onClick={() => onActivate(f.id)}
                      >
                        <RatioGlyph f={f} />
                        <span className="format-text">
                          <b>{f.name}</b>
                          <small>{sizeLabel(f)}</small>
                        </span>
                      </button>
                      <label className="format-check" title={isSel ? 'Retirer de l’export' : 'Ajouter à l’export'}>
                        <input
                          type="checkbox"
                          checked={isSel}
                          onChange={() => onToggle(f.id)}
                          aria-label={`Inclure ${NETWORK_LABEL[f.network]} ${f.name} dans l’export`}
                          data-format-check={f.id}
                        />
                        <span aria-hidden="true" />
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </Section>
        <Section title="Scènes">
          <div className="scene-grid" role="group" aria-label="Scènes">
            {SCENES.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`scene${style.scene === s.id ? ' is-active' : ''}`}
                aria-pressed={style.scene === s.id}
                title={s.title}
                data-scene={s.id}
                onClick={() => onScene(s.id)}
              >
                <canvas ref={(el) => { thumbs.current[s.id] = el; }} width={232} height={146} aria-hidden="true" />
                <span>{s.name}</span>
              </button>
            ))}
          </div>
        </Section>
      </div>
    </aside>
  );
}
