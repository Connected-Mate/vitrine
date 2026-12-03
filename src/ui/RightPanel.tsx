import { useState } from 'react';
import { captionStatus } from '../core/caption';
import { BG_PARAMS, PALETTES, type ExportType, type FrameKind, type Style, type TextPos } from '../core/state';
import { Icon, Section, Segmented, SliderRow, Switch, TextRow } from './controls';

export type BusyKind = null | 'one' | 'zip' | 'copy';

interface RightProps {
  style: Style;
  onStyle: (patch: Partial<Style>) => void;
  caption: string;
  onCaption: (v: string) => void;
  exportType: ExportType;
  onExportType: (v: ExportType) => void;
  compensate: boolean;
  onCompensate: (v: boolean) => void;
  showCompensate: boolean;
  hasImage: boolean;
  selectedCount: number;
  activeName: string;
  activeIsSplit: boolean;
  busy: BusyKind;
  onExportOne: () => void;
  onExportZip: () => void;
  onCopyImage: () => void;
  onCopyCaption: () => Promise<boolean>;
}

const FRAMES: { value: FrameKind; label: string; title: string }[] = [
  { value: 'none', label: 'Aucun', title: 'Sans cadre' },
  { value: 'macos', label: 'macOS', title: 'Fenêtre macOS' },
  { value: 'browser', label: 'Web', title: 'Fenêtre de navigateur' },
  { value: 'iphone', label: 'iPhone', title: 'Téléphone' },
];

const TEXT_POS: { value: TextPos; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'left', label: 'Gauche' },
  { value: 'top', label: 'Haut' },
  { value: 'bottom', label: 'Bas' },
];

function Counter({ text, network, label }: { text: string; network: 'x' | 'linkedin'; label: string }) {
  const st = captionStatus(text, network);
  const pct = Math.min(1, st.count / st.limit);
  return (
    <span className={`counter${st.over ? ' is-over' : ''}`} data-testid={`count-${network}`} aria-label={`${label} : ${st.count} caractères sur ${st.limit}${st.over ? ', trop long' : ''}`}>
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" className="counter-track" />
        <circle cx="8" cy="8" r="6.5" className="counter-fill" style={{ strokeDasharray: `${pct * 40.84} 40.84` }} />
      </svg>
      <span>{label}</span>
      <b>
        {st.count.toLocaleString('fr-FR')} / {st.limit.toLocaleString('fr-FR')}
      </b>
    </span>
  );
}

export function RightPanel(p: RightProps) {
  const { style, onStyle } = p;
  const params = BG_PARAMS[style.bg];
  const [copied, setCopied] = useState(false);
  const exportLabel = p.activeIsSplit ? `Exporter ${p.activeName} (ZIP)` : `Exporter ${p.exportType.toUpperCase()}`;

  return (
    <aside className="panel panel-right" aria-label="Style et export">
      <header className="panel-head">
        <h1 className="panel-title">Style</h1>
      </header>
      <div className="panel-scroll">
        <Section title="Inclinaison">
          <SliderRow label="Axe X" value={style.rotX} min={-60} max={60} unit="°" centered reset={0} onChange={(v) => onStyle({ rotX: v })} />
          <SliderRow label="Axe Y" value={style.rotY} min={-60} max={60} unit="°" centered reset={0} onChange={(v) => onStyle({ rotY: v })} />
          <SliderRow label="Axe Z" value={style.rotZ} min={-45} max={45} unit="°" centered reset={0} onChange={(v) => onStyle({ rotZ: v })} />
        </Section>

        <Section title="Cadrage">
          <SliderRow label="Zoom" value={style.zoom} min={40} max={260} unit="%" reset={100} onChange={(v) => onStyle({ zoom: v })} />
          <Segmented
            label="Recadrage"
            value={style.fit}
            options={[
              { value: 'fit', label: 'Entière', title: 'La capture entière, avec de la marge' },
              { value: 'fill', label: 'Plein cadre', title: 'La capture remplit le visuel, quitte à être coupée' },
            ]}
            onChange={(v) => onStyle({ fit: v })}
          />
          <SliderRow label="Position X" value={style.posX} min={-60} max={60} unit="%" centered reset={0} onChange={(v) => onStyle({ posX: v })} />
          <SliderRow label="Position Y" value={style.posY} min={-60} max={60} unit="%" centered reset={0} onChange={(v) => onStyle({ posY: v })} />
        </Section>

        <Section title="Capture">
          <SliderRow label="Ombre" value={style.shadow} min={0} max={100} unit="%" reset={60} onChange={(v) => onStyle({ shadow: v })} />
          <SliderRow label="Arrondi" value={style.radius} min={0} max={60} unit="px" reset={16} disabled={style.frame === 'iphone'} onChange={(v) => onStyle({ radius: v })} />
          <div className="row-label-line">Cadre</div>
          <Segmented label="Cadre" value={style.frame} options={FRAMES} onChange={(v) => onStyle({ frame: v })} className="seg-4" />
        </Section>

        <Section title="Fond">
          <div className="palettes" role="radiogroup" aria-label="Palette du fond">
            {PALETTES.map((pal) => (
              <button
                key={pal.id}
                type="button"
                role="radio"
                aria-checked={style.palette === pal.id}
                className={`palette${style.palette === pal.id ? ' is-on' : ''}`}
                onClick={() => onStyle({ palette: pal.id })}
                data-palette={pal.id}
              >
                <i style={{ background: `linear-gradient(90deg, ${pal.colors.join(', ')})` }} aria-hidden="true" />
                <span>{pal.name}</span>
              </button>
            ))}
          </div>
          <SliderRow label="Intensité" value={style.bgB} min={0} max={100} unit="%" reset={60} onChange={(v) => onStyle({ bgB: v })} />
          {params.a && <SliderRow label={params.a} value={style.bgA} min={0} max={100} unit="%" reset={50} onChange={(v) => onStyle({ bgA: v })} />}
          {params.dark && <Switch label="Fond sombre" checked={style.dark} onChange={(v) => onStyle({ dark: v })} />}
          <SliderRow label="Grain" value={style.grain} min={0} max={100} unit="%" reset={10} onChange={(v) => onStyle({ grain: v })} />
        </Section>

        <Section title="Texte" aside={<Switch label="Afficher le texte" checked={style.textOn} onChange={(v) => onStyle({ textOn: v })} compact />}>
          {style.textOn && (
            <>
              <TextRow label="Titre" value={style.headline} maxLength={120} placeholder="Ton titre" onChange={(v) => onStyle({ headline: v })} />
              <TextRow label="Sous-titre" value={style.subline} maxLength={200} placeholder="Une phrase" onChange={(v) => onStyle({ subline: v })} />
              <Segmented label="Position du texte" value={style.textPos} options={TEXT_POS} onChange={(v) => onStyle({ textPos: v })} className="seg-4" />
            </>
          )}
        </Section>

        <Section title="Légende du post">
          <textarea
            className="caption"
            value={p.caption}
            rows={4}
            placeholder="Le texte qui accompagne ton image…"
            aria-label="Légende du post"
            onChange={(e) => p.onCaption(e.target.value)}
            data-testid="caption"
          />
          <div className="counters">
            <Counter text={p.caption} network="x" label="X" />
            <Counter text={p.caption} network="linkedin" label="LinkedIn" />
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!p.caption.trim()}
            onClick={async () => {
              if (await p.onCopyCaption()) {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }
            }}
          >
            {copied ? <Icon.check /> : <Icon.copy />}
            {copied ? 'Texte copié' : 'Copier le texte'}
          </button>
        </Section>

        <Section title="Export">
          <Segmented
            label="Type de fichier"
            value={p.exportType}
            options={[
              { value: 'png', label: 'PNG', title: 'Net, sans perte' },
              { value: 'jpg', label: 'JPG', title: 'Plus léger' },
            ]}
            onChange={p.onExportType}
          />
          {p.showCompensate && (
            <Switch label="Compenser l’écart de X" hint="Le visuel reste continu entre les images" checked={p.compensate} onChange={p.onCompensate} />
          )}
          <div className="export-actions">
            <button type="button" className="btn btn-primary" disabled={!p.hasImage || !!p.busy} aria-busy={p.busy === 'one'} onClick={p.onExportOne} data-testid="export-one">
              <Icon.download />
              {p.busy === 'one' ? 'Export…' : exportLabel}
            </button>
            <button
              type="button"
              className="btn"
              disabled={!p.hasImage || !!p.busy || p.selectedCount === 0}
              aria-busy={p.busy === 'zip'}
              onClick={p.onExportZip}
              data-testid="export-zip"
            >
              <Icon.archive />
              {p.busy === 'zip' ? 'Préparation…' : `Tout exporter (ZIP) · ${p.selectedCount}`}
            </button>
            <button type="button" className="btn btn-ghost" disabled={!p.hasImage || !!p.busy} aria-busy={p.busy === 'copy'} onClick={p.onCopyImage} data-testid="copy-image">
              <Icon.image />
              Copier l’image
            </button>
          </div>
          {!p.hasImage && <p className="hint">Ajoute une capture pour exporter.</p>}
          {p.hasImage && p.selectedCount === 0 && <p className="hint">Coche au moins un format à gauche pour l’export groupé.</p>}
        </Section>
      </div>
    </aside>
  );
}
