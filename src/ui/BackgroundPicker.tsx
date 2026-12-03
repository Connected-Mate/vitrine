import { useEffect, useMemo, useRef, useState } from 'react';
import { BG_FAMILIES, FAMILY_BY_ID, variantOf, variantPatch, type BgVariant } from '../core/bgFamilies';
import type { Style } from '../core/state';
import { drawBackground } from '../render/backgrounds';
import type { SourceImage } from '../render/card';
import { getBackground } from '../scenes';
import { ActionButton, Icon, SliderRow, Tile } from './controls';
import './BackgroundPicker.css';

interface Props {
  style: Style;
  onStyle: (patch: Partial<Style>) => void;
  /** The screenshot: some backgrounds are made from it (ASCII, pixels, colours). */
  src: SourceImage;
  fontEpoch: number;
  hasOwnBackdrop: boolean;
  onPickBackdrop: () => void;
  onClearBackdrop: () => void;
}

const TW = 228, TH = 144;

/** Paint a variant's background into a tile canvas (a checkerboard for "Transparent"). */
function paint(cv: HTMLCanvasElement, v: BgVariant, style: Style, src: SourceImage): void {
  cv.width = TW;
  cv.height = TH;
  const ctx = cv.getContext('2d')!;
  if (v.transparent) {
    const s = 12;
    for (let y = 0; y < TH; y += s) for (let x = 0; x < TW; x += s) {
      ctx.fillStyle = ((x + y) / s) % 2 ? '#ffffff' : '#e4e4e7';
      ctx.fillRect(x, y, s, s);
    }
    return;
  }
  drawBackground(ctx, TW, TH, { ...style, bg: v.bg, palette: v.palette, transparent: false }, src, 2.4);
}

/**
 * "Fond": first the families (one live tile each), then, inside a family, every variant
 * as a live tile and the settings of that background. Any background goes with any scene.
 */
export function BackgroundPicker({ style, onStyle, src, fontEpoch, hasOwnBackdrop, onPickBackdrop, onClearBackdrop }: Props) {
  const current = variantOf(style, hasOwnBackdrop);
  const [open, setOpen] = useState<string | null>(null);
  const family = open ? FAMILY_BY_ID[open] : null;
  const canvases = useRef<Record<string, HTMLCanvasElement | null>>({});

  // what each tile shows: in the family grid, the current variant for the current family
  const shown = useMemo(
    () => (family ? family.variants.map((v) => ({ key: v.id, v })) : BG_FAMILIES.map((f) => ({ key: `f:${f.id}`, v: f.id === current.family.id ? current.variant : f.variants[0] }))),
    [family, current.family.id, current.variant],
  );

  // tiles are painted one per idle slot, so opening a family never stalls the page
  const look = [style.intensity, style.grain, src.id, fontEpoch].join('|');
  useEffect(() => {
    let cancelled = false;
    const queue = [...shown];
    const work = () => {
      if (cancelled) return;
      const it = queue.shift();
      if (!it) return;
      const cv = canvases.current[it.key];
      if (cv) paint(cv, it.v.own ? { ...it.v, palette: style.palette } : it.v, style, src);
      setTimeout(work, 16);
    };
    const id = setTimeout(work, 30);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, look]);

  const pick = (v: BgVariant) => {
    if (v.own) {
      onStyle(variantPatch(v));
      onPickBackdrop();
      return;
    }
    if (hasOwnBackdrop && v.bg === 'picture') onClearBackdrop();
    onStyle(variantPatch(v));
  };

  if (!family) {
    return (
      <div className="bg-picker">
        <div className="tiles" role="group" aria-label="Familles de fonds">
          {BG_FAMILIES.map((f) => {
            const isCur = f.id === current.family.id;
            return (
              <Tile
                key={f.id}
                name={f.name}
                tall
                pressed={isCur}
                title={isCur ? `${f.name} : ${current.variant.name}` : f.hint}
                data={{ 'data-bg-family': f.id, ...(f.id === 'transparent' ? { 'data-testid': 'transparent-bg' } : {}) }}
                onClick={() => {
                  if (f.variants.length === 1) pick(f.variants[0]);
                  else setOpen(f.id);
                }}
                swatch={<canvas ref={(el) => { canvases.current[`f:${f.id}`] = el; }} width={TW} height={TH} />}
              />
            );
          })}
        </div>
        <p className="bg-current" data-testid="bg-current">
          {current.family.name} · {current.variant.name}
        </p>
        <BgSettings style={style} onStyle={onStyle} transparent={style.transparent} />
      </div>
    );
  }

  // variants grouped by background (a family can hold several kinds)
  const groups: { bg: string; items: BgVariant[] }[] = [];
  for (const v of family.variants) {
    const g = groups.find((x) => x.bg === v.bg && !v.own);
    if (g) g.items.push(v);
    else groups.push({ bg: v.own ? 'own' : v.bg, items: [v] });
  }
  return (
    <div className="bg-picker">
      <button type="button" className="bg-back" onClick={() => setOpen(null)} data-testid="bg-back">
        <span aria-hidden="true">←</span> Familles
        <b>{family.name}</b>
      </button>
      {groups.map((g) => (
        <div key={g.bg} className="bg-group">
          {groups.filter((x) => x.bg !== 'own').length > 1 && g.bg !== 'own' && <p className="bg-group-title">{getBackground(g.bg).name}</p>}
          <div className="tiles" role="group" aria-label={`Fonds ${family.name}`}>
            {g.items.map((v) => (
              <Tile
                key={v.id}
                name={v.own ? 'Ton image' : v.palette}
                tall
                pressed={v.id === current.variant.id}
                title={v.own ? 'Choisis une image à toi, ou glisse-la sur le fond de l’aperçu' : v.name}
                data={{ 'data-bg-variant': v.id }}
                onClick={() => pick(v)}
                swatch={
                  v.own ? (
                    <span className="bg-own" aria-hidden="true">
                      <Icon.plus />
                    </span>
                  ) : (
                    <canvas ref={(el) => { canvases.current[v.id] = el; }} width={TW} height={TH} />
                  )
                }
              />
            ))}
          </div>
        </div>
      ))}
      {family.id === 'photos' && hasOwnBackdrop && (
        <ActionButton icon={<Icon.close />} onClick={onClearBackdrop} testId="bg-clear-own">
          Revenir aux images proposées
        </ActionButton>
      )}
      <BgSettings style={style} onStyle={onStyle} transparent={style.transparent} />
    </div>
  );
}

function BgSettings({ style, onStyle, transparent }: { style: Style; onStyle: (p: Partial<Style>) => void; transparent: boolean }) {
  if (transparent) return <p className="field-hint">Seule la capture et son ombre sont exportées (PNG).</p>;
  return (
    <div className="fields bg-settings">
      <SliderRow label="Intensité du fond" value={style.intensity} min={0} max={100} unit="%" reset={60} onChange={(v) => onStyle({ intensity: v })} />
      <SliderRow label="Grain" value={style.grain} min={0} max={100} unit="%" reset={10} onChange={(v) => onStyle({ grain: v })} />
    </div>
  );
}
