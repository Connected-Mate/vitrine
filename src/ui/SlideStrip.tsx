import type { DragEvent as RDragEvent } from 'react';
import { dragOut } from '../core/dragOut';
import './CopySteps.css';

export interface StripSlide {
  name: string;
  /** blob: URL of the exported PNG. */
  url: string;
  file: File;
  w: number;
  h: number;
}

interface SlideStripProps {
  slides: StripSlide[];
  /** Name of the network, for the label ("Glisser vers X"). */
  network: string;
  onCopy: (index: number) => void;
  /** Images already copied, in post order. */
  copied?: boolean[];
  /** The image the copy button copies next (0-based). */
  next?: number;
  /** A copy is being made. */
  busy?: boolean;
}

const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧'];

/**
 * The images of a split post, each exported on its own, to drag out of the page
 * (into the post composer of another tab, the desktop…) or to copy with a click.
 */
export function SlideStrip({ slides, network, onCopy, copied = [], next = 0, busy }: SlideStripProps) {
  if (!slides.length) return null;
  const n = slides.length;
  const done = (i: number) => !!copied[i];
  const all = slides.every((_, i) => done(i));

  const onDragStart = (e: RDragEvent<HTMLImageElement>, s: StripSlide) => {
    dragOut.active = true;
    const dt = e.dataTransfer;
    dt.effectAllowed = 'copy';
    const abs = new URL(s.url, location.href).href;
    // Chrome: dropping on the desktop or in Finder saves the PNG under its export name
    try {
      dt.setData('DownloadURL', `image/png:${s.name}:${abs}`);
    } catch {
      /* not supported */
    }
    // Where supported: the PNG itself, as a file, for upload zones that accept dropped files
    try {
      dt.items.add(s.file);
    } catch {
      /* not supported */
    }
  };
  const onDragEnd = () => {
    dragOut.active = false;
  };

  return (
    <div className="slide-strip has-steps" role="group" aria-label={`Images du post à glisser vers ${network}`} data-testid="slide-strip">
      {/* copy one image at a time, in order: a stepper that says where you are */}
      <div className={`copy-steps${all ? ' is-all' : ''}`} data-testid="copy-steps">
        {all ? (
          <span className="copy-steps-done" data-testid="copy-steps-all">
            <CheckIcon /> Toutes les images sont copiées — colle-les dans l’ordre
          </span>
        ) : (
          <ol className="copy-steps-list" aria-label="Copier les images une par une">
            {slides.map((_, i) => (
              <li key={i} className="copy-step-item">
                {i > 0 && (
                  <span className="copy-step-arrow" aria-hidden="true">
                    →
                  </span>
                )}
                <button
                  type="button"
                  className={`copy-step${done(i) ? ' is-done' : ''}${i === next ? ' is-next' : ''}`}
                  onClick={() => onCopy(i)}
                  disabled={busy}
                  aria-current={i === next ? 'step' : undefined}
                  data-testid={`copy-step-${i + 1}`}
                  data-state={done(i) ? 'done' : i === next ? 'next' : 'todo'}
                  aria-label={done(i) ? `Image ${i + 1} copiée — la recopier` : `Copier l’image ${i + 1} sur ${n}`}
                >
                  <span className="copy-step-num" aria-hidden="true">
                    {CIRCLED[i] ?? i + 1}
                  </span>
                  {done(i) ? (
                    <>
                      Copiée <CheckIcon />
                    </>
                  ) : (
                    <>
                      <CopyIcon /> {i === next ? `Copier l’image ${i + 1}` : `Image ${i + 1}`}
                    </>
                  )}
                </button>
              </li>
            ))}
          </ol>
        )}
        <span className="visually-hidden" aria-live="polite" data-testid="copy-steps-live">
          {all ? 'Toutes les images sont copiées. Colle-les dans l’ordre.' : copied.some(Boolean) ? `Image ${copied.lastIndexOf(true) + 1} copiée. Prochaine : image ${next + 1}.` : ''}
        </span>
      </div>
      <span className="slide-strip-label">Glisser vers {network}</span>
      <ol className="slide-strip-list">
        {slides.map((s, i) => (
          <li key={s.url}>
            {/* a div, not a <button>: some browsers refuse to drag anything out of a button */}
            <div
              role="button"
              tabIndex={0}
              className="slide-strip-thumb"
              onClick={() => onCopy(i)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onCopy(i);
                }
              }}
              aria-label={`Image ${i + 1} sur ${slides.length}, ${s.w}×${s.h} : glisse-la dans ton post, ou clique pour la copier`}
              data-tip={`Image ${i + 1} : glisse-la ou clique pour la copier`}
              data-testid={`strip-slide-${i + 1}`}
              data-file={s.name}
            >
              {/* the picture itself is dragged: Chrome then also carries the image data, as for any web image */}
              <img src={s.url} alt="" draggable onDragStart={(e) => onDragStart(e, s)} onDragEnd={onDragEnd} data-testid={`strip-img-${i + 1}`} style={{ aspectRatio: `${s.w} / ${s.h}` }} />
              <span className={`slide-strip-num${done(i) ? ' is-done' : ''}`} aria-hidden="true">
                {done(i) ? '✓' : i + 1}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 20 20" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="7.25" y="7.25" width="9.5" height="9.5" rx="2.5" />
      <path d="M12.75 7.25v-1.5a2.5 2.5 0 0 0-2.5-2.5h-4.5a2.5 2.5 0 0 0-2.5 2.5v4.5a2.5 2.5 0 0 0 2.5 2.5h1.5" />
    </svg>
  );
}
