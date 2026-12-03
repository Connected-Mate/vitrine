import type { DragEvent as RDragEvent } from 'react';
import { dragOut } from '../core/dragOut';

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
}

/**
 * The images of a split post, each exported on its own, to drag out of the page
 * (into the post composer of another tab, the desktop…) or to copy with a click.
 */
export function SlideStrip({ slides, network, onCopy }: SlideStripProps) {
  if (!slides.length) return null;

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
    <div className="slide-strip" role="group" aria-label={`Images du post à glisser vers ${network}`} data-testid="slide-strip">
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
              <span className="slide-strip-num" aria-hidden="true">
                {i + 1}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
