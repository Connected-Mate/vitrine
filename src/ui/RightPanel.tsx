import { useState } from 'react';
import { captionStatus } from '../core/caption';
import { FORMATS, sizeLabel } from '../core/formats';
import { backgroundOf } from '../render/backgrounds';
import { type ExportType, type FrameKind, type Style, type TextPos } from '../core/state';
import { LOOP_SECONDS } from '../scenes/util';
import { ActionButton, ChoiceRow, ColorField, Icon, Panel, Section, SectionAction, SliderRow, TextRow, ToggleCard } from './controls';
import { RatioSwatch, shortName } from './LeftPanel';
import { NetworkLogo } from './logos/NetworkLogo';

export type BusyKind = null | 'one' | 'zip' | 'copy';

interface RightProps {
  style: Style;
  onStyle: (patch: Partial<Style>) => void;
  linked: boolean;
  onLinked: (v: boolean) => void;
  speed: number;
  onSpeed: (v: number) => void;
  caption: string;
  onCaption: (v: string) => void;
  exportType: ExportType;
  onExportType: (v: ExportType) => void;
  exportScale: 1 | 2;
  onExportScale: (v: 1 | 2) => void;
  /** Zoom and centre the capture with even margins. */
  onBalance: () => void;
  compensate: boolean;
  onCompensate: (v: boolean) => void;
  showCompensate: boolean;
  selected: string[];
  onToggleFormat: (id: string) => void;
  activeIsSplit: boolean;
  busy: BusyKind;
  onExportOne: () => void;
  onExportZip: () => void;
  onCopyCaption: () => Promise<boolean>;
  onCollapse: () => void;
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

const gradient = (colors: string[]) => `linear-gradient(90deg, ${colors.join(', ')})`;

function Counter({ text, network, label }: { text: string; network: 'x' | 'linkedin'; label: string }) {
  const st = captionStatus(text, network);
  const pct = Math.min(1, st.count / st.limit);
  return (
    <span className={`counter${st.over ? ' is-over' : ''}`} data-testid={`count-${network}`} aria-label={`${label} : ${st.count} caractères sur ${st.limit}${st.over ? ', trop long' : ''}`}>
      <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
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
  const bg = backgroundOf(style);
  const pal = bg.palettes.find((x) => x.name === style.palette) ?? bg.palettes[0];
  const [copied, setCopied] = useState(false);
  const [allFormats, setAllFormats] = useState(false);
  const ext = p.exportType.toUpperCase();
  const exportLabel = p.activeIsSplit ? `Exporter ${ext} (ZIP)` : `Exporter ${ext}`;
  const duration = LOOP_SECONDS * (100 / p.speed);
  const listed = allFormats ? FORMATS : FORMATS.filter((f) => p.selected.includes(f.id));

  return (
    <Panel side="right" title="Style" label="Style et export" onCollapse={p.onCollapse}>
      <Section title="Fond">
        <ColorField
          label={`Palette du fond ${bg.name}`}
          swatch={gradient(pal?.colors ?? bg.defaultPalette)}
          name={pal?.name ?? bg.name}
          value={pal?.name ?? ''}
          options={bg.palettes.map((x) => ({ name: x.name, swatch: gradient(x.colors) }))}
          onPick={(name) => onStyle({ palette: name })}
          percent={style.intensity}
          onPercent={(v) => onStyle({ intensity: v })}
        />
      </Section>
      <ToggleCard
        label="Fond transparent"
        description={style.transparent ? (p.exportType === 'jpg' ? 'Le JPG n’a pas de transparence : fond blanc. Choisis PNG.' : 'Seule la capture et son ombre sont exportées (PNG).') : 'Pour poser la capture sur ta propre page.'}
        checked={style.transparent}
        onChange={(v) => onStyle({ transparent: v })}
        testId="transparent-bg"
      />

      <Section title="Position">
        <div className="fields">
          <SliderRow label="Position verticale" value={style.posY} min={-60} max={60} unit="%" reset={0} onChange={(v) => onStyle({ posY: v })} />
          <SliderRow label="Position horizontale" value={style.posX} min={-60} max={60} unit="%" reset={0} onChange={(v) => onStyle({ posX: v })} />
          <ActionButton icon={<Icon.balance />} onClick={p.onBalance} testId="balance">
            Équilibrer les marges
          </ActionButton>
          <p className="field-hint">Ou directement sur l’image : glisse, molette pour zoomer, Maj + glisser pour incliner, double-clic pour revenir.</p>
        </div>
      </Section>

      <ToggleCard
        label="Lier les formats"
        description={p.linked ? 'Le même style pour tous les formats.' : 'Chaque format garde son propre style.'}
        checked={p.linked}
        onChange={p.onLinked}
        testId="link-formats"
      />
      {p.activeIsSplit && (style.layout ?? 'single') === 'single' && (
        <ToggleCard
          label="Une capture par image"
          description={style.perSlide ? 'Chaque image du carrousel montre sa capture : glisse une image sur chacune, ou clique dessus.' : 'Une seule capture traverse toutes les images (panorama).'}
          checked={!!style.perSlide}
          onChange={(v) => onStyle({ perSlide: v })}
          testId="per-slide"
        />
      )}

      <Section title="Forme">
        <div className="fields">
          <SliderRow label="Axe X" value={style.rotX} min={-60} max={60} unit="°" reset={0} onChange={(v) => onStyle({ rotX: v })} />
          <SliderRow label="Axe Y" value={style.rotY} min={-60} max={60} unit="°" reset={0} onChange={(v) => onStyle({ rotY: v })} />
          <SliderRow label="Axe Z" value={style.rotZ} min={-45} max={45} unit="°" reset={0} onChange={(v) => onStyle({ rotZ: v })} />
          <SliderRow label="Zoom" value={style.zoom} min={40} max={260} unit="%" reset={100} onChange={(v) => onStyle({ zoom: v })} />
          <SliderRow label="Arrondi" value={style.radius} min={0} max={60} unit="px" reset={16} disabled={style.frame === 'iphone'} onChange={(v) => onStyle({ radius: v })} />
          <ChoiceRow
            label="Cadrage"
            value={style.fit}
            options={[
              { value: 'fit', label: 'Entière', title: 'La capture entière, avec de la marge' },
              { value: 'fill', label: 'Plein', title: 'La capture remplit le visuel, quitte à être coupée' },
            ]}
            onChange={(v) => onStyle({ fit: v })}
          />
          <ChoiceRow label="Cadre" value={style.frame} options={FRAMES} onChange={(v) => onStyle({ frame: v })} />
        </div>
      </Section>

      <Section title="Finition">
        <div className="fields">
          <SliderRow label="Ombre" value={style.shadow} min={0} max={100} unit="%" reset={60} onChange={(v) => onStyle({ shadow: v })} />
          <SliderRow label="Grain" value={style.grain} min={0} max={100} unit="%" reset={10} onChange={(v) => onStyle({ grain: v })} />
        </div>
      </Section>

      <Section title="Animation">
        <div className="fields">
          <SliderRow
            label="Durée de la boucle"
            value={duration}
            min={LOOP_SECONDS / 3}
            max={LOOP_SECONDS * 4}
            step={0.5}
            reset={LOOP_SECONDS}
            format={(v) => `${v.toFixed(1).replace('.', ',')} s`}
            onChange={(v) => p.onSpeed(Math.round((LOOP_SECONDS / v) * 100))}
          />
        </div>
      </Section>

      <ToggleCard label="Texte sur l’image" description="Un titre et une phrase à côté de la capture." checked={style.textOn} onChange={(v) => onStyle({ textOn: v })} testId="text-on" />
      {style.textOn && (
        <div className="fields fields-loose">
          <TextRow label="Titre" value={style.headline} maxLength={120} placeholder="Ton titre" onChange={(v) => onStyle({ headline: v })} />
          <TextRow label="Sous-titre" value={style.subline} maxLength={200} placeholder="Une phrase" onChange={(v) => onStyle({ subline: v })} />
          <ChoiceRow label="Place" value={style.textPos} options={TEXT_POS} onChange={(v) => onStyle({ textPos: v })} />
        </div>
      )}

      <Section title="Légende du post">
        <div className="fields">
          <textarea className="caption" value={p.caption} rows={4} placeholder="Le texte qui accompagne ton image…" aria-label="Légende du post" onChange={(e) => p.onCaption(e.target.value)} data-testid="caption" />
          <div className="counters">
            <Counter text={p.caption} network="x" label="X" />
            <Counter text={p.caption} network="linkedin" label="LinkedIn" />
          </div>
          <ActionButton
            icon={copied ? <Icon.check /> : <Icon.text />}
            disabled={!p.caption.trim()}
            onClick={async () => {
              if (await p.onCopyCaption()) {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }
            }}
          >
            {copied ? 'Texte copié' : 'Copier le texte'}
          </ActionButton>
        </div>
      </Section>

      <Section
        title="Export"
        edge
        action={<SectionAction label={allFormats ? 'Ne montrer que les formats choisis' : 'Ajouter des formats à l’export'} pressed={allFormats} onClick={() => setAllFormats((v) => !v)} testId="export-add" />}
      >
        <ol className="list" aria-label="Formats exportés ensemble">
          {listed.map((f) => {
            const on = p.selected.includes(f.id);
            return (
              <li key={f.id} className="list-row check-row" data-selected={false}>
                <label className="list-row-select has-logo">
                  <input type="checkbox" checked={on} onChange={() => p.onToggleFormat(f.id)} aria-label={`Inclure ${shortName(f)} dans l’export groupé`} data-format-check={f.id} />
                  <span className="check-box" aria-hidden="true">
                    {on && <Icon.check />}
                  </span>
                  <NetworkLogo network={f.network} size={12} />
                  <span className="list-row-name">{shortName(f)}</span>
                  <span className="list-row-meta">{sizeLabel(f)}</span>
                </label>
                <span className="check-ratio" aria-hidden="true">
                  <RatioSwatch f={f} fill="rgba(13,13,13,.55)" />
                </span>
              </li>
            );
          })}
          {listed.length === 0 && <li className="list-hint">Aucun format : touche + pour en ajouter.</li>}
        </ol>
        <div className="fields export-fields">
          <ChoiceRow
            label="Fichier"
            value={p.exportType}
            options={[
              { value: 'png', label: 'PNG', title: 'Net, sans perte' },
              { value: 'jpg', label: 'JPG', title: 'Plus léger' },
            ]}
            onChange={p.onExportType}
          />
          <ChoiceRow
            label="Taille"
            value={String(p.exportScale) as '1' | '2'}
            options={[
              { value: '1', label: '1×', title: 'La taille demandée par le réseau' },
              { value: '2', label: '2× net', title: 'Deux fois plus de pixels : plus net sur les écrans Retina' },
            ]}
            onChange={(v) => p.onExportScale(v === '2' ? 2 : 1)}
          />
        </div>
      </Section>
      {p.showCompensate && <ToggleCard label="Compenser l’écart de X" description="Carrousel X : l’image suivante continue pile le visuel. Sans effet sur Instagram ni LinkedIn." checked={p.compensate} onChange={p.onCompensate} />}

      <section className="code-section" aria-label="Exporter">
        <h2>Exporter</h2>
        <ActionButton icon={<Icon.download />} shortcut="⌘⇧E" onClick={p.onExportOne} disabled={!!p.busy} busy={p.busy === 'one'} testId="export-one">
          {p.busy === 'one' ? 'Export…' : exportLabel}
        </ActionButton>
        <ActionButton icon={<Icon.archive />} shortcut="⌘⇧S" onClick={p.onExportZip} disabled={!!p.busy || p.selected.length === 0} busy={p.busy === 'zip'} testId="export-zip">
          {p.busy === 'zip' ? 'Préparation…' : `Tout exporter (ZIP) · ${p.selected.length}`}
        </ActionButton>
      </section>
    </Panel>
  );
}
