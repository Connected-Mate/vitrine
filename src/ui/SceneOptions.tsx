import { SERIES_TITLES, type Style } from '../core/state';
import { ChoiceRow, Section, TextRow, ToggleCard } from './controls';

/** Settings that belong to one scene (débord, ruban, titres Avant / Après, cadre du détail). */
export function SceneOptions({ style, onStyle }: { style: Style; onStyle: (p: Partial<Style>) => void }) {
  switch (style.layout) {
    case 'hero':
      return style.scene === 'paysage' ? (
        <Section title="Débord">
          <div className="fields">
            <ChoiceRow
              label="Sortir par"
              value={style.bleed}
              options={[
                { value: 'none', label: 'Aucun', title: 'La fenêtre entière' },
                { value: 'bottom', label: 'Le bas', title: 'Coupée par le bord du bas' },
                { value: 'right', label: 'La droite', title: 'Coupée par le bord de droite' },
              ]}
              onChange={(v) => onStyle({ bleed: v })}
            />
          </div>
        </Section>
      ) : (
        <ToggleCard
          label="Déborder en bas"
          description={style.bleed === 'bottom' ? 'La fenêtre sort par le bas de l’image.' : 'La fenêtre entière, avec de la marge.'}
          checked={style.bleed === 'bottom'}
          onChange={(v) => onStyle({ bleed: v ? 'bottom' : 'none' })}
          testId="bleed-bottom"
        />
      );
    case 'poster':
      return (
        <>
          <ToggleCard label="Ruban en coin" description="Une bande en diagonale dans le coin haut gauche." checked={style.ribbonOn} onChange={(v) => onStyle({ ribbonOn: v })} testId="ribbon-on" />
          {style.ribbonOn && (
            <div className="fields fields-loose">
              <TextRow label="Texte du ruban" value={style.ribbon} maxLength={40} placeholder="Nouveau" onChange={(v) => onStyle({ ribbon: v })} />
            </div>
          )}
        </>
      );
    case 'compare':
      return (
        <Section title="Avant / Après">
          <div className="fields">
            <TextRow label="Titre de gauche" value={style.labelBefore} maxLength={40} placeholder="Avant" onChange={(v) => onStyle({ labelBefore: v })} />
            <TextRow label="Titre de droite" value={style.labelAfter} maxLength={40} placeholder="Après" onChange={(v) => onStyle({ labelAfter: v })} />
            <ChoiceRow
              label="Police"
              value={style.labelFont}
              options={[
                { value: 'serif', label: 'Élégante', title: 'Grandes lettres à empattements, très contrastées' },
                { value: 'bold', label: 'Grasse', title: 'Lettres droites et épaisses' },
              ]}
              onChange={(v) => onStyle({ labelFont: v })}
            />
            <ChoiceRow
              label="Flèche"
              value={style.arrow ? 'on' : 'off'}
              options={[
                { value: 'on', label: 'Oui', title: 'Une fine flèche dessinée à la main' },
                { value: 'off', label: 'Non', title: 'Sans flèche' },
              ]}
              onChange={(v) => onStyle({ arrow: v === 'on' })}
            />
          </div>
        </Section>
      );
    case 'detail':
      return (
        <Section title="Détail">
          <div className="fields">
            <ChoiceRow
              label="Cadre"
              value={style.detailFrame}
              options={[
                { value: 'card', label: 'Carte', title: 'Une carte nette, bord fin, sans ombre' },
                { value: 'vivid', label: 'Couleur vive', title: 'Un épais cadre de couleur vive' },
              ]}
              onChange={(v) => onStyle(v === 'vivid' ? { detailFrame: v, ...(style.bgChosen ? {} : { bg: 'plain', palette: 'Citron' }) } : { detailFrame: v, ...(style.bgChosen ? {} : { bg: 'plain', palette: 'Craie' }) })}
            />
          </div>
        </Section>
      );
    default:
      return null;
  }
}

/** Extra text fields of the scenes that write their own words. */
export function SceneTextFields({ style, onStyle, slides }: { style: Style; onStyle: (p: Partial<Style>) => void; slides: number }) {
  if (style.layout === 'series') {
    // one title per image after the icon (one image: a single title)
    const n = Math.max(1, slides > 1 ? slides - 1 : 1);
    const titles = Array.from({ length: n }, (_, i) => style.slideTitles[i] ?? SERIES_TITLES[i] ?? '');
    return (
      <div className="fields fields-loose">
        {titles.map((t, i) => (
          <TextRow
            key={i}
            label={slides > 1 ? `Titre image ${i + 2}` : 'Titre'}
            value={t}
            maxLength={90}
            placeholder="Ton titre"
            onChange={(v) => {
              const next = Array.from({ length: Math.max(n, style.slideTitles.length) }, (_, j) => style.slideTitles[j] ?? SERIES_TITLES[j] ?? '');
              next[i] = v;
              onStyle({ slideTitles: next });
            }}
          />
        ))}
      </div>
    );
  }
  if (style.layout === 'poster') {
    return (
      <div className="fields fields-loose">
        <TextRow label="Nom de l’app" value={style.headline} maxLength={120} placeholder="Ton app" onChange={(v) => onStyle({ headline: v })} />
        <TextRow label="Accroche" value={style.subline} maxLength={200} placeholder="Ce qu’elle fait" onChange={(v) => onStyle({ subline: v })} />
        <TextRow label="Bouton" value={style.badge} maxLength={60} placeholder="Disponible maintenant" onChange={(v) => onStyle({ badge: v })} />
      </div>
    );
  }
  return null;
}
