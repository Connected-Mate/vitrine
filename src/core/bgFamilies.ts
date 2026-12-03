/**
 * Background families: any background works with any scene. A family groups backgrounds
 * of one kind (Unis, Dégradés, Fonds d'écran…); its variants are every palette ("product")
 * of those backgrounds. Pure data: used by the "Fond" panel and the agent tools.
 */
import { getBackground } from '../scenes';
import type { BgKind, Style } from './state';

export interface BgVariant {
  /** Stable id: "<bg>:<palette>", "own" (the user's picture) or "transparent". */
  id: string;
  name: string;
  bg: BgKind;
  palette: string;
  /** No background at all (PNG keeps its transparency). */
  transparent?: boolean;
  /** The user's own picture, put in the "Fond" slot. */
  own?: boolean;
}

export interface BgFamily {
  id: string;
  name: string;
  /** One line for the tooltip. */
  hint: string;
  variants: BgVariant[];
}

const of = (bg: BgKind, prefix = ''): BgVariant[] =>
  getBackground(bg).palettes.map((p) => ({ id: `${bg}:${p.name}`, name: prefix ? `${prefix} · ${p.name}` : p.name, bg, palette: p.name }));

export const BG_FAMILIES: BgFamily[] = [
  { id: 'unis', name: 'Unis', hint: 'Une seule couleur : blanc, gris, noir, couleurs vives', variants: of('plain') },
  { id: 'degrades', name: 'Dégradés', hint: 'Dégradés vivants, colonnes de couleur, dégradé d’affiche', variants: [...of('floating-mesh', 'Vivant'), ...of('layered-bars', 'Couches'), ...of('poster', 'Affiche')] },
  { id: 'fonds-ecran', name: 'Fonds d’écran', hint: 'Façon fond d’écran d’ordinateur : vague, floraison, dunes, aurore', variants: of('wallpaper') },
  {
    id: 'photos',
    name: 'Photos et peintures',
    hint: 'Six images faites pour Vitrine, ou la tienne',
    variants: [...of('picture'), { id: 'own', name: 'Ton image', bg: 'picture', palette: '', own: true }],
  },
  { id: 'points', name: 'Points', hint: 'Grille de points en perspective, ou papier pointé', variants: [...of('tilted-dots', 'Perspective'), ...of('dot-paper', 'Papier')] },
  { id: 'trame', name: 'Trame', hint: 'Trame de points qui s’épaissit vers les bords', variants: of('halftone') },
  { id: 'ascii', name: 'ASCII', hint: 'Caractères tirés de ta capture', variants: of('banner-ascii') },
  { id: 'pixels', name: 'Pixels', hint: 'Trame de pixels', variants: of('dither-pixels') },
  { id: 'lumiere', name: 'Lumière', hint: 'Arc de lumière sur fond sombre', variants: of('light-arc') },
  { id: 'couleurs-auto', name: 'Couleurs auto', hint: 'Couleurs prises dans ta capture', variants: of('auto-tint') },
  { id: 'transparent', name: 'Transparent', hint: 'Pas de fond : le PNG garde la transparence', variants: [{ id: 'transparent', name: 'Transparent', bg: 'plain', palette: '', transparent: true }] },
];

export const FAMILY_BY_ID: Record<string, BgFamily> = Object.fromEntries(BG_FAMILIES.map((f) => [f.id, f]));

/** The variant a style shows ('' palette = the background's first palette). */
export function variantOf(style: Pick<Style, 'bg' | 'palette' | 'transparent'>, ownBackdrop = false): { family: BgFamily; variant: BgVariant } {
  if (style.transparent) return { family: FAMILY_BY_ID.transparent, variant: FAMILY_BY_ID.transparent.variants[0] };
  const palettes = getBackground(style.bg).palettes;
  const palette = palettes.find((p) => p.name === style.palette)?.name ?? palettes[0]?.name ?? '';
  for (const family of BG_FAMILIES) {
    if (ownBackdrop && style.bg === 'picture' && family.id === 'photos') return { family, variant: family.variants[family.variants.length - 1] };
    const variant = family.variants.find((v) => !v.own && !v.transparent && v.bg === style.bg && v.palette === palette);
    if (variant) return { family, variant };
  }
  return { family: BG_FAMILIES[0], variant: BG_FAMILIES[0].variants[0] };
}

/** The style patch that shows a variant; the user chose it, so scenes keep it from now on. */
export function variantPatch(v: BgVariant): Partial<Style> {
  if (v.transparent) return { transparent: true, bgChosen: true };
  if (v.own) return { bg: 'picture', transparent: false, bgChosen: true };
  return { bg: v.bg, palette: v.palette, transparent: false, bgChosen: true };
}

/** Find a variant by family id and variant id or name (case and accents ignored). */
export function findVariant(familyId: string, variant?: string): BgVariant | null {
  const f = FAMILY_BY_ID[familyId];
  if (!f) return null;
  if (!variant) return f.variants[0];
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const want = norm(variant);
  return f.variants.find((v) => norm(v.id) === want || norm(v.name) === want || norm(v.palette) === want) ?? null;
}
