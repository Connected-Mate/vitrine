import { FORMAT_BY_ID } from './formats';

export type FrameKind = 'none' | 'macos' | 'browser' | 'iphone';
export type BgKind = 'dots' | 'mesh' | 'ascii' | 'bars' | 'arc' | 'pixels' | 'solid';
export type TextPos = 'auto' | 'left' | 'top' | 'bottom';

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
  palette: string;
  dark: boolean;
  bars: number;
  bgA: number;
  bgB: number;
  grain: number;
  textOn: boolean;
  headline: string;
  subline: string;
  badge: string;
  textPos: TextPos;
}

export interface Palette {
  id: string;
  name: string;
  colors: string[];
  paper: string;
  night: string;
}

export const PALETTES: Palette[] = [
  { id: 'aurore', name: 'Aurore', colors: ['#2b5bff', '#3fc1ff', '#ffd84a', '#ff9e2c', '#ff5a3c', '#ff4fb8'], paper: '#f4f2ee', night: '#0b0c12' },
  { id: 'ocean', name: 'Océan', colors: ['#06245c', '#0a4bd6', '#19a7ff', '#7fe3ff', '#d9f8ff'], paper: '#eef3f6', night: '#04101f' },
  { id: 'braise', name: 'Braise', colors: ['#3a0a08', '#a3160c', '#ff4a1c', '#ff9a2e', '#ffe08a'], paper: '#f6f0e8', night: '#120605' },
  { id: 'bonbon', name: 'Bonbon', colors: ['#6a2cff', '#c13bff', '#ff5fc4', '#ff9fb0', '#ffe3ec'], paper: '#f6f0f4', night: '#100818' },
  { id: 'menthe', name: 'Menthe', colors: ['#06433a', '#0f8f6f', '#38d39f', '#b4f06a', '#f4ffd0'], paper: '#eff4ee', night: '#04120f' },
  { id: 'mono', name: 'Mono', colors: ['#18181a', '#4a4a4f', '#8b8b92', '#c4c4ca', '#ececef'], paper: '#efefef', night: '#0c0c0d' },
];

export const PALETTE_BY_ID: Record<string, Palette> = Object.fromEntries(PALETTES.map((p) => [p.id, p]));

export const BG_LABEL: Record<BgKind, string> = {
  dots: 'Points',
  mesh: 'Maillage',
  ascii: 'ASCII',
  bars: 'Couches',
  arc: 'Arc',
  pixels: 'Tramé',
  solid: 'Uni',
};

/** Which sliders each background type exposes, and how they are named. */
export const BG_PARAMS: Record<BgKind, { bars?: boolean; a?: string; b?: string; dark: boolean }> = {
  dots: { a: 'Densité', b: 'Vague', dark: true },
  mesh: { a: 'Flou', b: 'Vivacité', dark: false },
  ascii: { a: 'Finesse', b: 'Contraste', dark: true },
  bars: { bars: true, a: 'Flou', b: 'Hauteur', dark: true },
  arc: { a: 'Épaisseur', b: 'Éclat', dark: false },
  pixels: { a: 'Finesse', b: 'Contraste', dark: true },
  solid: { b: 'Halo', dark: true },
};

export interface Scene {
  id: string;
  name: string;
  title: string;
  preset: Partial<Style>;
}

const FLAT = { rotX: 0, rotY: 0, rotZ: 0, posX: 0, posY: 0, fit: 'fit' as const, textOn: false };

export const SCENES: Scene[] = [
  {
    id: 'inclinee',
    name: 'Inclinée',
    title: 'Inclinée : capture penchée en 3D, coin recadré, fond à points',
    preset: { ...FLAT, rotX: 16, rotY: 20, rotZ: -16, zoom: 150, posX: -16, posY: -14, shadow: 85, radius: 30, frame: 'none', bg: 'dots', palette: 'mono', dark: false, bgA: 50, bgB: 55, grain: 12 },
  },
  {
    id: 'flottante',
    name: 'Flottante',
    title: 'Flottante : fenêtre centrée sur un dégradé vif et flou',
    preset: { ...FLAT, zoom: 100, shadow: 60, radius: 16, frame: 'macos', bg: 'mesh', palette: 'aurore', dark: false, bgA: 60, bgB: 80, grain: 26 },
  },
  {
    id: 'banniere',
    name: 'Bannière',
    title: 'Bannière : titre à gauche, capture à droite, fond en caractères ASCII',
    preset: { ...FLAT, zoom: 128, posX: 9, posY: 15, shadow: 45, radius: 18, frame: 'macos', bg: 'ascii', palette: 'braise', dark: false, bgA: 55, bgB: 55, grain: 8, textOn: true, textPos: 'auto' },
  },
  {
    id: 'couches',
    name: 'Couches',
    title: 'Dégradé en couches : barres de couleur floues, capture posée dessus',
    preset: { ...FLAT, zoom: 92, posY: -5, shadow: 55, radius: 16, frame: 'macos', bg: 'bars', palette: 'aurore', dark: false, bars: 9, bgA: 55, bgB: 62, grain: 14 },
  },
  {
    id: 'arc',
    name: 'Arc lumineux',
    title: 'Arc lumineux : fond sombre traversé par un arc-en-ciel de lumière',
    preset: { ...FLAT, rotX: 20, rotY: 18, rotZ: -7, zoom: 112, posX: 4, posY: 6, shadow: 70, radius: 22, frame: 'none', bg: 'arc', palette: 'braise', dark: true, bgA: 45, bgB: 70, grain: 18 },
  },
  {
    id: 'pixels',
    name: 'Tramé',
    title: 'Pixels / tramé : fond en trame de pixels',
    preset: { ...FLAT, rotZ: -2, zoom: 96, shadow: 40, radius: 14, frame: 'browser', bg: 'pixels', palette: 'ocean', dark: false, bgA: 50, bgB: 60, grain: 0 },
  },
  {
    id: 'sobre',
    name: 'Sobre',
    title: 'Sobre : fond uni avec un halo discret',
    preset: { ...FLAT, zoom: 96, shadow: 50, radius: 16, frame: 'macos', bg: 'solid', palette: 'menthe', dark: false, bgA: 50, bgB: 45, grain: 10 },
  },
];

export const SCENE_BY_ID: Record<string, Scene> = Object.fromEntries(SCENES.map((s) => [s.id, s]));

export const DEFAULT_STYLE: Style = {
  scene: 'inclinee',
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
  bg: 'dots',
  palette: 'mono',
  dark: false,
  bars: 9,
  bgA: 50,
  bgB: 50,
  grain: 10,
  textOn: false,
  headline: 'Votre produit, en une image',
  subline: 'Une phrase qui dit à quoi il sert.',
  badge: '',
  textPos: 'auto',
  ...SCENES[0].preset,
};

/** Apply a scene, keeping the user's words. A tall capture keeps a phone frame. */
export function applyScene(style: Style, sceneId: string, tallImage: boolean): Style {
  const scene = SCENE_BY_ID[sceneId];
  if (!scene) return style;
  const next: Style = { ...style, ...scene.preset, scene: sceneId };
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
}

export const DEFAULT_PERSISTED: Persisted = {
  style: DEFAULT_STYLE,
  caption: '',
  selected: ['x-single'],
  active: 'x-single',
  view: 'visual',
  feedTheme: 'dark',
  exportType: 'png',
  compensate: true,
  animate: true,
};

const KEY = 'vitrine:v1';

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

/** Rebuild a safe state from whatever was stored: unknown or broken values fall back to defaults. */
export function sanitize(raw: unknown): Persisted {
  const d = DEFAULT_PERSISTED;
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  const s = (r.style && typeof r.style === 'object' ? r.style : {}) as Record<string, unknown>;
  const ds = DEFAULT_STYLE;
  const str = (v: unknown, fb: string, max: number) => (typeof v === 'string' ? v.slice(0, max) : fb);
  const style: Style = {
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
    bg: oneOf(s.bg, ['dots', 'mesh', 'ascii', 'bars', 'arc', 'pixels', 'solid'] as const, ds.bg),
    palette: typeof s.palette === 'string' && PALETTE_BY_ID[s.palette] ? s.palette : ds.palette,
    dark: typeof s.dark === 'boolean' ? s.dark : ds.dark,
    bars: Math.round(clampNum(s.bars, 3, 24, ds.bars)),
    bgA: clampNum(s.bgA, 0, 100, ds.bgA),
    bgB: clampNum(s.bgB, 0, 100, ds.bgB),
    grain: clampNum(s.grain, 0, 100, ds.grain),
    textOn: typeof s.textOn === 'boolean' ? s.textOn : ds.textOn,
    headline: str(s.headline, ds.headline, 120),
    subline: str(s.subline, ds.subline, 200),
    badge: str(s.badge, ds.badge, 60),
    textPos: oneOf(s.textPos, ['auto', 'left', 'top', 'bottom'] as const, ds.textPos),
  };
  const selected = Array.isArray(r.selected) ? r.selected.filter((id): id is string => typeof id === 'string' && !!FORMAT_BY_ID[id]) : [];
  const active = typeof r.active === 'string' && FORMAT_BY_ID[r.active] ? r.active : d.active;
  return {
    style,
    caption: str(r.caption, '', 20000),
    selected: selected.length ? Array.from(new Set(selected)) : [active],
    active,
    view: oneOf(r.view, ['visual', 'feed'] as const, d.view),
    feedTheme: oneOf(r.feedTheme, ['dark', 'light'] as const, d.feedTheme),
    exportType: oneOf(r.exportType, ['png', 'jpg'] as const, d.exportType),
    compensate: typeof r.compensate === 'boolean' ? r.compensate : d.compensate,
    animate: typeof r.animate === 'boolean' ? r.animate : d.animate,
  };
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
