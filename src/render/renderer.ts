import type { Style } from '../core/state';
import type { Rect } from '../core/formats';
import { sourceLum } from '../scenes/canvas';
import { drawBackground, getFontEpoch, paletteOf, toneOf, type Tone } from './backgrounds';
import { buildCard, greyCopy, type Card, type SourceImage } from './card';
import {
  ARROW, bentoCells, cardMetrics, cardQuad, frameForSlot, placeInSlide, rectQuad, slides, type Quad, comparePanels, loupeGeometry, placeCard, projectShot, cardToScreenUv,
  smartCrops, stackCards, unprojector, type BentoCell, type CardBox, type CardMetrics, type Loupe,
} from './geometry';
import { layoutText, resolveTextPos } from './text';
import { fitCanvas, makeCanvas, roundRectPath, seeded } from './util';
import { projector, Warp, type Tilt } from './warp';
import { BG_SLOT, ICON_SLOT } from '../core/slots';
import { detailLayout, heroBox, posterLayout, seriesWindow } from './layouts';
import { drawCta, drawHandArrow, drawIcon, drawRibbon, fitLines, MONO, projectedRoundRect, SANS as SANS_P, SERIF, setSpacing, wrapWords } from './paint';

export { placeCard, type CardBox } from './geometry';

export interface RenderOpts {
  /** Split posts: width share of the first image, which holds the headline. */
  textFrac?: number;
  /**
   * Split posts: each image's place in the whole visual, x and w in 0..1 of its width,
   * y and h in 0..1 of its height (given for a grid post only). Bento cells follow them.
   */
  tiles?: { x: number; w: number; y?: number; h?: number }[];
  /** Grid posts: the vertical band of the first image (0..1 of the height), where a left-hand text sits. */
  textBand?: { y: number; h: number };
  /**
   * The image for each slot; 0 = the main one (same as `src`). Missing slots fall back to the main image.
   * compare: 0 = "Après" (right), 1 = "Avant" (left; the main one again = its grey copy).
   * stack: 0 = front, 1 and 2 behind. bento: one per cell, 0 = the big one.
   * single + perSlide on a split post: one per image that has room for a card.
   */
  slots?: SourceImage[];
  /** Old alias of slots[1]. */
  second?: SourceImage;
  /** Old alias of slots[1..2]. */
  extra?: SourceImage[];
  /** Slots filled by hand (the named slots "Fond" and "Icône" only show an image put there by hand). */
  manual?: boolean[];
}

/** The image put by hand in a named slot, if any. */
function namedSlot(opts: RenderOpts, index: number): SourceImage | undefined {
  return opts.manual?.[index] ? opts.slots?.[index] : undefined;
}

/** Layouts that draw their own words (the headline block is not laid out for them). */
const OWN_TEXT = new Set(['poster', 'series']);
/** Backgrounds whose visual has rounded corners (transparent outside). */
const ROUNDED_BG = new Set(['halftone']);

/** Outline of one slot as last drawn, in pixels of the canvas just rendered. */
export interface SlotOutline {
  index: number;
  /** 4 corners, clockwise from top-left, tilt included. */
  quad: Quad;
}

/** Slot images from the options (`slots`, or the old `second` / `extra`); index 0 is always `src`. */
function slotsOf(src: SourceImage, opts: RenderOpts): SourceImage[] {
  const given = opts.slots?.length ? opts.slots.slice(1) : [opts.second ?? opts.extra?.[0], opts.extra?.[1]];
  const out = [src];
  given.forEach((s, i) => (out[i + 1] = s ?? src));
  while (out.length > 1 && out[out.length - 1] === src) out.pop();
  return out;
}

const hasText = (style: Style) => {
  const t = textStyleOf(style);
  return t.textOn && !!(t.headline.trim() || t.subline.trim() || t.badge.trim());
};

/**
 * How many images the scene shows, so the UI knows how many slots to offer.
 * `comp` is the composition (W, H and its images, in pixels).
 */
export function slotCount(style: Style, comp: { W: number; H: number; tiles: { x: number; w: number; y?: number; h?: number }[] }): number {
  const split = comp.tiles.length > 1;
  // on a split post a left-hand text fills the first image exactly (see layoutText)
  const textLeft = split && hasText(style) && resolveTextPos(style, comp.W, comp.H) === 'left';
  const region = textLeft ? { x: comp.tiles[0].w, y: 0, w: comp.W - comp.tiles[0].w, h: comp.H } : { x: 0, y: 0, w: comp.W, h: comp.H };
  switch (style.layout) {
    case 'compare':
      return 2;
    case 'stack':
    case 'poster':
      return 3;
    case 'series':
      return Math.max(1, comp.tiles.length - 1);
    case 'bento':
      return bentoCells(region, Math.min(comp.W, comp.H), split ? comp.tiles : undefined).length;
    case 'single':
      // a top or bottom text only takes height, so every image keeps its card
      return style.perSlide && split ? slides(textLeft ? region : { x: 0, y: 0, w: comp.W, h: comp.H }, comp.tiles, comp.H).length : 1;
    default:
      return 1;
  }
}

/** Render options that follow from a composition (split posts keep their text in image 1). */
export function renderOptsFor(comp: { W: number; H?: number; tiles: { x?: number; y?: number; w: number; h?: number }[] }): RenderOpts {
  if (comp.tiles.length <= 1) return {};
  let x = 0;
  // a grid post (some image below another): every image also says where it sits vertically
  const H = comp.H;
  const grid = !!H && comp.tiles.some((t) => (t.y ?? 0) > 0);
  const tiles = comp.tiles.map((t) => {
    const r: { x: number; w: number; y?: number; h?: number } = { x: (t.x ?? x) / comp.W, w: t.w / comp.W };
    if (grid) {
      r.y = (t.y ?? 0) / H!;
      r.h = (t.h ?? H!) / H!;
    }
    x = (t.x ?? x) + t.w;
    return r;
  });
  const out: RenderOpts = { textFrac: comp.tiles[0].w / comp.W, tiles };
  if (grid && tiles[0].h! < 1) out.textBand = { y: tiles[0].y!, h: tiles[0].h! };
  return out;
}

/** Split tiles in pixels of a W×H visual (y and h only for a grid post). */
function tilesPx(tiles: NonNullable<RenderOpts['tiles']>, W: number, H: number): { x: number; w: number; y?: number; h?: number }[] {
  return tiles.map((t) => (t.y === undefined ? { x: t.x * W, w: t.w * W } : { x: t.x * W, w: t.w * W, y: t.y * H, h: (t.h ?? 1) * H }));
}

/** Where the main (front) card was drawn in the last render, in output pixels. */
export interface Placement {
  W: number;
  H: number;
  region: Rect;
  /** The box given to the projector (the card itself, transparent pad excluded). */
  box: CardBox;
  tilt: Tilt;
  cardW: number;
  cardH: number;
}

/** A point of a scene the user can drag on the stage. */
export interface ScenePoint {
  key: 'focus' | 'cursor';
  /** Position in visual pixels. */
  x: number;
  y: number;
  /** French label for screen readers. */
  label: string;
  /** Current value, 0..1 of the screenshot. */
  value: { x: number; y: number };
}

let grainTile: HTMLCanvasElement | null = null;
function grain(): HTMLCanvasElement {
  if (grainTile) return grainTile;
  const size = 256;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rnd = seeded(42);
  for (let i = 0; i < size * size; i++) {
    const v = Math.round(rnd() * 255);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  grainTile = c;
  return c;
}

const tiltOf = (s: Style): Tilt => ({ rotX: s.rotX, rotY: s.rotY, rotZ: s.rotZ });
const SANS = 'Geist, system-ui, -apple-system, sans-serif';

/** Bento shows the subline as cell captions, so it is not drawn under the headline. */
function textStyleOf(style: Style): Style {
  if (OWN_TEXT.has(style.layout)) return { ...style, textOn: false };
  return style.layout === 'bento' ? { ...style, subline: '' } : style;
}

export function bentoCaptions(style: Style): string[] {
  if (!style.textOn || style.layout !== 'bento') return [];
  return style.subline
    .split(/\s*(?:\||·|\n|•)\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
}

/** The single-card placement shared by the plain, loupe, pointer and pile layouts. */
function mainPlacement(style: Style, W: number, H: number, region: Rect, m: CardMetrics): CardBox {
  return placeCard(W, H, region, m.w, m.h, style);
}

const hexRgb = (hex: string): number[] => {
  const n = parseInt((hex || '#000').replace('#', '').slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixCss = (a: string, b: string, t: number) => {
  const x = hexRgb(a), y = hexRgb(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
};

let measureCtx: CanvasRenderingContext2D | null = null;
const DUMMY_TONE: Tone = { dark: false, paper: [255, 255, 255], ink: '#000', muted: '#000' };

/** Space left for the capture once the text has its place (same as the renderer's). */
export function regionFor(style: Style, W: number, H: number, opts: RenderOpts = {}): Rect {
  const full = { x: 0, y: 0, w: W, h: H };
  if (!style.textOn || typeof document === 'undefined') return full;
  measureCtx ??= makeCanvas(4, 4).getContext('2d');
  if (!measureCtx) return full;
  return layoutText(measureCtx, W, H, textStyleOf(style), DUMMY_TONE, '#000', opts.textFrac, opts.textBand)?.region ?? full;
}

/**
 * Where the draggable points of the active scene are, in visual pixels
 * (W x H = the whole visual). Follows the card's 3D tilt exactly.
 */
export function scenePoints(style: Style, W: number, H: number, src: Pick<SourceImage, 'w' | 'h'> | null, opts: RenderOpts = {}, region?: Rect): ScenePoint[] {
  if (src && style.layout === 'detail') {
    const { card } = detailLayout(W, H, src.w, src.h, style);
    return [{ key: 'focus', x: card.x + style.focusX * card.w, y: card.y + style.focusY * card.h, label: 'Zone agrandie (glisse pour la choisir)', value: { x: style.focusX, y: style.focusY } }];
  }
  if (!src || (style.layout !== 'zoom' && style.layout !== 'cursor')) return [];
  const reg = region ?? regionFor(style, W, H, opts);
  const m = cardMetrics(src.w, src.h, style.frame);
  const box = mainPlacement(style, W, H, reg, m);
  if (style.layout === 'zoom') {
    const p = projectShot(box, tiltOf(style), m, style.focusX, style.focusY);
    return [{ key: 'focus', x: p.x, y: p.y, label: 'Détail agrandi par la loupe', value: { x: style.focusX, y: style.focusY } }];
  }
  const p = projectShot(box, tiltOf(style), m, style.cursorX, style.cursorY);
  return [{ key: 'cursor', x: p.x, y: p.y, label: 'Point cliqué par le curseur', value: { x: style.cursorX, y: style.cursorY } }];
}

/** Inverse of scenePoints: the screenshot point (0..1, clamped) under a visual pixel. */
export function shotPointAt(style: Style, W: number, H: number, src: Pick<SourceImage, 'w' | 'h'>, x: number, y: number, opts: RenderOpts = {}, region?: Rect): { x: number; y: number } {
  if (style.layout === 'detail') {
    const { card } = detailLayout(W, H, src.w, src.h, style);
    const c01 = (n: number) => Math.min(1, Math.max(0, n));
    return { x: c01((x - card.x) / card.w), y: c01((y - card.y) / card.h) };
  }
  const reg = region ?? regionFor(style, W, H, opts);
  const m = cardMetrics(src.w, src.h, style.frame);
  const box = mainPlacement(style, W, H, reg, m);
  const cx = Math.min(W, Math.max(0, x)), cy = Math.min(H, Math.max(0, y));
  const [u, v] = unprojector(projector(box.cx, box.cy, box.cw, box.ch, tiltOf(style)))(cx, cy);
  const [sx, sy] = cardToScreenUv(m, u, v);
  const c = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5);
  return { x: c(sx), y: c(sy) };
}

/** Big arrow pointer with a click halo; `t` pulses the rings. */
function drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number, unit: number, t: number): void {
  ctx.save();
  const r0 = unit * 0.034;
  const blue = '47,107,255';
  const disk = ctx.createRadialGradient(x, y, 0, x, y, r0 * 1.7);
  disk.addColorStop(0, `rgba(${blue},0.34)`);
  disk.addColorStop(1, `rgba(${blue},0)`);
  ctx.fillStyle = disk;
  ctx.beginPath();
  ctx.arc(x, y, r0 * 1.7, 0, Math.PI * 2);
  ctx.fill();
  const phase = (((t / 2) % 1) + 1) % 1;
  for (let i = 0; i < 3; i++) {
    const f = (phase + i / 3) % 1;
    ctx.beginPath();
    ctx.arc(x, y, r0 * (0.55 + f * 2.1), 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1, unit * (0.0055 - f * 0.003));
    ctx.strokeStyle = `rgba(${blue},${0.62 * Math.pow(1 - f, 1.4)})`;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1.5, r0 * 0.16), 0, Math.PI * 2);
  ctx.fillStyle = `rgba(${blue},0.9)`;
  ctx.fill();
  const sc = (unit * 0.082) / 19;
  ctx.translate(x, y);
  ctx.scale(sc, sc);
  ctx.beginPath();
  ARROW.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.38)';
  ctx.shadowBlur = 5 * sc;
  ctx.shadowOffsetY = 1.6 * sc;
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.15;
  ctx.strokeStyle = '#0b0b0d';
  ctx.stroke();
  ctx.restore();
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, fs: number, bg: string, ink: string, maxW = Infinity): void {
  ctx.save();
  ctx.font = `500 ${fs}px ${SANS}`;
  const h = fs * 2.05;
  const padX = fs * 0.85;
  const tw = Math.min(ctx.measureText(text).width, maxW - padX * 2);
  if (tw < fs) return ctx.restore();
  roundRectPath(ctx, x, y, tw + padX * 2, h, h / 2);
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = fs * 0.8;
  ctx.shadowOffsetY = fs * 0.15;
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + padX, y + h / 2 + fs * 0.05, tw);
  ctx.restore();
}

/**
 * The one renderer. The preview and every export go through `render`, only the
 * size of the output canvas changes.
 */
export class Renderer {
  private warp = new Warp();
  private cards = new Map<string, Card>();
  private raw: HTMLCanvasElement | null = null;
  private layer: HTMLCanvasElement | null = null;
  private layerKey = '';
  private placement: Placement | null = null;
  private cursorAt: { x: number; y: number } | null = null;
  private crops = new Map<string, ReturnType<typeof smartCrops>>();
  private slotQuads: SlotOutline[] = [];

  /** Where the main card was placed by the last render (null when there was no capture). */
  get lastPlacement(): Placement | null {
    return this.placement;
  }

  /** Outline of each slot's visible card or cell in the last render, in paint order (back to front). */
  get lastSlots(): SlotOutline[] {
    return this.bgSlot ? [this.bgSlot, ...this.slotQuads] : this.slotQuads;
  }
  private bgSlot: SlotOutline | null = null;
  private iconCrops = new Map<number, { x: number; y: number; w: number; h: number }>();
  private phoneSrcs = new Map<string, SourceImage>();

  get usesWebGL(): boolean {
    return this.warp.webgl;
  }

  /** The card of an image; `other` = an image in another slot than the main one (its frame follows its shape). */
  private cardFor(src: SourceImage, style: Style, other = false, force?: Style['frame']): Card {
    const frame = force ?? (other ? frameForSlot(style.frame, src.w, src.h) : style.frame);
    const key = [src.id, frame, frame === 'iphone' ? 0 : style.radius, getFontEpoch()].join('|');
    let card = this.cards.get(key);
    if (!card) {
      if (this.cards.size > 8) this.cards.clear();
      card = buildCard(src, frame, style.radius, this.warp.maxTexture);
      this.cards.set(key, card);
    }
    return card;
  }

  /** Draw a card in perspective into the scratch canvas. */
  private warped(card: Card, box: CardBox, tilt: Tilt): HTMLCanvasElement {
    const raw = this.raw!;
    // the texture carries a transparent margin: stretch the quad so the card itself keeps its size
    const fx = (card.w + card.pad * 2) / card.w;
    const fy = (card.h + card.pad * 2) / card.h;
    this.warp.setTexture(card.canvas);
    this.warp.draw(raw, projector(box.cx, box.cy, box.cw * fx, box.ch * fy, tilt));
    return raw;
  }

  /** Card + its two soft shadows onto the layer. */
  private shadowed(l: CanvasRenderingContext2D, img: HTMLCanvasElement, k: number, u: number, W: number, H: number): void {
    if (k > 0) {
      // shadows only: the card is drawn far off-canvas and its shadow is offset back into place
      const far = W + H + 2000;
      l.save();
      l.shadowColor = `rgba(0,0,0,${0.36 * k})`;
      l.shadowBlur = (36 + 120 * k) * u;
      l.shadowOffsetX = far;
      l.shadowOffsetY = (16 + 56 * k) * u;
      l.drawImage(img, -far, 0);
      l.shadowColor = `rgba(0,0,0,${0.2 * k})`;
      l.shadowBlur = (6 + 14 * k) * u;
      l.shadowOffsetY = (3 + 7 * k) * u;
      l.drawImage(img, -far, 0);
      l.restore();
    }
    l.drawImage(img, 0, 0);
  }

  /** Draw the whole visual into `out`, at whatever pixel size `out` has. */
  render(out: HTMLCanvasElement, style: Style, src: SourceImage | null, t: number, opts: RenderOpts = {}): void {
    const W = out.width;
    const H = out.height;
    const ctx = out.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const u = Math.min(W, H) / 1000;
    const backdrop = style.bg === 'picture' ? namedSlot(opts, BG_SLOT) : undefined;
    if (style.transparent) ctx.clearRect(0, 0, W, H);
    else drawBackground(ctx, W, H, style, src, t, backdrop?.canvas);
    this.bgSlot = style.bg === 'picture' && !style.transparent ? { index: BG_SLOT, quad: rectQuad({ x: 0, y: 0, w: W, h: H }) } : null;

    const textStyle = textStyleOf(style);
    const tone = style.textOn ? toneOf(style, W, H, src) : null;
    const colors = paletteOf(style);
    const text = tone ? layoutText(ctx, W, H, textStyle, tone, colors[Math.min(2, colors.length - 1)], opts.textFrac, opts.textBand) : null;
    const region: Rect = text?.region ?? { x: 0, y: 0, w: W, h: H };

    if (src) {
      const layerKey = JSON.stringify([
        style.layout, src.id, W, H, region, style.fit, style.zoom, style.posX, style.posY, style.rotX, style.rotY, style.rotZ,
        style.shadow, style.radius, style.frame, getFontEpoch(),
        style.layout === 'zoom' ? [style.focusX, style.focusY] : 0,
        style.layout === 'cursor' ? [style.cursorX, style.cursorY] : 0,
        slotsOf(src, opts).map((s) => s.id),
        style.layout === 'single' && style.perSlide ? opts.tiles ?? 0 : 0,
        style.layout === 'compare' ? opts.tiles ?? 0 : 0,
        style.layout === 'bento' ? [bentoCaptions(style), opts.tiles ?? 0, src.topDark] : 0,
        ['hero', 'poster', 'series', 'dramatic', 'detail', 'compare'].includes(style.layout)
          ? [style.bleed, style.ribbonOn, style.ribbon, style.slideTitles, style.labelBefore, style.labelAfter, style.labelFont, style.arrow, style.detailFrame,
             style.textOn, style.headline, style.subline, style.badge, style.bg, style.palette, style.intensity, style.focusX, style.focusY,
             opts.tiles ?? 0, (opts.slots ?? []).map((x, i) => (opts.manual?.[i] ? x.id : 0))]
          : 0,
      ]);
      if (layerKey !== this.layerKey || !this.layer || !this.raw) {
        this.layerKey = layerKey;
        this.raw = fitCanvas(this.raw, W, H);
        this.layer = fitCanvas(this.layer, W, H);
        const l = this.layer.getContext('2d')!;
        l.setTransform(1, 0, 0, 1, 0, 0);
        l.clearRect(0, 0, W, H);
        this.cursorAt = null;
        this.slotQuads = [];
        this.buildLayer(l, W, H, region, style, src, opts, u);
      }
      ctx.drawImage(this.layer, 0, 0);
      if (style.layout === 'cursor' && this.cursorAt) drawCursor(ctx, this.cursorAt.x, this.cursorAt.y, Math.min(W, H), t);
    } else {
      this.placement = null;
      this.slotQuads = [];
      this.layerKey = '';
    }

    text?.draw(ctx);

    if (style.grain > 0 && !style.transparent) {
      ctx.save();
      const pattern = ctx.createPattern(grain(), 'repeat');
      if (pattern) {
        const s = Math.max(0.5, u * 1.15);
        pattern.setTransform(new DOMMatrix().scale(s, s));
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = (style.grain / 100) * 0.5;
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }

    if (ROUNDED_BG.has(style.bg) && !style.transparent) {
      // the whole visual has rounded corners: outside them stays transparent (PNG)
      ctx.save();
      ctx.globalCompositeOperation = 'destination-in';
      roundRectPath(ctx, 0, 0, W, H, Math.min(W, H) * 0.035);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
    }
  }

  private buildLayer(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage, opts: RenderOpts, u: number): void {
    const k = style.shadow / 100;
    const tilt = tiltOf(style);
    if (style.layout === 'compare') return this.layerCompare(l, W, H, region, style, src, opts, u);
    if (style.layout === 'hero') return this.layerHero(l, W, H, region, style, src, u);
    if (style.layout === 'poster') return this.layerPoster(l, W, H, region, style, src, opts, u);
    if (style.layout === 'series') return this.layerSeries(l, W, H, region, style, src, opts, u);
    if (style.layout === 'dramatic') return this.layerDramatic(l, W, H, region, style, src, u);
    if (style.layout === 'detail') return this.layerDetail(l, W, H, region, style, src);
    if (style.layout === 'bento') return this.layerBento(l, W, H, region, style, src, opts, u);
    const slots = slotsOf(src, opts);

    if (style.layout === 'single' && style.perSlide && opts.tiles && opts.tiles.length > 1) {
      const list = slides(region, tilesPx(opts.tiles, W, H), H);
      list.forEach((sl, i) => {
        const img = slots[i] ?? src;
        const c = this.cardFor(img, style, img.id !== src.id);
        const box = placeInSlide(sl, c.w, c.h, style);
        if (i === 0) this.placement = { W, H, region: sl.room, box, tilt, cardW: c.w, cardH: c.h };
        // each post image is self-contained: a card that bleeds is cut at its own image's edge
        l.save();
        l.beginPath();
        l.rect(sl.full.x, sl.full.y, sl.full.w, sl.full.h);
        l.clip();
        this.shadowed(l, this.warped(c, box, tilt), k, u, W, H);
        l.restore();
        this.slotQuads.push({ index: i, quad: cardQuad(box, tilt) });
      });
      if (list.length) return;
    }

    const card = this.cardFor(src, style);
    const m: CardMetrics = { ...cardMetrics(src.w, src.h, style.frame, this.warp.maxTexture), w: card.w, h: card.h };
    const box = mainPlacement(style, W, H, region, m);
    this.placement = { W, H, region, box, tilt, cardW: card.w, cardH: card.h };

    if (style.layout === 'stack') {
      // paint order: slot 2 (back), slot 1, slot 0 (front)
      stackCards(box, tilt).forEach((sc, i) => {
        const slot = 2 - i;
        const img = slots[slot] ?? src;
        const c = slot === 0 ? card : this.cardFor(img, style, img.id !== src.id);
        // a different image keeps its own shape, fitted to the front card's box
        const s = Math.min(sc.box.cw / c.w, sc.box.ch / c.h);
        const b = { ...sc.box, cw: c.w * s, ch: c.h * s };
        const raw = this.warped(c, b, sc.tilt);
        if (sc.depth > 0) {
          const r = raw.getContext('2d')!;
          r.save();
          r.globalCompositeOperation = 'source-atop';
          r.fillStyle = `rgba(14,16,24,${0.07 * sc.depth})`;
          r.fillRect(0, 0, W, H);
          r.restore();
        }
        this.shadowed(l, raw, k * (sc.depth ? 0.75 : 1), u, W, H);
        this.slotQuads.push({ index: slot, quad: cardQuad(b, sc.tilt) });
      });
      return;
    }

    this.shadowed(l, this.warped(card, box, tilt), k, u, W, H);
    this.slotQuads.push({ index: 0, quad: cardQuad(box, tilt) });
    if (style.layout === 'zoom') {
      const L = loupeGeometry(W, H, region, box, tilt, m, src.w, style.focusX, style.focusY);
      this.drawLoupe(l, L, src, style.focusX, style.focusY, Math.min(W, H));
    } else if (style.layout === 'cursor') {
      const p = projectShot(box, tilt, m, style.cursorX, style.cursorY);
      this.cursorAt = { x: p.x, y: p.y };
    }
  }

  private drawLoupe(l: CanvasRenderingContext2D, L: Loupe, src: SourceImage, fx: number, fy: number, unit: number): void {
    const line = Math.max(1.5, unit * 0.0032);
    l.save();
    // the detail on the card, and the thread to the loupe
    l.shadowColor = 'rgba(0,0,0,0.28)';
    l.shadowBlur = unit * 0.012;
    l.shadowOffsetY = unit * 0.002;
    l.strokeStyle = 'rgba(255,255,255,0.95)';
    l.lineWidth = line;
    l.beginPath();
    l.arc(L.fx, L.fy, L.spot, 0, Math.PI * 2);
    l.stroke();
    const dx = L.x - L.fx, dy = L.y - L.fy;
    const d = Math.hypot(dx, dy);
    if (d > L.r + L.spot + line * 2) {
      const ux = dx / d, uy = dy / d;
      l.beginPath();
      l.moveTo(L.fx + ux * L.spot, L.fy + uy * L.spot);
      l.lineTo(L.x - ux * L.r, L.y - uy * L.r);
      l.stroke();
    }
    l.restore();

    // body: soft drop shadow, then the magnified screenshot
    l.save();
    l.beginPath();
    l.arc(L.x, L.y, L.r, 0, Math.PI * 2);
    l.shadowColor = 'rgba(0,0,0,0.34)';
    l.shadowBlur = L.r * 0.4;
    l.shadowOffsetY = L.r * 0.1;
    l.fillStyle = src.topDark ? '#111114' : '#ffffff';
    l.fill();
    l.restore();
    l.save();
    l.beginPath();
    l.arc(L.x, L.y, L.r, 0, Math.PI * 2);
    l.clip();
    const half = L.r / L.scale;
    const sx0 = fx * src.w - half, sy0 = fy * src.h - half;
    const ix0 = Math.max(0, sx0), iy0 = Math.max(0, sy0);
    const ix1 = Math.min(src.w, sx0 + half * 2), iy1 = Math.min(src.h, sy0 + half * 2);
    if (ix1 > ix0 && iy1 > iy0) {
      l.imageSmoothingEnabled = true;
      l.imageSmoothingQuality = 'high';
      l.drawImage(src.canvas, ix0, iy0, ix1 - ix0, iy1 - iy0, L.x - L.r + (ix0 - sx0) * L.scale, L.y - L.r + (iy0 - sy0) * L.scale, (ix1 - ix0) * L.scale, (iy1 - iy0) * L.scale);
    }
    // glass: a faint highlight from the top left
    const g = l.createRadialGradient(L.x - L.r * 0.45, L.y - L.r * 0.55, 0, L.x - L.r * 0.45, L.y - L.r * 0.55, L.r * 1.1);
    g.addColorStop(0, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    l.fillStyle = g;
    l.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
    l.restore();
    // ring
    const ring = Math.max(2, L.r * 0.05);
    l.save();
    l.beginPath();
    l.arc(L.x, L.y, L.r - ring / 2, 0, Math.PI * 2);
    l.lineWidth = ring;
    l.strokeStyle = '#ffffff';
    l.stroke();
    l.beginPath();
    l.arc(L.x, L.y, L.r, 0, Math.PI * 2);
    l.lineWidth = Math.max(1, unit * 0.0012);
    l.strokeStyle = 'rgba(0,0,0,0.12)';
    l.stroke();
    l.beginPath();
    l.arc(L.x, L.y, L.r - ring, 0, Math.PI * 2);
    l.strokeStyle = 'rgba(0,0,0,0.08)';
    l.stroke();
    l.restore();
  }

  /* ------------------------------------------------------------ recipe scenes */

  private flatQuad(bx: CardBox): Quad {
    return rectQuad({ x: bx.cx - bx.cw / 2, y: bx.cy - bx.ch / 2, w: bx.cw, h: bx.ch });
  }

  /** "Fond d'écran", "Paysage": one big straight window, maybe cut by an edge. */
  private layerHero(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage, u: number): void {
    const card = this.cardFor(src, style);
    const tilt = tiltOf(style);
    const box = heroBox(W, H, card.w, card.h, style);
    this.placement = { W, H, region, box, tilt, cardW: card.w, cardH: card.h };
    this.shadowed(l, this.warped(card, box, tilt), style.shadow / 100, u, W, H);
    this.slotQuads.push({ index: 0, quad: cardQuad(box, tilt) });
  }

  /** The icon of the app: the image put in the "Icône" slot, or a detailed square of the screenshot. */
  private iconOf(src: SourceImage, opts: RenderOpts): { img: HTMLCanvasElement; crop: { x: number; y: number; w: number; h: number } } {
    const own = namedSlot(opts, ICON_SLOT);
    if (own) {
      const s = Math.min(own.w, own.h);
      return { img: own.canvas, crop: { x: (own.w - s) / 2, y: (own.h - s) / 2, w: s, h: s } };
    }
    let c = this.iconCrops.get(src.id);
    if (!c) {
      const gw = 64;
      const gh = Math.max(8, Math.min(220, Math.round((gw * src.h) / src.w)));
      const lum = sourceLum(src.canvas, gw, gh) ?? new Float32Array(gw * gh);
      const frac = Math.min(1, Math.max(0.12, 0.2 * Math.min(1, src.h / src.w)));
      const r = smartCrops(lum, gw, gh, src.w / src.h, [1], frac)[0];
      c = { x: r.x * src.w, y: r.y * src.h, w: r.w * src.w, h: r.h * src.h };
      if (this.iconCrops.size > 16) this.iconCrops.clear();
      this.iconCrops.set(src.id, c);
    }
    return { img: src.canvas, crop: c };
  }

  /** A phone-shaped part of a screenshot (a tall one is kept whole). */
  private phoneSource(img: SourceImage, which: number): SourceImage {
    if (img.h / img.w > 1.35) return img;
    const key = `${img.id}|${which}`;
    let hit = this.phoneSrcs.get(key);
    if (hit) return hit;
    const asp = 0.46;
    const gw = 64;
    const gh = Math.max(8, Math.min(220, Math.round((gw * img.h) / img.w)));
    const lum = sourceLum(img.canvas, gw, gh) ?? new Float32Array(gw * gh);
    const crops = smartCrops(lum, gw, gh, img.w / img.h, [asp, asp, asp], Math.min(1, asp / (img.w / img.h)));
    const r = crops[which % 3];
    const sw = Math.max(8, Math.round(r.w * img.w)), sh = Math.max(8, Math.round(r.h * img.h));
    const c = makeCanvas(sw, sh);
    c.getContext('2d')!.drawImage(img.canvas, r.x * img.w, r.y * img.h, sw, sh, 0, 0, sw, sh);
    hit = { ...img, id: img.id * 1000 + 500 + which, canvas: c, w: sw, h: sh, origW: sw, origH: sh, hasAlpha: false };
    if (this.phoneSrcs.size > 12) this.phoneSrcs.clear();
    this.phoneSrcs.set(key, hit);
    return hit;
  }

  /** "Affiche": icon, name, tagline and button on the left, three phones fanned on the right. */
  private layerPoster(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage, opts: RenderOpts, u: number): void {
    const unit = Math.min(W, H);
    const k = style.shadow / 100;
    const slots = slotsOf(src, opts);
    const imgs = [0, 1, 2].map((i) => this.phoneSource(slots[i] ?? src, slots[i] && slots[i] !== src ? 0 : i));
    const cards = imgs.map((im) => this.cardFor(im, style, false, 'iphone'));
    const textOn = style.textOn;
    const L = posterLayout(W, H, { w: cards[0].w, h: cards[0].h }, textOn, style, opts.textBand);
    for (const p of L.phones) {
      const c = cards[p.slot];
      const s = Math.min(p.box.cw / c.w, p.box.ch / c.h);
      const b = { ...p.box, cw: c.w * s, ch: c.h * s };
      this.shadowed(l, this.warped(c, b, { rotX: 0, rotY: 0, rotZ: 0 }), k, u, W, H);
      this.slotQuads.push({ index: p.slot, quad: this.flatQuad(b) });
      if (p.slot === 0) this.placement = { W, H, region, box: b, tilt: { rotX: 0, rotY: 0, rotZ: 0 }, cardW: c.w, cardH: c.h };
    }
    if (L.text) {
      const T = L.text;
      const pal = paletteOf(style).map(hexRgb);
      const lum = (c: number[]) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
      const darkBg = style.bg === 'poster' ? lum(pal[Math.min(1, pal.length - 1)]) < 0.42 : toneOf(style, W, H, src).dark;
      const ink2 = darkBg ? 'rgba(255,255,255,0.86)' : '#1a1206';
      const name = style.headline.trim();
      const tag = style.subline.trim();
      const cta = style.badge.trim() || 'Disponible maintenant';
      const centre = L.align === 'center';
      // sizes first (shrunk together until the block fits), then the block is centred vertically
      const measure = (f: number) => {
        const iconS = (centre ? Math.min(T.h * 0.34, T.w * 0.24) : Math.min(T.w * 0.46, T.h * 0.3)) * f;
        const nameFit = name ? fitLines(l, name, (fs) => `700 ${fs}px ${SANS_P}`, T.w, 2, unit * (centre ? 0.085 : 0.1) * f, unit * 0.03, -0.03) : { fs: 0, lines: [] };
        const tagFit = tag ? fitLines(l, tag, (fs) => `600 ${fs}px ${SANS_P}`, T.w, 2, Math.max(unit * 0.03 * f, nameFit.fs * 0.42), unit * 0.02, -0.01) : { fs: 0, lines: [] };
        const ctaH = unit * 0.075 * Math.max(0.75, f);
        const gap = unit * 0.035 * f;
        const total = iconS + gap + nameFit.lines.length * nameFit.fs * 1.02 + (tagFit.lines.length ? gap * 0.4 + tagFit.lines.length * tagFit.fs * 1.2 : 0) + gap * 1.1 + ctaH;
        return { iconS, nameFit, tagFit, ctaH, gap, total };
      };
      let f = 1;
      let M = measure(f);
      for (let i = 0; i < 6 && M.total > T.h; i++) M = measure((f *= (T.h / M.total) * 0.98));
      const { iconS, nameFit, tagFit, ctaH, gap, total } = M;
      let y = T.y + Math.max(0, (T.h - total) / 2);
      const x = centre ? T.x + T.w / 2 : T.x;
      const icon = this.iconOf(src, opts);
      const ix = centre ? x - iconS / 2 : x;
      drawIcon(l, icon.img, icon.crop, ix, y, iconS);
      this.slotQuads.push({ index: ICON_SLOT, quad: rectQuad({ x: ix, y, w: iconS, h: iconS }) });
      y += iconS + gap;
      l.save();
      l.textAlign = centre ? 'center' : 'left';
      l.textBaseline = 'alphabetic';
      l.font = `700 ${nameFit.fs}px ${SANS_P}`;
      setSpacing(l, -0.03 * nameFit.fs);
      l.fillStyle = '#ffffff';
      l.shadowColor = 'rgba(0,0,0,0.22)';
      l.shadowBlur = nameFit.fs * 0.25;
      l.shadowOffsetY = nameFit.fs * 0.05;
      for (const line of nameFit.lines) {
        l.fillText(line, x, y + nameFit.fs * 0.82);
        y += nameFit.fs * 1.02;
      }
      l.shadowColor = 'transparent';
      if (tagFit.lines.length) {
        y += gap * 0.4;
        l.font = `600 ${tagFit.fs}px ${SANS_P}`;
        setSpacing(l, -0.01 * tagFit.fs);
        l.fillStyle = ink2;
        for (const line of tagFit.lines) {
          l.fillText(line, x, y + tagFit.fs * 0.9);
          y += tagFit.fs * 1.2;
        }
      }
      setSpacing(l, 0);
      l.restore();
      y += gap * 1.1;
      drawCta(l, cta, x, y, ctaH, T.w, centre ? 'center' : 'left');
    }
    if (style.ribbonOn && style.ribbon.trim()) drawRibbon(l, style.ribbon.trim(), unit);
  }

  /** "Série": icon on the first image, then a spaced-out title and a window cut by the right edge on each image. */
  private layerSeries(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage, opts: RenderOpts, u: number): void {
    const tiles: Rect[] = (opts.tiles?.length ? opts.tiles : [{ x: 0, w: 1 }]).map((t) => ({ x: t.x * W, y: (t.y ?? 0) * H, w: t.w * W, h: (t.h ?? 1) * H }));
    const k = style.shadow / 100;
    const slots = slotsOf(src, opts);
    const tilt = tiltOf(style);
    const pal = paletteOf(style);
    const tone = toneOf(style, W, H, src);
    const ink = style.bg === 'dot-paper' ? pal[2] ?? tone.ink : tone.ink;
    const light = style.bg === 'dot-paper' ? mixCss(pal[2] ?? '#5d6b86', pal[0] ?? '#eef1f6', 0.45) : tone.muted;
    const withIcon = tiles.length > 1;
    tiles.forEach((tile, ti) => {
      if (withIcon && ti === 0) {
        const s = tile.w * 0.35;
        const icon = this.iconOf(src, opts);
        drawIcon(l, icon.img, icon.crop, tile.x + (tile.w - s) / 2, tile.y + (tile.h - s) / 2, s, 0.8);
        this.slotQuads.push({ index: ICON_SLOT, quad: rectQuad({ x: tile.x + (tile.w - s) / 2, y: tile.y + (tile.h - s) / 2, w: s, h: s }) });
        return;
      }
      const j = withIcon ? ti - 1 : ti;
      let bottom = tile.y + tile.h * 0.08;
      const title = style.textOn ? (style.slideTitles[j] ?? '').trim() : '';
      if (title) {
        const maxW = tile.w * 0.84;
        const text = title.toUpperCase();
        const fit = fitLines(l, text, (fs) => `500 ${fs}px ${MONO}`, maxW, 3, tile.w * 0.046, tile.w * 0.024, 0.16);
        const fs = fit.fs;
        l.save();
        l.font = `500 ${fs}px ${MONO}`;
        setSpacing(l, fs * 0.16);
        l.textBaseline = 'alphabetic';
        // second half of the sentence in a lighter tint
        const words = text.split(/\s+/).filter(Boolean);
        const half = Math.ceil(words.length / 2);
        let wi = 0;
        let y = tile.y + tile.h * 0.08;
        const space = l.measureText(' ').width;
        for (const line of wrapWords(l, text, maxW).slice(0, 3)) {
          const lw = l.measureText(line).width;
          let x = tile.x + (tile.w - lw) / 2;
          l.textAlign = 'left';
          for (const w of line.split(' ')) {
            l.fillStyle = wi < half ? ink : light;
            l.fillText(w, x, y + fs * 0.9);
            x += l.measureText(w).width + space;
            wi++;
          }
          y += fs * 1.35;
        }
        setSpacing(l, 0);
        l.restore();
        bottom = y;
      }
      const img = slots[j] ?? src;
      const c = this.cardFor(img, style, img.id !== src.id);
      const box = seriesWindow(tile, bottom, c.w, c.h, style);
      if (j === 0) this.placement = { W, H, region, box, tilt, cardW: c.w, cardH: c.h };
      l.save();
      l.beginPath();
      l.rect(tile.x, tile.y, tile.w, tile.h);
      l.clip();
      this.shadowed(l, this.warped(c, box, tilt), k, u, W, H);
      l.restore();
      const x0 = Math.max(tile.x, box.cx - box.cw / 2), y0 = Math.max(tile.y, box.cy - box.ch / 2);
      const x1 = Math.min(tile.x + tile.w, box.cx + box.cw / 2), y1 = Math.min(tile.y + tile.h, box.cy + box.ch / 2);
      this.slotQuads.push({ index: j, quad: rectQuad({ x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) }) });
    });
  }

  /** "Spectaculaire": strong perspective, cropped, the far side out of focus, a rim of light. */
  private layerDramatic(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage, u: number): void {
    const card = this.cardFor(src, style);
    const tilt = tiltOf(style);
    const m: CardMetrics = { ...cardMetrics(src.w, src.h, style.frame, this.warp.maxTexture), w: card.w, h: card.h };
    const box = mainPlacement(style, W, H, region, m);
    this.placement = { W, H, region, box, tilt, cardW: card.w, cardH: card.h };
    const pal = paletteOf(style);
    const unit = Math.min(W, H);
    // coloured glow behind the device
    const glowCol = hexRgb(pal[Math.min(1, pal.length - 1)]);
    const g = l.createRadialGradient(box.cx, box.cy, 0, box.cx, box.cy, Math.max(box.cw, box.ch) * 0.7);
    g.addColorStop(0, `rgba(${glowCol.join(',')},0.35)`);
    g.addColorStop(1, `rgba(${glowCol.join(',')},0)`);
    l.fillStyle = g;
    l.fillRect(0, 0, W, H);
    const raw = this.warped(card, box, tilt);
    this.shadowed(l, raw, style.shadow / 100, u, W, H);
    // depth of field: a blurred copy, faded in toward the far corner
    const map = projector(box.cx, box.cy, box.cw, box.ch, tilt);
    const corners = [map(0, 0), map(1, 0), map(1, 1), map(0, 1)];
    const near = corners.reduce((a, b) => (b.w < a.w ? b : a));
    const far = corners.reduce((a, b) => (b.w > a.w ? b : a));
    const f = 10;
    const small = makeCanvas(Math.max(8, W / f), Math.max(8, H / f));
    const sx = small.getContext('2d')!;
    sx.imageSmoothingEnabled = true;
    sx.imageSmoothingQuality = 'high';
    sx.drawImage(raw, 0, 0, small.width, small.height);
    const blur = makeCanvas(W, H);
    const bx = blur.getContext('2d')!;
    bx.imageSmoothingEnabled = true;
    bx.imageSmoothingQuality = 'high';
    bx.drawImage(small, 0, 0, W, H);
    bx.globalCompositeOperation = 'destination-in';
    const mg = bx.createLinearGradient(near.x, near.y, far.x, far.y);
    mg.addColorStop(0, 'rgba(0,0,0,0)');
    mg.addColorStop(0.45, 'rgba(0,0,0,0)');
    mg.addColorStop(0.85, 'rgba(0,0,0,0.95)');
    mg.addColorStop(1, 'rgba(0,0,0,1)');
    bx.fillStyle = mg;
    bx.fillRect(0, 0, W, H);
    l.drawImage(blur, 0, 0);
    // rim light along the near edges
    const r = (style.frame === 'iphone' ? 0.17 * card.w : style.radius * (card.w / 1000)) * (box.cw / card.w);
    const pts = projectedRoundRect(map, box.cw, box.ch, r);
    l.save();
    l.beginPath();
    pts.forEach((p, i) => (i ? l.lineTo(p.x, p.y) : l.moveTo(p.x, p.y)));
    l.closePath();
    const rg = l.createLinearGradient(near.x, near.y, far.x, far.y);
    rg.addColorStop(0, 'rgba(255,255,255,0.85)');
    rg.addColorStop(0.5, 'rgba(255,255,255,0.25)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    l.strokeStyle = rg;
    l.lineWidth = Math.max(1.5, unit * 0.003);
    l.shadowColor = `rgba(${glowCol.join(',')},0.9)`;
    l.shadowBlur = unit * 0.02;
    l.stroke();
    l.restore();
    this.slotQuads.push({ index: 0, quad: cardQuad(box, tilt) });
  }

  /** "Détail": one area magnified in a clean card, or in a thick vivid frame. */
  private layerDetail(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage): void {
    const unit = Math.min(W, H);
    const D = detailLayout(W, H, src.w, src.h, style);
    const { card, crop } = D;
    const vivid = style.detailFrame === 'vivid';
    const r = vivid ? unit * 0.022 : Math.max(4, style.radius * (unit / 1000));
    l.save();
    roundRectPath(l, card.x, card.y, card.w, card.h, r);
    if (style.shadow > 0) {
      l.shadowColor = `rgba(0,0,0,${0.25 * (style.shadow / 100)})`;
      l.shadowBlur = unit * 0.05 * (style.shadow / 100);
      l.shadowOffsetY = unit * 0.015 * (style.shadow / 100);
    }
    l.fillStyle = src.topDark ? '#111114' : '#ffffff';
    l.fill();
    l.restore();
    l.save();
    roundRectPath(l, card.x, card.y, card.w, card.h, r);
    l.clip();
    l.imageSmoothingEnabled = true;
    l.imageSmoothingQuality = 'high';
    l.drawImage(src.canvas, crop.x, crop.y, crop.w, crop.h, card.x, card.y, card.w, card.h);
    l.restore();
    if (!vivid) {
      roundRectPath(l, card.x + 0.5, card.y + 0.5, card.w - 1, card.h - 1, r);
      l.lineWidth = Math.max(1, unit * 0.0012);
      l.strokeStyle = 'rgba(0,0,0,0.11)';
      l.stroke();
    }
    const box = { cx: card.x + card.w / 2, cy: card.y + card.h / 2, cw: card.w, ch: card.h };
    this.placement = { W, H, region, box, tilt: { rotX: 0, rotY: 0, rotZ: 0 }, cardW: card.w, cardH: card.h };
    this.slotQuads.push({ index: 0, quad: rectQuad(card) });
  }

  private layerCompare(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage, opts: RenderOpts, u: number): void {
    const unit = Math.min(W, H);
    const slots = slotsOf(src, opts);
    const before = slots[1] && slots[1].id !== src.id ? slots[1] : greyCopy(src);
    const a = this.cardFor(before, style, !!slots[1] && before === slots[1]);
    const b = this.cardFor(src, style);
    // an even split (2 or 4 images): cut at the middle seam, "Avant" on one half, "Après" on the other.
    // An odd split keeps the panorama look (cards drawn across the seams, like the other scenes).
    let splitX: number | undefined;
    // the columns of the post (a grid post has 2: its images stacked in each)
    const cols = (opts.tiles ?? []).filter((t, i, all) => all.findIndex((o) => Math.abs(o.x - t.x) < 1e-6) === i).sort((p, q) => p.x - q.x);
    if (cols.length > 1 && cols.length % 2 === 0) {
      const i = cols.length / 2;
      splitX = ((cols[i - 1].x + cols[i - 1].w + cols[i].x) / 2) * W;
    }
    // big labels above the two screens ("Avant" / "Après"), when there is room side by side
    const labels = [style.labelBefore.trim(), style.labelAfter.trim()];
    const hasLabels = !!(labels[0] || labels[1]);
    const labelH = hasLabels ? unit * 0.19 : 0;
    const cut = hasLabels ? { ...region, y: region.y + labelH, h: region.h - labelH } : region;
    let P = comparePanels(cut, a, b, style, unit, splitX);
    if (!P.side) P = comparePanels(region, a, b, style, unit, splitX);
    const bigLabels = hasLabels && P.side;
    const raw = this.raw!;
    const r = raw.getContext('2d')!;
    const k = style.shadow / 100;
    const fs = Math.max(10, unit * 0.026);
    [a, b].forEach((card, i) => {
      const box = P.boxes[i];
      const s = box.cw / card.w;
      r.setTransform(1, 0, 0, 1, 0, 0);
      r.clearRect(0, 0, W, H);
      r.imageSmoothingEnabled = true;
      r.imageSmoothingQuality = 'high';
      r.drawImage(card.canvas, box.cx - box.cw / 2 - card.pad * s, box.cy - box.ch / 2 - card.pad * s, (card.w + card.pad * 2) * s, (card.h + card.pad * 2) * s);
      this.shadowed(l, raw, k, u, W, H);
    });
    const pillAt = (i: number, label: string, bg: string, ink: string) => {
      const box = P.boxes[i];
      const card = i ? b : a;
      const s = box.cw / card.w;
      const frame = !i && !!slots[1] && before === slots[1] ? frameForSlot(style.frame, before.w, before.h) : style.frame;
      const m = cardMetrics(i ? src.w : before.w, i ? src.h : before.h, frame, this.warp.maxTexture);
      const inset = Math.max(fs * 0.7, box.cw * 0.03);
      pill(l, box.cx - box.cw / 2 + inset, box.cy - box.ch / 2 + m.inner.y * s + inset, label, fs, bg, ink, box.cw - inset * 2);
    };
    if (bigLabels) {
      this.drawDuoLabels(l, W, H, style, src, P.boxes, labels, unit);
      this.placement = { W, H, region, box: P.boxes[1], tilt: { rotX: 0, rotY: 0, rotZ: 0 }, cardW: b.w, cardH: b.h };
      const flatB = (bx: CardBox) => rectQuad({ x: bx.cx - bx.cw / 2, y: bx.cy - bx.ch / 2, w: bx.cw, h: bx.ch });
      this.slotQuads = [{ index: 1, quad: flatB(P.boxes[0]) }, { index: 0, quad: flatB(P.boxes[1]) }];
      return;
    }
    pillAt(0, labels[0] || 'Avant', 'rgba(255,255,255,0.94)', '#3a3a40');
    pillAt(1, labels[1] || 'Après', '#121215', '#ffffff');
    // a small round arrow between the two
    const [p, q] = P.boxes;
    const mx = splitX ?? (P.side ? (p.cx + p.cw / 2 + q.cx - q.cw / 2) / 2 : (p.cx + q.cx) / 2);
    const my = P.side ? (p.cy + q.cy) / 2 : (p.cy + p.ch / 2 + q.cy - q.ch / 2) / 2;
    const rr = unit * 0.028;
    l.save();
    l.beginPath();
    l.arc(mx, my, rr, 0, Math.PI * 2);
    l.shadowColor = 'rgba(0,0,0,0.22)';
    l.shadowBlur = rr * 0.7;
    l.shadowOffsetY = rr * 0.12;
    l.fillStyle = '#ffffff';
    l.fill();
    l.shadowColor = 'transparent';
    l.translate(mx, my);
    if (!P.side) l.rotate(Math.PI / 2);
    l.beginPath();
    l.moveTo(-rr * 0.38, 0);
    l.lineTo(rr * 0.36, 0);
    l.moveTo(rr * 0.06, -rr * 0.3);
    l.lineTo(rr * 0.38, 0);
    l.lineTo(rr * 0.06, rr * 0.3);
    l.lineWidth = Math.max(1.5, rr * 0.13);
    l.lineCap = 'round';
    l.lineJoin = 'round';
    l.strokeStyle = '#121215';
    l.stroke();
    l.restore();
    this.placement = { W, H, region, box: P.boxes[1], tilt: { rotX: 0, rotY: 0, rotZ: 0 }, cardW: b.w, cardH: b.h };
    const flat = (bx: CardBox) => rectQuad({ x: bx.cx - bx.cw / 2, y: bx.cy - bx.ch / 2, w: bx.cw, h: bx.ch });
    this.slotQuads = [{ index: 1, quad: flat(P.boxes[0]) }, { index: 0, quad: flat(P.boxes[1]) }];
  }

  /** Big "Avant" / "Après" titles over the two screens (serif or bold) and a thin hand-drawn arrow. */
  private drawDuoLabels(l: CanvasRenderingContext2D, W: number, H: number, style: Style, src: SourceImage, boxes: [CardBox, CardBox], labels: string[], unit: number): void {
    const ink = toneOf(style, W, H, src).ink;
    const serif = style.labelFont === 'serif';
    const font = (fs: number) => (serif ? `400 ${fs}px ${SERIF}` : `700 ${fs}px ${SANS_P}`);
    const top = Math.min(boxes[0].cy - boxes[0].ch / 2, boxes[1].cy - boxes[1].ch / 2);
    const maxW = Math.min(boxes[0].cw, boxes[1].cw) * 1.05;
    let fs = unit * (serif ? 0.12 : 0.085);
    l.save();
    for (let i = 0; i < 20; i++) {
      l.font = font(fs);
      if (Math.max(...labels.map((t) => l.measureText(t).width)) <= maxW) break;
      fs *= 0.92;
    }
    l.font = font(fs);
    setSpacing(l, (serif ? -0.035 : -0.03) * fs);
    l.fillStyle = ink;
    l.textAlign = 'center';
    l.textBaseline = 'alphabetic';
    const base = top - unit * 0.045;
    const widths = labels.map((t) => l.measureText(t).width);
    labels.forEach((t, i) => t && l.fillText(t, boxes[i].cx, base));
    setSpacing(l, 0);
    l.restore();
    if (!style.arrow || !labels[0] || !labels[1]) return;
    const gap = unit * 0.03;
    let x0 = boxes[0].cx + widths[0] / 2 + gap, x1 = boxes[1].cx - widths[1] / 2 - gap;
    let y0 = base - fs * 0.45, y1 = base - fs * 0.45;
    if (x1 - x0 < unit * 0.12) {
      // labels too close: the arrow goes over them, from one to the other
      x0 = boxes[0].cx + widths[0] * 0.15;
      x1 = boxes[1].cx - widths[1] * 0.15;
      y0 = y1 = base - fs * 1.0;
    }
    drawHandArrow(l, x0, y0, x1, y1 + fs * 0.08, fs * 0.55, Math.max(1.5, unit * 0.0042), ink);
  }

  private layerBento(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage, opts: RenderOpts, u: number): void {
    const unit = Math.min(W, H);
    const cols = opts.tiles ? tilesPx(opts.tiles, W, H) : undefined;
    const cells = bentoCells(region, unit, cols, style);
    const cropCells = cells.filter((c) => c.kind === 'crop');
    const tall = src.h / src.w > 1.35;
    const key = [src.id, ...cropCells.map((c) => (c.w / c.h).toFixed(2))].join('|');
    let crops = this.crops.get(key);
    if (!crops) {
      const gw = 64;
      const gh = Math.max(8, Math.min(220, Math.round((gw * src.h) / src.w)));
      const lum = sourceLum(src.canvas, gw, gh) ?? new Float32Array(gw * gh);
      crops = smartCrops(lum, gw, gh, src.w / src.h, cropCells.map((c) => c.w / c.h), tall ? 0.78 : 0.4);
      if (this.crops.size > 16) this.crops.clear();
      this.crops.set(key, crops);
    }
    const captions = bentoCaptions(style);
    const radius = Math.max(4, unit * 0.03 * (style.radius / 16));
    const k = style.shadow / 100;
    const fs = Math.max(10, unit * 0.022);
    const paper = src.topDark ? '#141417' : '#ffffff';
    const slots = slotsOf(src, opts);
    // a cell given its own image shows the most detailed cover-crop of it
    const ownCrop = (img: SourceImage, cell: BentoCell) => {
      const ck = [img.id, (cell.w / cell.h).toFixed(2), 'own'].join('|');
      let hit = this.crops.get(ck);
      if (!hit) {
        const gw = 48;
        const gh = Math.max(8, Math.min(200, Math.round((gw * img.h) / img.w)));
        const lum = sourceLum(img.canvas, gw, gh) ?? new Float32Array(gw * gh);
        hit = smartCrops(lum, gw, gh, img.w / img.h, [cell.w / cell.h], 1);
        if (this.crops.size > 16) this.crops.clear();
        this.crops.set(ck, hit);
      }
      return hit[0];
    };
    const draw = (cell: BentoCell, index: number) => {
      const own = index > 0 && slots[index] && slots[index].id !== src.id ? slots[index] : null;
      l.save();
      roundRectPath(l, cell.x, cell.y, cell.w, cell.h, radius);
      if (k > 0) {
        l.shadowColor = `rgba(0,0,0,${0.22 * k})`;
        l.shadowBlur = (10 + 50 * k) * u;
        l.shadowOffsetY = (4 + 18 * k) * u;
      }
      l.fillStyle = paper;
      l.fill();
      l.restore();
      l.save();
      roundRectPath(l, cell.x, cell.y, cell.w, cell.h, radius);
      l.clip();
      l.imageSmoothingEnabled = true;
      l.imageSmoothingQuality = 'high';
      if (own) {
        const c = ownCrop(own, cell);
        l.drawImage(own.canvas, c.x * own.w, c.y * own.h, c.w * own.w, c.h * own.h, cell.x, cell.y, cell.w, cell.h);
      } else if (cell.kind === 'whole') {
        // the screenshot from its top-left corner (where a product says who it is), covering the cell
        const s = Math.max(cell.w / src.w, cell.h / src.h);
        l.drawImage(src.canvas, cell.x, cell.y, src.w * s, src.h * s);
      } else {
        const c = crops![cell.crop] ?? { x: 0, y: 0, w: 1, h: 1 };
        l.drawImage(src.canvas, c.x * src.w, c.y * src.h, c.w * src.w, c.h * src.h, cell.x, cell.y, cell.w, cell.h);
      }
      l.restore();
      roundRectPath(l, cell.x + 0.5, cell.y + 0.5, cell.w - 1, cell.h - 1, radius);
      l.lineWidth = Math.max(1, unit * 0.0012);
      l.strokeStyle = src.topDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
      l.stroke();
      const cap = cell.kind === 'crop' ? captions[cell.crop] : undefined;
      if (cap) {
        const inset = Math.max(fs * 0.7, Math.min(cell.w, cell.h) * 0.05);
        pill(l, cell.x + inset, cell.y + cell.h - inset - fs * 2.05, cap, fs, 'rgba(18,18,21,0.86)', '#ffffff', cell.w - inset * 2);
      }
    };
    cells.forEach(draw);
    this.slotQuads = cells.map((c, index) => ({ index, quad: rectQuad(c) }));
    const whole = cells.find((c) => c.kind === 'whole') ?? cells[0];
    this.placement = {
      W, H, region,
      box: { cx: whole.x + whole.w / 2, cy: whole.y + whole.h / 2, cw: whole.w, ch: whole.h },
      tilt: { rotX: 0, rotY: 0, rotZ: 0 },
      cardW: src.w,
      cardH: src.h,
    };
  }
}

