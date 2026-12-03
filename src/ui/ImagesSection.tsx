import { useEffect, useRef } from 'react';
import type { SourceImage } from '../render/card';
import { EXAMPLE_KEY } from '../core/addImages';
import { Icon, Section } from './controls';
import type { ImageItem } from './LeftPanel';
import './ImagesSection.css';

export interface ImagesSectionProps {
  images: ImageItem[];
  selectedImage: string;
  /** Slot numbers (1-based) where each image shows on the visual, when it shows several. */
  slotOf?: Record<string, number[]>;
  onSelect: (key: string) => void;
  onRemove: (key: string) => void;
  /** Pick a file that takes this image's place (same spot in the list and on the visual). */
  onReplace?: (key: string) => void;
  onAdd: () => void;
  onPaste?: () => void;
}

function Thumb({ src }: { src: SourceImage }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const W = 64;
    const H = 44;
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    const s = Math.max(W / src.w, H / src.h);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(src.canvas, (W - src.w * s) / 2, (H - src.h * s) / 2, src.w * s, src.h * s);
  }, [src]);
  return <canvas ref={ref} width={64} height={44} />;
}

const ReplaceIcon = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8.5A6 6 0 0 1 14.9 6M16 11.5A6 6 0 0 1 5.1 14" />
    <path d="M15.2 2.8v3.6h-3.6M4.8 17.2v-3.6h3.6" />
  </svg>
);

/**
 * The Images section of the left panel: a visible "+ Ajouter" at the top, a drop
 * card while only the example is there, and one row per image (thumbnail, name,
 * where it shows on the visual, Remplacer / Supprimer on hover).
 */
export function ImagesSection(p: ImagesSectionProps) {
  const onlyExample = p.images.length === 1 && p.images[0].key === EXAMPLE_KEY;
  return (
    <Section
      title="Images"
      edge
      action={
        <button type="button" className="add-images-button" onClick={p.onAdd} data-testid="add-image" aria-label="Ajouter des captures">
          <Icon.plus />
          Ajouter
        </button>
      }
    >
      {onlyExample && (
        <div className="drop-card" data-testid="drop-card">
          <p>
            Dépose ou colle tes captures ici <kbd>⌘V</kbd>
          </p>
          <div className="drop-card-actions">
            <button type="button" className="drop-card-button is-primary" onClick={p.onAdd} data-testid="drop-card-pick">
              Choisir…
            </button>
            {p.onPaste && (
              <button type="button" className="drop-card-button" onClick={p.onPaste} data-testid="paste-image" aria-label="Coller l’image du presse-papier">
                <Icon.paste />
                Coller
              </button>
            )}
          </div>
        </div>
      )}
      <ol className="list image-list" aria-label="Images">
        {p.images.map((it) => {
          const example = it.key === EXAMPLE_KEY;
          const selected = it.key === p.selectedImage;
          const slots = p.slotOf?.[it.key];
          return (
            <li key={it.key} className={`image-row${example ? ' is-example' : ''}`} data-selected={selected} data-testid="image-row">
              <button type="button" className="image-row-select" aria-pressed={selected} aria-label={`Utiliser ${it.name}`} onClick={() => p.onSelect(it.key)}>
                <span className="image-row-thumb" aria-hidden="true">
                  <Thumb src={it.src} />
                </span>
                <span className="image-row-text">
                  <span className="image-row-name">{it.name}</span>
                  {example ? (
                    <span className="image-row-meta">exemple — ta capture le remplace</span>
                  ) : (
                    <span className="image-row-meta">
                      {it.src.origW}×{it.src.origH}
                    </span>
                  )}
                </span>
              </button>
              {slots && (
                <span className="slot-badges" data-testid="slot-badges" aria-label={`Sur le visuel : image ${slots.join(', ')}`}>
                  {slots.map((n) => (
                    <b key={n}>{n}</b>
                  ))}
                </span>
              )}
              {!example && (
                <span className="image-row-actions">
                  {p.onReplace && (
                    <button type="button" className="list-row-action" aria-label={`Remplacer ${it.name}`} data-tip="Remplacer" onClick={() => p.onReplace?.(it.key)}>
                      <ReplaceIcon />
                    </button>
                  )}
                  <button type="button" className="list-row-action" aria-label={`Supprimer ${it.name}`} data-tip="Supprimer" onClick={() => p.onRemove(it.key)}>
                    <Icon.close />
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {!onlyExample && (
        <div className="list-hint paste-row">
          <span>
            Glisse ou colle <kbd>⌘V</kbd> pour en ajouter
          </span>
          {p.onPaste && (
            <button type="button" className="paste-button" onClick={p.onPaste} data-testid="paste-image" aria-label="Coller l’image du presse-papier">
              <Icon.paste />
              Coller
            </button>
          )}
        </div>
      )}
    </Section>
  );
}
