/**
 * Pure layout geometry shared by the renderer and the on-stage handles: where
 * cards, loupes, cursors and bento cells go. No DOM here, so it is unit tested.
 */
import type { Rect } from '../core/formats';
import type { FrameKind, Style } from '../core/state';
import { projector, type Projected, type Tilt } from './warp';

export interface CardBox {
  cx: number;
  cy: number;
  cw: number;
  ch: number;
}

/** Size of a card and where the screenshot sits inside it (card pixels, transparent pad excluded). */
export interface CardMetrics {
  /** Scale from screenshot pixels to card pixels. */
  sc: number;
  w: number;
  h: number;
  inner: Rect;
}

/** Same numbers as buildCard, without drawing anything. */
export function cardMetrics(srcW: number, srcH: number, frame: FrameKind, maxTex = 4096): CardMetrics {
  const cap = Math.min(3072, maxTex - 400);
  let sc = Math.min(1, cap / Math.max(srcW, srcH));
  if (srcW * sc < 1100) sc = Math.min(1100 / srcW, cap / srcH, 4);
  const tw = Math.max(8, Math.round(srcW * sc));
  const th = Math.max(8, Math.round(srcH * sc));
  const k = tw / 1000;
  if (frame === 'iphone') {
    const bezel = Math.round(30 * k);
    return { sc, w: tw + bezel * 2, h: th + bezel * 2, inner: { x: bezel, y: bezel, w: tw, h: th } };
  }
  const bar = frame === 'macos' ? Math.round(42 * k) : frame === 'browser' ? Math.round(56 * k) : 0;
  return { sc, w: tw, h: th + bar, inner: { x: 0, y: bar, w: tw, h: th } };
}

/** Where the capture sits: fitted in its region (or covering the whole visual), then zoomed and moved. */
export function placeCard(W: number, H: number, region: Rect, cardW: number, cardH: number, style: Pick<Style, 'fit' | 'zoom' | 'posX' | 'posY'>): CardBox {
  const base =
    style.fit === 'fill'
      ? Math.max(W / cardW, H / cardH)
      : Math.min((region.w * 0.8) / cardW, (region.h * 0.8) / cardH);
  const s = base * (style.zoom / 100);
  const anchor = style.fit === 'fill' ? { x: 0, y: 0, w: W, h: H } : region;
  return {
    cx: anchor.x + anchor.w / 2 + (style.posX / 100) * anchor.w,
    cy: anchor.y + anchor.h / 2 + (style.posY / 100) * anchor.h,
    cw: cardW * s,
    ch: cardH * s,
  };
}

/** Point of the screenshot (0..1) to point of the card (0..1). */
export function screenToCardUv(m: CardMetrics, x: number, y: number): [number, number] {
  return [(m.inner.x + x * m.inner.w) / m.w, (m.inner.y + y * m.inner.h) / m.h];
}

export function cardToScreenUv(m: CardMetrics, u: number, v: number): [number, number] {
  return [(u * m.w - m.inner.x) / m.inner.w, (v * m.h - m.inner.y) / m.inner.h];
}

/** Project a point of the screenshot (0..1) onto the visual. */
export function projectShot(box: CardBox, tilt: Tilt, m: CardMetrics, x: number, y: number): Projected {
  const [u, v] = screenToCardUv(m, x, y);
  return projector(box.cx, box.cy, box.cw, box.ch, tilt)(u, v);
}

/* ------------------------------------------------------------ homography */

type M3 = [number, number, number, number, number, number, number, number, number];

/** Homography sending the unit square corners (0,0),(1,0),(1,1),(0,1) to the quad p0..p3. */
function squareToQuad(p: { x: number; y: number }[]): M3 {
  const [a, b, c, d] = p;
  const sx = a.x - b.x + c.x - d.x;
  const sy = a.y - b.y + c.y - d.y;
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) {
    return [b.x - a.x, d.x - a.x, a.x, b.y - a.y, d.y - a.y, a.y, 0, 0, 1];
  }
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dy1 = b.y - c.y, dy2 = d.y - c.y;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;
  return [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y, g, h, 1];
}

function invert3(m: M3): M3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const k = 1 / (det || 1e-12);
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}

/** Inverse of a projector: screen point to card (u, v). Exact, since a tilted plane is a homography. */
export function unprojector(map: (u: number, v: number) => Projected): (x: number, y: number) => [number, number] {
  const inv = invert3(squareToQuad([map(0, 0), map(1, 0), map(1, 1), map(0, 1)]));
  const c = map(0.5, 0.5);
  const den = (x: number, y: number) => inv[6] * x + inv[7] * y + inv[8];
  const side = Math.sign(den(c.x, c.y)) || 1;
  return (x, y) => {
    // beyond the plane's horizon the mapping flips: walk back toward the centre until it is valid
    let px = x, py = y;
    for (let i = 0; i < 40 && Math.sign(den(px, py)) !== side; i++) {
      px = c.x + (px - c.x) * 0.8;
      py = c.y + (py - c.y) * 0.8;
    }
    const w = den(px, py);
    return [(inv[0] * px + inv[1] * py + inv[2]) / w, (inv[3] * px + inv[4] * py + inv[5]) / w];
  };
}

/* ------------------------------------------------------------ gros plan */

export interface Loupe {
  /** The detail on the card, in visual pixels. */
  fx: number;
  fy: number;
  /** Loupe centre and radius. */
  x: number;
  y: number;
  r: number;
  /** Radius of the magnified area as seen on the card. */
  spot: number;
  /** Screen pixels per screenshot pixel inside the loupe. */
  scale: number;
}

export const LOUPE_MAG = 2.2;

/** Where the loupe goes: beside the detail, toward the free side, kept inside the region. */
export function loupeGeometry(W: number, H: number, region: Rect, box: CardBox, tilt: Tilt, m: CardMetrics, srcW: number, focusX: number, focusY: number): Loupe {
  const p = projectShot(box, tilt, m, focusX, focusY);
  const short = Math.min(region.w, region.h);
  const r = Math.max(24, Math.min(0.27 * short, 0.2 * Math.max(region.w, region.h)));
  const margin = Math.min(W, H) * 0.04;
  // screen pixels per screenshot pixel on the card, at the detail
  const onCard = ((box.cw / m.w) * m.inner.w) / srcW / p.w;
  const scale = onCard * LOUPE_MAG;
  const tall = region.h > region.w * 1.15;
  const cx = region.x + region.w / 2, cy = region.y + region.h / 2;
  let x: number, y: number;
  if (tall) {
    const dir = p.y < cy ? 1 : -1;
    x = p.x + (p.x < cx ? 0.35 : -0.35) * r;
    y = p.y + dir * r * 1.85;
  } else {
    // go to the side with more room beside the card
    const right = region.x + region.w - (box.cx + box.cw / 2);
    const left = box.cx - box.cw / 2 - region.x;
    const dir = right >= left ? 1 : -1;
    x = p.x + dir * r * 1.9;
    if (region.w / region.h > 2.2) {
      // very wide (split posts): the loupe takes the middle of the free space, a long thread leads to it
      const edge = dir > 0 ? box.cx + box.cw / 2 : box.cx - box.cw / 2;
      const far = dir > 0 ? region.x + region.w : region.x;
      x = dir > 0 ? Math.max(x, (edge + far) / 2) : Math.min(x, (edge + far) / 2);
    }
    y = p.y + (p.y > cy ? -0.45 : 0.45) * r;
  }
  const minX = region.x + r + margin, maxX = region.x + region.w - r - margin;
  const minY = region.y + r + margin, maxY = region.y + region.h - r - margin;
  x = minX > maxX ? region.x + region.w / 2 : Math.min(maxX, Math.max(minX, x));
  y = minY > maxY ? region.y + region.h / 2 : Math.min(maxY, Math.max(minY, y));
  return { fx: p.x, fy: p.y, x, y, r, spot: r / LOUPE_MAG, scale };
}

/* ------------------------------------------------------------ avant / après */

export interface ComparePanels {
  /** Before then after, flat cards. */
  boxes: [CardBox, CardBox];
  side: boolean;
}

/** Two cards side by side (or stacked when that gives them more room), each sized for its own card. */
export function comparePanels(region: Rect, a: { w: number; h: number }, b: { w: number; h: number }, style: Pick<Style, 'zoom' | 'posX' | 'posY'>, unit: number, splitX?: number): ComparePanels {
  const gap = unit * 0.06;
  if (splitX !== undefined && splitX > region.x && splitX < region.x + region.w) {
    // split posts: "Avant" before the seam, "Après" after it, each centred in its own images
    const fitIn = (c: { w: number; h: number }, w: number, h: number) => Math.min((w * 0.84) / c.w, (h * 0.8) / c.h);
    const wa = splitX - region.x, wb = region.x + region.w - splitX;
    const s = Math.min(fitIn(a, wa, region.h), fitIn(b, wb, region.h)) * (style.zoom / 100);
    const dy = (style.posY / 100) * region.h, dx = (style.posX / 100) * region.w;
    const cy = region.y + region.h / 2 + dy;
    return {
      side: true,
      boxes: [
        { cx: region.x + wa / 2 + dx, cy, cw: a.w * s, ch: a.h * s },
        { cx: splitX + wb / 2 + dx, cy, cw: b.w * s, ch: b.h * s },
      ],
    };
  }
  const fitIn = (c: { w: number; h: number }, w: number, h: number) => Math.min((w * 0.86) / c.w, (h * 0.84) / c.h);
  const sideW = (region.w - gap) / 2;
  const sSide = Math.min(fitIn(a, sideW, region.h), fitIn(b, sideW, region.h));
  const stackH = (region.h - gap) / 2;
  const sStack = Math.min(fitIn(a, region.w, stackH), fitIn(b, region.w, stackH));
  const side = sSide * 1.05 >= sStack;
  const s = (side ? sSide : sStack) * (style.zoom / 100);
  const ox = region.x + region.w / 2 + (style.posX / 100) * region.w;
  const oy = region.y + region.h / 2 + (style.posY / 100) * region.h;
  const aw = a.w * s, ah = a.h * s, bw = b.w * s, bh = b.h * s;
  if (side) {
    const total = aw + bw + gap * 1.4;
    return {
      side,
      boxes: [
        { cx: ox - total / 2 + aw / 2, cy: oy, cw: aw, ch: ah },
        { cx: ox + total / 2 - bw / 2, cy: oy, cw: bw, ch: bh },
      ],
    };
  }
  const total = ah + bh + gap * 1.4;
  return {
    side,
    boxes: [
      { cx: ox, cy: oy - total / 2 + ah / 2, cw: aw, ch: ah },
      { cx: ox, cy: oy + total / 2 - bh / 2, cw: bw, ch: bh },
    ],
  };
}

/* ------------------------------------------------------------ pile */

export interface StackCard {
  box: CardBox;
  tilt: Tilt;
  /** 0 = front. */
  depth: number;
}

/** Three cards, back to front: offset up-right, slightly turned, a little smaller. The group stays centred. */
export function stackCards(front: CardBox, tilt: Tilt): StackCard[] {
  const offs = [
    { dx: 0.075, dy: -0.085, rz: 7.5, s: 0.94 },
    { dx: 0.038, dy: -0.043, rz: 3.8, s: 0.97 },
    { dx: 0, dy: 0, rz: 0, s: 1 },
  ];
  const mx = (offs[0].dx + offs[1].dx) / 3, my = (offs[0].dy + offs[1].dy) / 3;
  return offs.map((o, i) => ({
    depth: 2 - i,
    tilt: { rotX: tilt.rotX, rotY: tilt.rotY, rotZ: tilt.rotZ + o.rz },
    box: {
      cx: front.cx + (o.dx - mx) * front.cw,
      cy: front.cy + (o.dy - my) * front.ch,
      cw: front.cw * o.s,
      ch: front.ch * o.s,
    },
  }));
}

/* ------------------------------------------------------------ bento */

export interface BentoCell extends Rect {
  /** 'whole' = the screenshot from its top; 'crop' = a detail (index into the crop list). */
  kind: 'whole' | 'crop';
  crop: number;
}

/**
 * One image of a split post, in pixels of the whole visual. `y` and `h` are given for a
 * grid (X, 3 or 4 images); a horizontal strip leaves them out (full height).
 */
export interface TileBox {
  x: number;
  w: number;
  y?: number;
  h?: number;
}

/** A split post laid out as a 2D grid (some image does not start at the top). */
export const isGridTiles = (tiles?: readonly TileBox[]) => !!tiles && tiles.length > 1 && tiles.some((t) => (t.y ?? 0) > 0);

/**
 * Cells of the bento grid. Split posts get one column per image so no seam
 * cuts a cell (a grid post: one cell per image); otherwise the grid follows the shape of the space.
 */
export function bentoCells(region: Rect, unit: number, cols?: TileBox[], style?: Pick<Style, 'zoom' | 'posX' | 'posY'>): BentoCell[] {
  const m = unit * 0.07;
  const g = unit * 0.024;
  const z = Math.min(1.1, Math.max(0.6, (style?.zoom ?? 100) / 100));
  const dx = ((style?.posX ?? 0) / 100) * region.w, dy = ((style?.posY ?? 0) / 100) * region.h;
  const inset = (r: Rect): Rect => {
    const w = (r.w - 2 * m) * z, h = (r.h - 2 * m) * z;
    return { x: r.x + (r.w - w) / 2 + dx, y: r.y + (r.h - h) / 2 + dy, w, h };
  };
  const out: BentoCell[] = [];
  let crop = 0;
  const add = (r: Rect, kind: 'whole' | 'crop') => out.push({ ...r, kind, crop: kind === 'crop' ? crop++ : -1 });
  if (cols && isGridTiles(cols)) {
    // a grid post: one cell per image (the first, biggest one shows the whole capture)
    cols
      .map((c) => {
        const y = c.y ?? region.y, h = c.h ?? region.h;
        const x0 = Math.max(c.x, region.x), x1 = Math.min(c.x + c.w, region.x + region.w);
        const y0 = Math.max(y, region.y), y1 = Math.min(y + h, region.y + region.h);
        return { r: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, ok: x1 - x0 > c.w * 0.3 && y1 - y0 > h * 0.3 };
      })
      .filter((c) => c.ok)
      .forEach((c, i) => add(inset(c.r), i === 0 ? 'whole' : 'crop'));
    return out;
  }
  if (cols && cols.length > 1) {
    const clipped = cols
      .map((c) => ({ x: Math.max(c.x, region.x), r: Math.min(c.x + c.w, region.x + region.w), full: c.w }))
      .filter((c) => c.r - c.x > c.full * 0.3);
    clipped.forEach((c, i) => {
      const r = inset({ x: c.x, y: region.y, w: c.r - c.x, h: region.h });
      if (i === 0) return add(r, 'whole');
      const h = (r.h - g) / 2;
      add({ x: r.x, y: r.y, w: r.w, h }, 'crop');
      add({ x: r.x, y: r.y + h + g, w: r.w, h }, 'crop');
    });
    return out;
  }
  // always three cells (one slot each): the big one beside or above two details
  const r = inset(region);
  const a = r.w / r.h;
  if (a >= 1) {
    const bw = (r.w - g) * 0.58, sw = r.w - g - bw, sh = (r.h - g) / 2;
    add({ x: r.x, y: r.y, w: bw, h: r.h }, 'whole');
    add({ x: r.x + bw + g, y: r.y, w: sw, h: sh }, 'crop');
    add({ x: r.x + bw + g, y: r.y + sh + g, w: sw, h: sh }, 'crop');
  } else {
    const bh = (r.h - g) * 0.58, sh = r.h - g - bh, sw = (r.w - g) / 2;
    add({ x: r.x, y: r.y, w: r.w, h: bh }, 'whole');
    add({ x: r.x, y: r.y + bh + g, w: sw, h: sh }, 'crop');
    add({ x: r.x + sw + g, y: r.y + bh + g, w: sw, h: sh }, 'crop');
  }
  return out;
}

/**
 * Detail-rich windows of an image, from a luminance grid (gw x gh, 0..1).
 * `aspects` = width/height of each wanted window in image pixels; `imgAspect`
 * = image width/height. Windows come back in 0..1 of the image, overlapping little.
 */
export function smartCrops(lum: ArrayLike<number>, gw: number, gh: number, imgAspect: number, aspects: number[], widthFrac: number): Rect[] {
  // detail = local gradient magnitude, summed with an integral image
  const det = new Float64Array((gw + 1) * (gh + 1));
  for (let y = 0; y < gh; y++) {
    let row = 0;
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      const gx = x + 1 < gw ? Math.abs(lum[i + 1] - lum[i]) : 0;
      const gy = y + 1 < gh ? Math.abs(lum[i + gw] - lum[i]) : 0;
      row += gx + gy;
      det[(y + 1) * (gw + 1) + x + 1] = det[y * (gw + 1) + x + 1] + row;
    }
  }
  const sum = (x0: number, y0: number, x1: number, y1: number) =>
    det[y1 * (gw + 1) + x1] - det[y0 * (gw + 1) + x1] - det[y1 * (gw + 1) + x0] + det[y0 * (gw + 1) + x0];
  const picked: Rect[] = [];
  const iou = (a: Rect, b: Rect) => {
    const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const inter = ix * iy;
    return inter / (a.w * a.h + b.w * b.h - inter);
  };
  for (const asp of aspects) {
    let w = Math.min(1, widthFrac);
    let h = (w * imgAspect) / asp;
    if (h > 1) { w /= h; h = 1; }
    const cw = Math.max(1, Math.round(w * gw)), ch = Math.max(1, Math.round(h * gh));
    let best: Rect | null = null, bestScore = -Infinity;
    const step = Math.max(1, Math.round(Math.min(gw, gh) / 24));
    for (let y = 0; y + ch <= gh; y += step) {
      for (let x = 0; x + cw <= gw; x += step) {
        const r = { x: x / gw, y: y / gh, w: cw / gw, h: ch / gh };
        let score = sum(x, y, x + cw, y + ch) / (cw * ch);
        // keep away from what is already shown; a slight pull toward the centre
        for (const p of picked) score -= iou(r, p) * 2;
        const ccx = r.x + r.w / 2 - 0.5, ccy = r.y + r.h / 2 - 0.5;
        score -= (ccx * ccx + ccy * ccy) * 0.02;
        if (score > bestScore) { bestScore = score; best = r; }
      }
    }
    picked.push(best ?? { x: (1 - w) / 2, y: (1 - h) / 2, w, h });
  }
  return picked;
}

/* ------------------------------------------------------------ slots */

/**
 * Frame for an image placed in another slot: a tall capture gets a phone, a wide one never does
 * (the same rule as choosing a scene with a tall capture). No frame stays no frame.
 */
export function frameForSlot(frame: FrameKind, w: number, h: number): FrameKind {
  if (frame === 'none') return 'none';
  if (h / w > 1.35) return 'iphone';
  return frame === 'iphone' ? 'macos' : frame;
}

export type Quad = { x: number; y: number }[];

/** Outline of a tilted card (the box given to the projector), corners clockwise from top-left. */
export function cardQuad(box: CardBox, tilt: Tilt): Quad {
  const map = projector(box.cx, box.cy, box.cw, box.ch, tilt);
  return [map(0, 0), map(1, 0), map(1, 1), map(0, 1)].map((p) => ({ x: p.x, y: p.y }));
}

export function rectQuad(r: Rect): Quad {
  return [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
}

export interface Slide {
  /** Index of the image of the split post. */
  tile: number;
  /** The whole image, and the part of it left for a card once the text has its place. */
  full: Rect;
  room: Rect;
}

/** "One card per image": the images of a split post that have room for a card (the text may fill the first one). */
export function slides(region: Rect, cols: TileBox[], H: number): Slide[] {
  const out: Slide[] = [];
  cols.forEach((c, tile) => {
    const ty = c.y ?? 0, th = c.h ?? H;
    const x0 = Math.max(c.x, region.x), x1 = Math.min(c.x + c.w, region.x + region.w);
    const y0 = Math.max(ty, region.y), y1 = Math.min(ty + th, region.y + region.h);
    if (x1 - x0 > c.w * 0.3 && y1 - y0 > th * 0.2) out.push({ tile, full: { x: c.x, y: ty, w: c.w, h: th }, room: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
  });
  return out;
}

/** A card placed in its own image of a split post, with the same zoom and offset rules as a whole visual. */
export function placeInSlide(s: Slide, cardW: number, cardH: number, style: Pick<Style, 'fit' | 'zoom' | 'posX' | 'posY'>): CardBox {
  const b = placeCard(s.full.w, s.full.h, { ...s.room, x: s.room.x - s.full.x, y: s.room.y - s.full.y }, cardW, cardH, style);
  return { ...b, cx: b.cx + s.full.x, cy: b.cy + s.full.y };
}

/* ------------------------------------------------------------ cursor */

/** Classic arrow pointer, tip at (0,0), 19 units tall. */
export const ARROW: [number, number][] = [
  [0, 0], [0, 16.2], [3.9, 12.6], [6.5, 18.6], [9.2, 17.4], [6.7, 11.7], [11.8, 11.7],
];
