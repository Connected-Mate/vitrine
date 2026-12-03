import { FORMAT_BY_ID } from './formats';
import type { SceneId } from '../scenes/types';

export type FrameKind = 'none' | 'macos' | 'browser' | 'iphone';
export type BgKind = SceneId;
export const BG_IDS: readonly BgKind[] = ['tilted-dots', 'floating-mesh', 'banner-ascii', 'layered-bars', 'light-arc', 'dither-pixels', 'auto-tint', 'wallpaper', 'plain', 'picture', 'poster', 'dot-paper', 'halftone'];
export type TextPos = 'auto' | 'left' | 'top' | 'bottom';
/**
 * How the capture is arranged: one card, card + loupe, before/after, a pile, a bento grid, a card with a pointer,
 * a big straight window (hero, may bleed off an edge), a poster (icon, name, phones), a carousel series,
 * a dramatic 3D shot, or one zoomed detail.
 */
export type LayoutKind = 'single' | 'zoom' | 'compare' | 'stack' | 'bento' | 'cursor' | 'hero' | 'poster' | 'series' | 'dramatic' | 'detail';
export const LAYOUT_IDS: readonly LayoutKind[] = ['single', 'zoom', 'compare', 'stack', 'bento', 'cursor', 'hero', 'poster', 'series', 'dramatic', 'detail'];
export type Bleed = 'none' | 'bottom' | 'right';
export type LabelFont = 'serif' | 'bold';
export type DetailFrame = 'card' | 'vivid';
/** Default titles of the "Série" slides (one per image after the icon). */
export const SERIES_TITLES = ['Tout ton travail au même endroit', 'Retrouve chaque détail en un clic', 'Partage en une seconde', 'Pensé pour aller vite', 'Simple dès le premier jour', 'Toujours à jour', 'Fait pour ton équipe'];

export interface Style {
  scene: string;
  rotX: number;
  rotY: number;
  rotZ: number;
  zoom: number;
  posX: number;
  posY: number;
  fit: 'fit' | 'fill';
  shadow: number;
  radius: number;
  frame: FrameKind;
  bg: BgKind;
  /** Name of one of the background's palettes; '' = its default palette. */
  palette: string;
  /** Strength of the background effect, 0..100. */
  intensity: number;
  grain: number;
  textOn: boolean;
  headline: string;
  subline: string;
  badge: string;
  textPos: TextPos;
  layout: LayoutKind;
  /** Detail shown in the loupe ("Gros plan"), 0..1 of the screenshot. */
  focusX: number;
  focusY: number;
  /** Where the pointer clicks ("Curseur"), 0..1 of the screenshot. */
  cursorX: number;
  cursorY: number;
  /** No background and no grain: the exported PNG keeps its transparency. */
  transparent: boolean;
  /** Split formats, single card: one card per image (each with its own capture) instead of one panorama. */
  perSlide: boolean;
  /** Hero window ("Fond d'écran", "Paysage"): cut by the bottom or the right edge. */
  bleed: Bleed;
  /** "Affiche": diagonal ribbon in the top-left corner, and its words. */
  ribbonOn: boolean;
  ribbon: string;
  /** "Série": the title of each slide after the icon. */
  slideTitles: string[];
  /** "Avant / Après": the two labels, their typeface, the hand-drawn arrow. */
  labelBefore: string;
  labelAfter: string;
  labelFont: LabelFont;
  arrow: boolean;
  /** "Détail": a thin card on off-white, or the detail in a thick vivid frame. */
  detailFrame: DetailFrame;
  /**
   * The user picked the background himself: changing scene then keeps it. Otherwise each
   * scene brings its recommended background. Any background works with any scene.
   */
  bgChosen: boolean;
}

export interface Scene {
  id: string;
  name: string;
  title: string;
  preset: Partial<Style>;
}

const FLAT = { layout: 'single' as const, rotX: 0, rotY: 0, rotZ: 0, posX: 0, posY: 0, fit: 'fit' as const, textOn: false };

export const SCENES: Scene[] = [
  {
    id: 'fond-ecran',
    name: 'Fond d’écran',
    title: 'Fond d’écran : la fenêtre droite et centrée sur un fond d’écran façon ordinateur, ombre douce, sans texte',
    preset: { ...FLAT, layout: 'hero', zoom: 100, shadow: 42, radius: 18, frame: 'macos', bg: 'wallpaper', palette: '', intensity: 70, grain: 0, bleed: 'none' },
  },
  {
    id: 'epure',
    name: 'Épuré',
    title: 'Épuré : la fenêtre seule sur fond clair, cadrage serré, presque sans ombre',
    preset: { ...FLAT, zoom: 122, shadow: 6, radius: 11, frame: 'macos', bg: 'plain', palette: 'Gris clair', intensity: 50, grain: 0 },
  },
  {
    id: 'paysage',
    name: 'Paysage',
    title: 'Paysage : une grande image en fond (ou la tienne, glissée sur le fond), la fenêtre très large qui sort par le bas',
    preset: { ...FLAT, layout: 'hero', zoom: 108, shadow: 38, radius: 16, frame: 'browser', bg: 'picture', palette: '', intensity: 50, grain: 0, bleed: 'bottom' },
  },
  {
    id: 'serie',
    name: 'Série',
    title: 'Série (pour les carrousels) : l’icône sur la 1re image, puis un titre en capitales et la fenêtre qui sort à droite sur chaque image',
    preset: { ...FLAT, layout: 'series', zoom: 100, shadow: 40, radius: 14, frame: 'macos', bg: 'dot-paper', palette: '', intensity: 60, grain: 0, textOn: true },
  },
  {
    id: 'affiche',
    name: 'Affiche',
    title: 'Affiche : couleur vive, icône, nom de l’app et accroche à gauche, trois téléphones en éventail à droite',
    preset: { ...FLAT, layout: 'poster', zoom: 100, shadow: 45, radius: 16, frame: 'iphone', bg: 'poster', palette: '', intensity: 70, grain: 0, textOn: true },
  },
  {
    id: 'detail',
    name: 'Détail',
    title: 'Détail : une zone de la capture agrandie dans une carte nette (déplace le point sur l’aperçu)',
    preset: { ...FLAT, layout: 'detail', zoom: 100, shadow: 0, radius: 12, frame: 'none', bg: 'plain', palette: 'Craie', intensity: 50, grain: 0, detailFrame: 'card' },
  },
  {
    id: 'avant-apres',
    name: 'Avant / Après',
    title: 'Avant / Après : deux écrans côte à côte sur gris, grands titres « Avant » et « Après », flèche dessinée (la 2e image, sinon la même capture en gris)',
    preset: { ...FLAT, layout: 'compare', zoom: 100, shadow: 0, radius: 28, frame: 'none', bg: 'plain', palette: 'Gris', intensity: 50, grain: 0 },
  },
  {
    id: 'spectaculaire',
    name: 'Spectaculaire',
    title: 'Spectaculaire : forte perspective 3D, l’écran coupé, flou de profondeur et liseré de lumière',
    preset: { ...FLAT, layout: 'dramatic', rotX: 48, rotY: -32, rotZ: 0, zoom: 150, posX: 4, posY: 14, shadow: 70, radius: 22, frame: 'macos', bg: 'poster', palette: 'Magenta', intensity: 60, grain: 6 },
  },
  {
    id: 'trame',
    name: 'Trame',
    title: 'Trame : fenêtre centrée sur une trame de points qui s’épaissit vers les bords, coins arrondis',
    preset: { ...FLAT, zoom: 98, shadow: 30, radius: 14, frame: 'macos', bg: 'halftone', palette: '', intensity: 60, grain: 0 },
  },
  {
    id: 'inclinee',
    name: 'Inclinée',
    title: 'Inclinée : capture penchée en 3D, coin recadré, grande ombre douce, grille de points',
    preset: { ...FLAT, rotX: 16, rotY: 20, rotZ: -16, zoom: 150, posX: -16, posY: -14, shadow: 85, radius: 30, frame: 'none', bg: 'tilted-dots', palette: '', intensity: 60, grain: 6 },
  },
  {
    id: 'flottante',
    name: 'Flottante',
    title: 'Flottante : fenêtre centrée sur un dégradé vif',
    preset: { ...FLAT, zoom: 100, shadow: 60, radius: 16, frame: 'macos', bg: 'floating-mesh', palette: '', intensity: 75, grain: 18 },
  },
  {
    id: 'banniere',
    name: 'Bannière',
    title: 'Bannière : titre à gauche, capture à droite, fond en caractères ASCII',
    preset: { ...FLAT, zoom: 118, posX: 6, posY: 12, shadow: 45, radius: 18, frame: 'macos', bg: 'banner-ascii', palette: '', intensity: 60, grain: 4, textOn: true, textPos: 'auto' },
  },
  {
    id: 'couches',
    name: 'Dégradé en couches',
    title: 'Dégradé en couches : colonnes de couleur fondues, capture posée dessus',
    preset: { ...FLAT, zoom: 92, posY: -5, shadow: 55, radius: 16, frame: 'macos', bg: 'layered-bars', palette: '', intensity: 70, grain: 10 },
  },
  {
    id: 'arc',
    name: 'Arc lumineux',
    title: 'Arc lumineux : fond sombre traversé par un arc de lumière, capture inclinée',
    preset: { ...FLAT, rotX: 22, rotY: 16, rotZ: -9, zoom: 96, posX: 14, posY: 22, shadow: 70, radius: 22, frame: 'none', bg: 'light-arc', palette: '', intensity: 75, grain: 14 },
  },
  {
    id: 'pixels',
    name: 'Pixels tramés',
    title: 'Pixels / tramé : fond en trame de pixels',
    preset: { ...FLAT, rotZ: -2, zoom: 96, shadow: 40, radius: 14, frame: 'browser', bg: 'dither-pixels', palette: '', intensity: 60, grain: 0 },
  },
  {
    id: 'gros-plan',
    name: 'Gros plan',
    title: 'Gros plan : capture réduite et une loupe qui agrandit un détail (déplace le point sur l’aperçu)',
    preset: { ...FLAT, layout: 'zoom', zoom: 76, posX: -15, shadow: 55, radius: 16, frame: 'macos', bg: 'auto-tint', palette: '', intensity: 55, grain: 8 },
  },
  {
    id: 'pile',
    name: 'Pile',
    title: 'Pile : trois cartes empilées et un peu tournées, celle de devant bien nette',
    preset: { ...FLAT, layout: 'stack', rotX: 10, rotY: -14, rotZ: -3, zoom: 86, posY: 4, shadow: 70, radius: 18, frame: 'none', bg: 'floating-mesh', palette: 'Pêche', intensity: 55, grain: 12 },
  },
  {
    id: 'bento',
    name: 'Bento',
    title: 'Bento : la capture et deux ou trois détails en cases arrondies, sur un fond calme',
    preset: { ...FLAT, layout: 'bento', zoom: 100, shadow: 35, radius: 16, frame: 'none', bg: 'tilted-dots', palette: 'Craie', intensity: 40, grain: 4 },
  },
  {
    id: 'curseur',
    name: 'Curseur',
    title: 'Curseur : une flèche de souris clique sur un point de la capture (déplace-le sur l’aperçu)',
    preset: { ...FLAT, layout: 'cursor', rotX: 12, rotY: -16, rotZ: 4, zoom: 98, posX: -3, shadow: 65, radius: 18, frame: 'macos', bg: 'floating-mesh', palette: 'Lagune', intensity: 65, grain: 12 },
  },
  {
    id: 'rognage',
    name: 'Rognage incliné',
    title: 'Rognage incliné : capture agrandie et penchée qui sort par le coin, fond sombre granuleux',
    preset: { ...FLAT, rotX: 20, rotY: -15, rotZ: 0, zoom: 140, posX: 20, posY: 24, shadow: 90, radius: 22, frame: 'none', bg: 'tilted-dots', palette: 'Graphite', intensity: 70, grain: 22 },
  },
  {
    id: 'couleur-auto',
    name: 'Couleur auto',
    title: 'Couleur auto : fond doux pris dans les couleurs de ta capture',
    preset: { ...FLAT, zoom: 96, shadow: 55, radius: 16, frame: 'macos', bg: 'auto-tint', palette: 'Auto', intensity: 60, grain: 8 },
  },

];

export const SCENE_BY_ID: Record<string, Scene> = Object.fromEntries(SCENES.map((s) => [s.id, s]));

export const DEFAULT_STYLE: Style = {
  scene: 'fond-ecran',
  rotX: 0,
  rotY: 0,
  rotZ: 0,
  zoom: 100,
  posX: 0,
  posY: 0,
  fit: 'fit',
  shadow: 60,
  radius: 16,
  frame: 'none',
  bg: 'tilted-dots',
  palette: '',
  intensity: 60,
  grain: 10,
  textOn: false,
  headline: 'Votre produit, en une image',
  subline: 'Une phrase qui dit à quoi il sert.',
  badge: '',
  textPos: 'auto',
  layout: 'single',
  focusX: 0.3,
  focusY: 0.3,
  cursorX: 0.62,
  cursorY: 0.42,
  transparent: false,
  perSlide: false,
  bleed: 'none',
  ribbonOn: false,
  ribbon: 'Nouveau',
  slideTitles: SERIES_TITLES.slice(0, 3),
  labelBefore: 'Avant',
  labelAfter: 'Après',
  labelFont: 'serif',
  arrow: true,
  detailFrame: 'card',
  bgChosen: false,
  ...SCENES[0].preset,
};

/** What makes the background (kept across scene changes once the user picked it). */
export const BG_KEYS = ['bg', 'palette', 'intensity', 'grain', 'transparent'] as const;

/** Apply a scene, keeping the user's words. A tall capture keeps a phone frame. */
export function applyScene(style: Style, sceneId: string, tallImage: boolean): Style {
  const scene = SCENE_BY_ID[sceneId];
  if (!scene) return style;
  const next: Style = { ...style, ...scene.preset, scene: sceneId };
  // a background the user chose stays: scenes only recommend one
  if (style.bgChosen) for (const k of BG_KEYS) (next as unknown as Record<string, unknown>)[k] = style[k];
  if (tallImage && next.frame !== 'none') next.frame = 'iphone';
  return next;
}

export type ViewMode = 'visual' | 'feed';
export type FeedTheme = 'dark' | 'light';
export type ExportType = 'png' | 'jpg';

export interface Persisted {
  style: Style;
  caption: string;
  selected: string[];
  active: string;
  view: ViewMode;
  feedTheme: FeedTheme;
  exportType: ExportType;
  compensate: boolean;
  animate: boolean;
  /** One style for every format (true), or one style per format (false). */
  linked: boolean;
  /** Per-format styles, used only when `linked` is false. */
  perFormat: Record<string, Style>;
  /** Background animation speed, in % of normal. */
  speed: number;
  /** Export at the network's size (1) or twice as many pixels (2). */
  exportScale: 1 | 2;
  /**
   * Image put by hand in each slot of the visual (Avant / Après, Pile, one capture per slide…),
   * by key of the Images list; '' = automatic. Slot 1 is always the selected image.
   */
  slots: string[];
}

export const DEFAULT_PERSISTED: Persisted = {
  style: DEFAULT_STYLE,
  caption: '',
  selected: ['x-single'],
  active: 'x-single',
  view: 'visual',
  feedTheme: 'dark',
  exportType: 'png',
  compensate: false,
  animate: true,
  linked: true,
  perFormat: {},
  speed: 100,
  exportScale: 1,
  slots: [],
};

const KEY = 'vitrine:v2';

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

function sanitizeStyle(raw: unknown): Style {
  const str = (v: unknown, fb: string, max: number) => (typeof v === 'string' ? v.slice(0, max) : fb);
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ds = DEFAULT_STYLE;
  return {
    scene: typeof s.scene === 'string' && SCENE_BY_ID[s.scene] ? s.scene : ds.scene,
    rotX: clampNum(s.rotX, -60, 60, ds.rotX),
    rotY: clampNum(s.rotY, -60, 60, ds.rotY),
    rotZ: clampNum(s.rotZ, -45, 45, ds.rotZ),
    zoom: clampNum(s.zoom, 30, 400, ds.zoom),
    posX: clampNum(s.posX, -100, 100, ds.posX),
    posY: clampNum(s.posY, -100, 100, ds.posY),
    fit: oneOf(s.fit, ['fit', 'fill'] as const, ds.fit),
    shadow: clampNum(s.shadow, 0, 100, ds.shadow),
    radius: clampNum(s.radius, 0, 80, ds.radius),
    frame: oneOf(s.frame, ['none', 'macos', 'browser', 'iphone'] as const, ds.frame),
    bg: oneOf(s.bg, BG_IDS, ds.bg),
    palette: str(s.palette, ds.palette, 60),
    intensity: clampNum(s.intensity, 0, 100, ds.intensity),
    grain: clampNum(s.grain, 0, 100, ds.grain),
    textOn: typeof s.textOn === 'boolean' ? s.textOn : ds.textOn,
    headline: str(s.headline, ds.headline, 120),
    subline: str(s.subline, ds.subline, 200),
    badge: str(s.badge, ds.badge, 60),
    textPos: oneOf(s.textPos, ['auto', 'left', 'top', 'bottom'] as const, ds.textPos),
    // unknown or missing layout: the one of the saved scene (old sessions), else a single card
    layout: oneOf(s.layout, LAYOUT_IDS, (typeof s.scene === 'string' && SCENE_BY_ID[s.scene]?.preset.layout) || 'single'),
    focusX: clampNum(s.focusX, 0, 1, ds.focusX),
    focusY: clampNum(s.focusY, 0, 1, ds.focusY),
    cursorX: clampNum(s.cursorX, 0, 1, ds.cursorX),
    cursorY: clampNum(s.cursorY, 0, 1, ds.cursorY),
    transparent: typeof s.transparent === 'boolean' ? s.transparent : ds.transparent,
    perSlide: typeof s.perSlide === 'boolean' ? s.perSlide : ds.perSlide,
    bleed: oneOf(s.bleed, ['none', 'bottom', 'right'] as const, ds.bleed),
    ribbonOn: typeof s.ribbonOn === 'boolean' ? s.ribbonOn : ds.ribbonOn,
    ribbon: str(s.ribbon, ds.ribbon, 40),
    slideTitles: Array.isArray(s.slideTitles) ? s.slideTitles.slice(0, 8).map((t) => (typeof t === 'string' ? t.slice(0, 90) : '')) : ds.slideTitles,
    labelBefore: str(s.labelBefore, ds.labelBefore, 40),
    labelAfter: str(s.labelAfter, ds.labelAfter, 40),
    labelFont: oneOf(s.labelFont, ['serif', 'bold'] as const, ds.labelFont),
    arrow: typeof s.arrow === 'boolean' ? s.arrow : ds.arrow,
    detailFrame: oneOf(s.detailFrame, ['card', 'vivid'] as const, ds.detailFrame),
    bgChosen: typeof s.bgChosen === 'boolean' ? s.bgChosen : ds.bgChosen,
  };
}

/** Rebuild a safe state from whatever was stored: unknown or broken values fall back to defaults. */
export function sanitize(raw: unknown): Persisted {
  const d = DEFAULT_PERSISTED;
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, fb: string, max: number) => (typeof v === 'string' ? v.slice(0, max) : fb);
  const style = sanitizeStyle(r.style);
  const selected = Array.isArray(r.selected) ? r.selected.filter((id): id is string => typeof id === 'string' && !!FORMAT_BY_ID[id]) : [];
  const active = typeof r.active === 'string' && FORMAT_BY_ID[r.active] ? r.active : d.active;
  const perFormat: Record<string, Style> = {};
  if (r.perFormat && typeof r.perFormat === 'object') {
    for (const [id, st] of Object.entries(r.perFormat as Record<string, unknown>)) if (FORMAT_BY_ID[id]) perFormat[id] = sanitizeStyle(st);
  }
  return {
    style,
    caption: str(r.caption, '', 20000),
    selected: selected.length ? Array.from(new Set(selected)) : [active],
    active,
    view: oneOf(r.view, ['visual', 'feed'] as const, d.view),
    feedTheme: oneOf(r.feedTheme, ['dark', 'light'] as const, d.feedTheme),
    exportType: oneOf(r.exportType, ['png', 'jpg'] as const, d.exportType),
    // the gap-compensation switch left the interface: always off, whatever was stored
    compensate: d.compensate,
    animate: typeof r.animate === 'boolean' ? r.animate : d.animate,
    linked: typeof r.linked === 'boolean' ? r.linked : d.linked,
    perFormat,
    speed: clampNum(r.speed, 25, 300, d.speed),
    exportScale: r.exportScale === 2 ? 2 : 1,
    slots: Array.isArray(r.slots) ? r.slots.slice(0, 8).map((k) => (typeof k === 'string' ? k.slice(0, 80) : '')) : [],
  };
}

/** The style used for one format: the shared one, or that format's own when styles are not linked. */
export function styleFor(p: Persisted, formatId: string): Style {
  return p.linked ? p.style : (p.perFormat[formatId] ?? p.style);
}

/** Change the style of the active format (or of every format when linked). */
export function patchStyle(p: Persisted, patch: Partial<Style> | ((s: Style) => Style)): Persisted {
  const cur = styleFor(p, p.active);
  const next = typeof patch === 'function' ? patch(cur) : { ...cur, ...patch };
  if (p.linked) return { ...p, style: next };
  return { ...p, perFormat: { ...p.perFormat, [p.active]: next } };
}

/**
 * Link or unlink styles. Unlinking gives every format a copy of the shared style;
 * linking again makes the active format's style the shared one.
 */
export function setLinked(p: Persisted, linked: boolean): Persisted {
  if (linked === p.linked) return p;
  if (linked) return { ...p, linked: true, style: styleFor(p, p.active), perFormat: {} };
  return { ...p, linked: false, perFormat: {} };
}

export function loadPersisted(): { state: Persisted; firstUse: boolean } {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { state: DEFAULT_PERSISTED, firstUse: true };
    return { state: sanitize(JSON.parse(raw)), firstUse: false };
  } catch {
    return { state: DEFAULT_PERSISTED, firstUse: true };
  }
}

export function savePersisted(p: Persisted): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked: settings simply are not remembered */
  }
}
