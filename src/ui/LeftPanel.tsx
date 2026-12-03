import { useEffect, useRef } from 'react';
import { FORMATS, NETWORK_LABEL, sizeLabel, type Format } from '../core/formats';
import { applyScene, DEFAULT_STYLE, SCENES, type Style } from '../core/state';
import type { SourceImage } from '../render/card';
import type { Renderer } from '../render/renderer';
import { Icon, ListRow, Panel, Section, SectionAction, Tile } from './controls';

/** Short names shown on the format tiles. */
export const FORMAT_SHORT: Record<string, string> = {
  'x-single': 'X 16:9',
  'x-portrait': 'X 4:5',
  'x-split-2': 'X ×2',
  'x-split-3': 'X ×3',
  'x-split-4': 'X ×4',
  'linkedin-square': 'LinkedIn carré',
  'linkedin-portrait': 'LinkedIn 4:5',
  'linkedin-landscape': 'LinkedIn lien',
  'instagram-square': 'Insta carré',
  'instagram-portrait': 'Insta 4:5',
  'instagram-story': 'Story',
  'open-graph': 'Open Graph',
  'product-hunt': 'Product Hunt',
};

export const shortName = (f: Format) => FORMAT_SHORT[f.id] ?? `${NETWORK_LABEL[f.network]} ${f.name}`;

/** The format's shape, drawn inside the tile's swatch (one block per image of a split). */
export function RatioSwatch({ f, fill }: { f: Format; fill: string }) {
  const n = f.split ?? 1;
  const maxH = 12;
  const maxW = 48;
  const s = Math.min(maxH / f.h, (maxW - (n - 1) * 2) / (n * f.w));
  const w = Math.max(4, Math.round(f.w * s));
  const h = Math.max(5, Math.round(f.h * s));
  return (
    <span className="ratio">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} style={{ width: w, height: h, background: fill }} />
      ))}
    </span>
  );
}

/** Short scene names for the tiles; the full name stays in the tooltip. */
const SCENE_SHORT: Record<string, string> = { couches: 'Couches', arc: 'Arc', pixels: 'Pixels' };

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
  onCollapse: () => void;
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
        <div className="tiles" role="group" aria-label="Format">
          {FORMATS.map((f) => (
            <Tile
              key={f.id}
              name={shortName(f)}
              pressed={f.id === active}
              title={`${NETWORK_LABEL[f.network]} · ${f.name} · ${sizeLabel(f)}`}
              data={{ 'data-format': f.id, 'aria-label': `${shortName(f)}, ${sizeLabel(f)} pixels` }}
              onClick={() => p.onActivate(f.id)}
              swatch={<RatioSwatch f={f} fill="rgba(13,13,13,.72)" />}
            />
          ))}
        </div>
      </Section>

      <Section title="Scène">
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
                <button type="button" className="list-row-action" aria-label={`Retirer ${it.name}`} data-tip="Retirer" onClick={() => p.onRemoveImage(it.key)}>
                  <Icon.close />
                </button>
              }
            />
          ))}
        </ol>
        <p className="list-hint">
          Glisse ta capture ou <kbd>⌘V</kbd>
        </p>
      </Section>
    </Panel>
  );
}
