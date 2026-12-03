import { styleFor, type Persisted, type Style } from './state';

/**
 * What the undo history keeps: the output-changing settings, the Images list and
 * the selected image. Preview-only settings (fil / visuel, thème du fil, animation,
 * vitesse) are not undone.
 */
export interface Snapshot<I extends { key: string } = { key: string }> {
  p: Persisted;
  images: I[];
  selectedKey: string;
}

const UNTRACKED = ['view', 'feedTheme', 'animate', 'speed'] as const;

/** The snapshot's settings, with the preview-only ones taken from `current`. */
export function restoreInto(current: Persisted, snap: Persisted): Persisted {
  const out = { ...snap } as Persisted;
  for (const k of UNTRACKED) (out as unknown as Record<string, unknown>)[k] = current[k];
  return out;
}

const FIELD: Record<keyof Style, string> = {
  scene: 'scène',
  rotX: 'axe X',
  rotY: 'axe Y',
  rotZ: 'axe Z',
  zoom: 'zoom',
  posX: 'position horizontale',
  posY: 'position verticale',
  fit: 'cadrage',
  shadow: 'ombre',
  radius: 'arrondi',
  frame: 'cadre',
  bg: 'fond',
  palette: 'palette du fond',
  intensity: 'intensité du fond',
  grain: 'grain',
  textOn: 'texte sur l’image',
  headline: 'titre',
  subline: 'sous-titre',
  badge: 'badge',
  textPos: 'place du texte',
  layout: 'mise en page',
  focusX: 'point de la loupe',
  focusY: 'point de la loupe',
  cursorX: 'point du curseur',
  cursorY: 'point du curseur',
  transparent: 'fond transparent',
  perSlide: 'une capture par image',
  bleed: 'débord',
  ribbonOn: 'ruban',
  ribbon: 'texte du ruban',
  slideTitles: 'titres des images',
  labelBefore: 'titre « avant »',
  labelAfter: 'titre « après »',
  labelFont: 'police des titres',
  arrow: 'flèche',
  detailFrame: 'cadre du détail',
  bgChosen: 'fond',
};

const TEXT_FIELDS = new Set<keyof Style>(['headline', 'subline', 'badge', 'ribbon', 'labelBefore', 'labelAfter', 'slideTitles']);
const POS = new Set(['posX', 'posY']);
const TILT = new Set(['rotX', 'rotY']);
const GEOMETRY = new Set(['posX', 'posY', 'rotX', 'rotY', 'rotZ', 'zoom']);

export interface Change {
  label: string;
  group: string;
  /** Text: merge typing for a longer pause than sliders. */
  text?: boolean;
  /** Text: a word was just finished, the next keystroke starts a new step. */
  close?: boolean;
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const subset = (keys: string[], set: Set<string>) => keys.every((k) => set.has(k));

function styleKeys(a: Style, b: Style): (keyof Style)[] {
  return (Object.keys(FIELD) as (keyof Style)[]).filter((k) => a[k] !== b[k]);
}

const endsWord = (s: string) => /\s$/.test(s);

/** Name and kind of the change between two snapshots, or null when nothing that the history tracks changed. */
export function describeChange(before: Snapshot, after: Snapshot): Change | null {
  const ka = before.images.map((i) => i.key);
  const kb = after.images.map((i) => i.key);
  if (!sameList(ka, kb)) {
    if (kb.length > ka.length) return { label: kb.length - ka.length > 1 ? 'images ajoutées' : 'image ajoutée', group: 'images' };
    if (kb.length < ka.length) return { label: 'image retirée', group: 'images' };
    return { label: 'image remplacée', group: 'images' };
  }
  if (before.selectedKey !== after.selectedKey) return { label: 'image choisie', group: 'selected-image' };
  const a = before.p;
  const b = after.p;
  if (a.active !== b.active) return { label: 'format', group: 'active' };
  if (!sameList(a.slots, b.slots)) return { label: 'image d’un emplacement', group: 'slots' };
  if (!sameList(a.selected, b.selected)) return { label: 'formats exportés', group: 'selected' };
  if (a.linked !== b.linked) return { label: b.linked ? 'lier les formats' : 'délier les formats', group: 'linked' };
  if (a.caption !== b.caption) return { label: 'légende', group: 'text:caption', text: true, close: endsWord(b.caption) };
  if (a.compensate !== b.compensate) return { label: 'compenser l’écart de X', group: 'compensate' };
  if (a.exportType !== b.exportType) return { label: 'type de fichier', group: 'exportType' };
  if (a.exportScale !== b.exportScale) return { label: 'taille d’export', group: 'exportScale' };

  const sa = styleFor(a, b.active);
  const sb = styleFor(b, b.active);
  const keys = styleKeys(sa, sb);
  if (keys.length) {
    const group = 'style:' + [...keys].sort().join(',');
    if (keys.includes('scene')) return { label: 'scène', group: 'style:scene' };
    if (keys.length === 1 && TEXT_FIELDS.has(keys[0])) {
      const k = keys[0];
      return { label: FIELD[k], group: `text:${k}`, text: true, close: endsWord(String(sb[k])) };
    }
    if (subset(keys, POS)) return { label: 'position de la capture', group: 'style:pos' };
    if (subset(keys, TILT)) return { label: 'inclinaison', group: 'style:tilt' };
    if (keys.length === 1 || new Set(keys.map((k) => FIELD[k])).size === 1) return { label: FIELD[keys[0]], group };
    if (subset(keys, GEOMETRY)) return { label: 'placement de la capture', group };
    return { label: 'style', group };
  }
  // another format's own style (formats not linked), or anything else stored
  if (JSON.stringify(restoreInto(b, a)) !== JSON.stringify(b)) return { label: 'style', group: 'other' };
  return null;
}
