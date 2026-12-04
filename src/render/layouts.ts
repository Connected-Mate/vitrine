/**
 * Pure geometry of the "recipe" scenes (Fond d'écran, Paysage, Affiche, Série, Détail):
 * where the window, the phones, the icon and the zoomed card go. No DOM: unit tested.
 */
import type { Rect } from '../core/formats';
import type { Bleed, Style } from '../core/state';
import type { CardBox } from './geometry';

type Geo = Pick<Style, 'zoom' | 'posX' | 'posY'>;

const apply = (b: CardBox, W: number, H: number, st: Geo): CardBox => {
  const z = st.zoom / 100;
  return { cx: b.cx + (st.posX / 100) * W, cy: b.cy + (st.posY / 100) * H, cw: b.cw * z, ch: b.ch * z };
};

/**
 * A big straight window: ~86 % of the width with 7 % margins (Fond d'écran), or cut by
 * the bottom or the right edge (bleed). Zoom and position act on top, like every scene.
 */
export function heroBox(W: number, H: number, cw: number, ch: number, st: Geo & { bleed: Bleed }): CardBox {
  const mX = 0.07 * W, mY = 0.07 * H;
  if (st.bleed === 'bottom') {
    let s = (W - 2 * mX) / cw;
    let top = mY;
    // too short to reach the bottom: grow (up to 94 % wide), then push it down so ~14 % stays hidden
    if (top + ch * s < H * 1.04) s = Math.min((W * 0.94) / cw, ((H - top) * 1.16) / ch);
    top = Math.max(top, H - ch * s * 0.86);
    const w = cw * s, h = ch * s;
    return apply({ cx: W / 2, cy: top + h / 2, cw: w, ch: h }, W, H, st);
  }
  if (st.bleed === 'right') {
    let s = (H - 2 * mY) / ch;
    let left = mX;
    if (left + cw * s < W * 1.04) s = Math.min((H * 0.94) / ch, ((W - left) * 1.16) / cw);
    left = Math.max(left, W - cw * s * 0.86);
    const w = cw * s, h = ch * s;
    return apply({ cx: left + w / 2, cy: H / 2, cw: w, ch: h }, W, H, st);
  }
  const s = Math.min((W - 2 * mX) / cw, (H - 2 * mY) / ch);
  return apply({ cx: W / 2, cy: H / 2, cw: cw * s, ch: ch * s }, W, H, st);
}

export interface PosterLayout {
  /** Where the icon, name, tagline and button go (empty when the text is off). */
  text: Rect | null;
  /** Text block centred (narrow formats) or left-aligned (landscape). */
  align: 'left' | 'center';
  /** Phones, back to front: slot 2, slot 1, slot 0 (front, on the right). */
  phones: { slot: number; box: CardBox }[];
}

/**
 * "Affiche": text in the left third, three phones fanned in the right two thirds, overlapping
 * ~24 % and cut by the bottom edge. Narrow formats stack the text above the phones.
 */
/** `band`: on a 2×2 grid post, the vertical band of image 1 (0..1 of H) the text stays in, clear of the gutter. */
export function posterLayout(W: number, H: number, phone: { w: number; h: number }, textOn: boolean, st: Geo, band?: { y: number; h: number }): PosterLayout {
  const unit = Math.min(W, H);
  const wide = W / H >= 1.25;
  const step = 0.76; // each phone shows 76 % of the one behind it
  const span = 1 + 2 * step;
  const asp = phone.w / phone.h;
  let text: Rect | null = null;
  let area: Rect;
  if (!textOn) area = { x: W * 0.06, y: H * 0.08, w: W * 0.88, h: H * 0.92 };
  else if (wide) {
    text = band ? { x: W * 0.06, y: (band.y + band.h * 0.1) * H, w: W * 0.32, h: band.h * H * 0.8 } : { x: W * 0.06, y: H * 0.1, w: W * 0.32, h: H * 0.8 };
    area = { x: W * 0.4, y: H * 0.07, w: W * 0.58, h: H * 0.93 };
  } else {
    text = { x: W * 0.08, y: H * 0.06, w: W * 0.84, h: H * 0.36 };
    area = { x: W * 0.06, y: H * 0.45, w: W * 0.88, h: H * 0.55 };
  }
  // phones as tall as possible, cut by the bottom (~10 % hidden), without leaving the area sideways
  let ph = area.h * 1.1;
  let pw = ph * asp;
  if (pw * span > area.w) {
    pw = area.w / span;
    ph = pw / asp;
  }
  const top = Math.max(area.y, H + ph * 0.1 - ph);
  const x0 = area.x + (area.w - pw * span) / 2;
  const phones = [2, 1, 0].map((slot, i) => ({ slot, box: { cx: x0 + pw / 2 + i * pw * step, cy: top + ph / 2 + (2 - i) * unit * 0.012, cw: pw, ch: ph } }));
  // zoom and position move the group as one
  const gx = x0 + (pw * span) / 2, gy = top + ph / 2;
  const z = st.zoom / 100, dx = (st.posX / 100) * W, dy = (st.posY / 100) * H;
  for (const p of phones) {
    p.box = { cx: gx + (p.box.cx - gx) * z + dx, cy: gy + (p.box.cy - gy) * z + dy, cw: p.box.cw * z, ch: p.box.ch * z };
  }
  return { text, align: wide ? 'left' : 'center', phones };
}

export interface DetailLayout {
  /** The card in the visual. */
  card: Rect;
  /** The part of the screenshot shown in it, in screenshot pixels. */
  crop: Rect;
}

/** "Détail": one area of the screenshot, magnified, in a card (or a thick vivid frame). */
export function detailLayout(W: number, H: number, srcW: number, srcH: number, st: Pick<Style, 'zoom' | 'focusX' | 'focusY' | 'detailFrame'>): DetailLayout {
  const unit = Math.min(W, H);
  const card: Rect =
    st.detailFrame === 'vivid'
      ? { x: unit * 0.075, y: unit * 0.075, w: W - unit * 0.15, h: H - unit * 0.15 }
      : { x: W * 0.08, y: H * 0.15, w: W * 0.84, h: H * 0.7 };
  let cw = srcW * 0.45 * (100 / Math.max(30, st.zoom));
  let ch = (cw * card.h) / card.w;
  const fit = Math.min(1, srcW / cw, srcH / ch);
  cw *= fit;
  ch *= fit;
  const x = Math.min(srcW - cw, Math.max(0, st.focusX * srcW - cw / 2));
  const y = Math.min(srcH - ch, Math.max(0, st.focusY * srcH - ch / 2));
  return { card, crop: { x, y, w: cw, h: ch } };
}

/** "Série": the parts of one slide (title band and window), in the slide's own rectangle. */
export function seriesWindow(tile: Rect, titleBottom: number, cw: number, ch: number, st: Geo): CardBox {
  const z = st.zoom / 100;
  const w = tile.w * 1.02 * z;
  const h = (w * ch) / cw;
  const left = tile.x + tile.w * 0.1 + (st.posX / 100) * tile.w;
  const top = titleBottom + tile.h * 0.06 + (st.posY / 100) * tile.h;
  return { cx: left + w / 2, cy: top + h / 2, cw: w, ch: h };
}
