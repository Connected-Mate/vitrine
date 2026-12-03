import { useEffect, useRef } from 'react';
import { applyScene, DEFAULT_STYLE, SCENES, type Style } from '../core/state';
import type { SourceImage } from '../render/card';
import type { Renderer } from '../render/renderer';
import { Icon, ListRow, Panel, Section, SectionAction, Tile } from './controls';
import { FormatPicker } from './logos/FormatPicker';

// Format names, ratio swatch and picker live in ./logos (re-exported: names stay stable).
export { FORMAT_SHORT, RatioSwatch, shortName } from './logos/formatLabels';

/** Short scene names for the tiles; the full name stays in the tooltip. */
const SCENE_SHORT: Record<string, string> = { couches: 'Couches', arc: 'Arc', pixels: 'Pixels', 'gros-plan': 'Loupe', 'avant-apres': 'Duo', rognage: 'Rognage', 'couleur-auto': 'Couleurs' };

/** Small die for the "Au hasard" button. */
function DiceIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="2.75" y="2.75" width="12.5" height="12.5" rx="3" />
      <circle cx="6.4" cy="6.4" r=".9" fill="currentColor" stroke="none" />
      <circle cx="9" cy="9" r=".9" fill="currentColor" stroke="none" />
      <circle cx="11.6" cy="11.6" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export interface ImageItem {
  key: string;
  src: SourceImage;
  name: string;
}

interface LeftProps {
  active: string;
  style: Style;
  images: ImageItem[];
  selectedImage: string;
  thumbSrc: SourceImage;
  renderer: Renderer;
  fontEpoch: number;
  onActivate: (id: string) => void;
  onScene: (id: string) => void;
  onSelectImage: (key: string) => void;
  onRemoveImage: (key: string) => void;
  onAddImage: () => void;
  /** Read an image from the clipboard (the "Coller" button). */
  onPasteImage?: () => void;
  /** Slot numbers (1-based) where each image shows on the visual, when it shows several. */
  slotOf?: Record<string, number[]>;
  onCollapse: () => void;
  /** "Au hasard": another scene, palette and small variations. */
  onRandom?: () => void;
}

function Thumb({ src }: { src: SourceImage }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = 28;
    c.height = 28;
    const ctx = c.getContext('2d')!;
    const s = Math.max(28 / src.w, 28 / src.h);
    ctx.clearRect(0, 0, 28, 28);
    ctx.drawImage(src.canvas, (28 - src.w * s) / 2, (28 - src.h * s) / 2, src.w * s, src.h * s);
  }, [src]);
  return <canvas ref={ref} width={28} height={28} />;
}

export function LeftPanel(p: LeftProps) {
  const { active, style, renderer, fontEpoch } = p;
  const thumbs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const current = p.images.find((i) => i.key === p.selectedImage)?.src ?? p.thumbSrc;

  // Scene swatches are real renders of the current capture, one scene per idle slot.
  useEffect(() => {
    const image = current;
    let cancelled = false;
    const tall = image.h / image.w > 1.35;
    const queue = [...SCENES];
    const work = () => {
      if (cancelled) return;
      const scene = queue.shift();
      if (!scene) return;
      const cv = thumbs.current[scene.id];
      if (cv) {
        cv.width = 228;
        cv.height = 144;
        const st = applyScene({ ...DEFAULT_STYLE, headline: 'Votre titre', subline: '', badge: '' }, scene.id, tall);
        renderer.render(cv, st, image, 2.4);
      }
      setTimeout(work, 30);
    };
    const id = setTimeout(work, 60);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [current, renderer, fontEpoch]);

  return (
    <Panel side="left" title="Mise en page" label="Mise en page : formats, scènes et images" onCollapse={p.onCollapse}>
      <Section title="Format">
        <FormatPicker active={active} onActivate={p.onActivate} />
      </Section>

      <Section
        title="Scène"
        action={
          p.onRandom && (
            <button type="button" className="icon-button section-action" aria-label="Au hasard" data-tip="Au hasard" data-testid="randomize" onClick={p.onRandom}>
              <DiceIcon />
            </button>
          )
        }
      >
        <div className="tiles" role="group" aria-label="Scène">
          {SCENES.map((s) => (
            <Tile
              key={s.id}
              name={SCENE_SHORT[s.id] ?? s.name}
              tall
              pressed={style.scene === s.id}
              title={s.title}
              data={{ 'data-scene': s.id }}
              onClick={() => p.onScene(s.id)}
              swatch={<canvas ref={(el) => { thumbs.current[s.id] = el; }} width={228} height={144} />}
            />
          ))}
        </div>
      </Section>

      <Section title="Images" edge action={<SectionAction label="Ajouter des captures" onClick={p.onAddImage} testId="add-image" />}>
        <ol className="list" aria-label="Images">
          {p.images.map((it) => (
            <ListRow
              key={it.key}
              testId="image-row"
              swatch={<Thumb src={it.src} />}
              name={it.name}
              selected={it.key === p.selectedImage}
              selectLabel={`Utiliser ${it.name}`}
              onSelect={() => p.onSelectImage(it.key)}
              actions={
                <>
                  {p.slotOf?.[it.key] && (
                    <span className="slot-badges" data-testid="slot-badges" aria-label={`Sur le visuel : image ${p.slotOf[it.key].join(', ')}`}>
                      {p.slotOf[it.key].map((n) => (
                        <b key={n}>{n}</b>
                      ))}
                    </span>
                  )}
                  <button type="button" className="list-row-action" aria-label={`Retirer ${it.name}`} data-tip="Retirer" onClick={() => p.onRemoveImage(it.key)}>
                    <Icon.close />
                  </button>
                </>
              }
            />
          ))}
        </ol>
        <div className="list-hint paste-row">
          <span>
            Glisse ta capture ou <kbd>⌘V</kbd>
          </span>
          {p.onPasteImage && (
            <button type="button" className="paste-button" onClick={p.onPasteImage} data-testid="paste-image" aria-label="Coller l’image du presse-papier">
              <Icon.paste />
              Coller
            </button>
          )}
        </div>
      </Section>
    </Panel>
  );
}
