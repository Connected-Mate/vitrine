import type { Style } from '../core/state';
import type { Rect } from '../core/formats';
import { sourceLum } from '../scenes/canvas';
import { drawBackground, getFontEpoch, paletteOf, toneOf, type Tone } from './backgrounds';
import { buildCard, greyCopy, type Card, type SourceImage } from './card';
import {
  ARROW, bentoCells, cardMetrics, comparePanels, loupeGeometry, placeCard, projectShot, cardToScreenUv,
  smartCrops, stackCards, unprojector, type BentoCell, type CardBox, type CardMetrics, type Loupe,
} from './geometry';
import { layoutText } from './text';
import { fitCanvas, makeCanvas, roundRectPath, seeded } from './util';
import { projector, Warp, type Tilt } from './warp';

export { placeCard, type CardBox } from './geometry';

export interface RenderOpts {
  /** Split posts: width share of the first image, which holds the headline. */
  textFrac?: number;
  /** Split posts: each image's place in the whole visual, in 0..1 of its width (bento cells follow them). */
  tiles?: { x: number; w: number }[];
  /** "Avant / Après": the "Avant" image. Without it, the capture itself in grey. */
  second?: SourceImage;
  /** "Pile": up to two more images for the cards behind. Without them, copies of the capture. */
  extra?: SourceImage[];
}

/** Render options that follow from a composition (split posts keep their text in image 1). */
export function renderOptsFor(comp: { W: number; tiles: { x?: number; w: number }[] }): RenderOpts {
  if (comp.tiles.length <= 1) return {};
  let x = 0;
  const tiles = comp.tiles.map((t) => {
    const r = { x: (t.x ?? x) / comp.W, w: t.w / comp.W };
    x = (t.x ?? x) + t.w;
    return r;
  });
  return { textFrac: comp.tiles[0].w / comp.W, tiles };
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

let measureCtx: CanvasRenderingContext2D | null = null;
const DUMMY_TONE: Tone = { dark: false, paper: [255, 255, 255], ink: '#000', muted: '#000' };

/** Space left for the capture once the text has its place (same as the renderer's). */
export function regionFor(style: Style, W: number, H: number, opts: RenderOpts = {}): Rect {
  const full = { x: 0, y: 0, w: W, h: H };
  if (!style.textOn || typeof document === 'undefined') return full;
  measureCtx ??= makeCanvas(4, 4).getContext('2d');
  if (!measureCtx) return full;
  return layoutText(measureCtx, W, H, textStyleOf(style), DUMMY_TONE, '#000', opts.textFrac)?.region ?? full;
}

/**
 * Where the draggable points of the active scene are, in visual pixels
 * (W x H = the whole visual). Follows the card's 3D tilt exactly.
 */
export function scenePoints(style: Style, W: number, H: number, src: Pick<SourceImage, 'w' | 'h'> | null, opts: RenderOpts = {}, region?: Rect): ScenePoint[] {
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

  /** Where the main card was placed by the last render (null when there was no capture). */
  get lastPlacement(): Placement | null {
    return this.placement;
  }

  get usesWebGL(): boolean {
    return this.warp.webgl;
  }

  private cardFor(src: SourceImage, style: Style): Card {
    const key = [src.id, style.frame, style.frame === 'iphone' ? 0 : style.radius, getFontEpoch()].join('|');
    let card = this.cards.get(key);
    if (!card) {
      if (this.cards.size > 8) this.cards.clear();
      card = buildCard(src, style.frame, style.radius, this.warp.maxTexture);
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
    if (style.transparent) ctx.clearRect(0, 0, W, H);
    else drawBackground(ctx, W, H, style, src, t);

    const textStyle = textStyleOf(style);
    const tone = style.textOn ? toneOf(style, W, H, src) : null;
    const colors = paletteOf(style);
    const text = tone ? layoutText(ctx, W, H, textStyle, tone, colors[Math.min(2, colors.length - 1)], opts.textFrac) : null;
    const region: Rect = text?.region ?? { x: 0, y: 0, w: W, h: H };

    if (src) {
      const layerKey = JSON.stringify([
        style.layout, src.id, W, H, region, style.fit, style.zoom, style.posX, style.posY, style.rotX, style.rotY, style.rotZ,
        style.shadow, style.radius, style.frame, getFontEpoch(),
        style.layout === 'zoom' ? [style.focusX, style.focusY] : 0,
        style.layout === 'cursor' ? [style.cursorX, style.cursorY] : 0,
        style.layout === 'compare' ? [opts.second?.id ?? 0, opts.tiles ?? 0] : 0,
        style.layout === 'stack' ? (opts.extra ?? []).map((e) => e.id) : 0,
        style.layout === 'bento' ? [bentoCaptions(style), opts.tiles ?? 0, src.topDark] : 0,
      ]);
      if (layerKey !== this.layerKey || !this.layer || !this.raw) {
        this.layerKey = layerKey;
        this.raw = fitCanvas(this.raw, W, H);
        this.layer = fitCanvas(this.layer, W, H);
        const l = this.layer.getContext('2d')!;
        l.setTransform(1, 0, 0, 1, 0, 0);
        l.clearRect(0, 0, W, H);
        this.cursorAt = null;
        this.buildLayer(l, W, H, region, style, src, opts, u);
      }
      ctx.drawImage(this.layer, 0, 0);
      if (style.layout === 'cursor' && this.cursorAt) drawCursor(ctx, this.cursorAt.x, this.cursorAt.y, Math.min(W, H), t);
    } else {
      this.placement = null;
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
  }

  private buildLayer(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage, opts: RenderOpts, u: number): void {
    const k = style.shadow / 100;
    const tilt = tiltOf(style);
    if (style.layout === 'compare') return this.layerCompare(l, W, H, region, style, src, opts, u);
    if (style.layout === 'bento') return this.layerBento(l, W, H, region, style, src, opts, u);

    const card = this.cardFor(src, style);
    const m: CardMetrics = { ...cardMetrics(src.w, src.h, style.frame, this.warp.maxTexture), w: card.w, h: card.h };
    const box = mainPlacement(style, W, H, region, m);
    this.placement = { W, H, region, box, tilt, cardW: card.w, cardH: card.h };

    if (style.layout === 'stack') {
      const imgs = [opts.extra?.[1] ?? opts.extra?.[0] ?? src, opts.extra?.[0] ?? src, src];
      stackCards(box, tilt).forEach((sc, i) => {
        const c = i === 2 ? card : this.cardFor(imgs[i], style);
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
      });
      return;
    }

    this.shadowed(l, this.warped(card, box, tilt), k, u, W, H);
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

  private layerCompare(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage, opts: RenderOpts, u: number): void {
    const unit = Math.min(W, H);
    const before = opts.second ?? greyCopy(src);
    const a = this.cardFor(before, style);
    const b = this.cardFor(src, style);
    // an even split (2 or 4 images): cut at the middle seam, "Avant" on one half, "Après" on the other.
    // An odd split keeps the panorama look (cards drawn across the seams, like the other scenes).
    let splitX: number | undefined;
    const tiles = opts.tiles;
    if (tiles && tiles.length > 1 && tiles.length % 2 === 0) {
      const i = tiles.length / 2;
      splitX = ((tiles[i - 1].x + tiles[i - 1].w + tiles[i].x) / 2) * W;
    }
    const P = comparePanels(region, a, b, style, unit, splitX);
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
      const m = cardMetrics(i ? src.w : before.w, i ? src.h : before.h, style.frame, this.warp.maxTexture);
      const inset = Math.max(fs * 0.7, box.cw * 0.03);
      pill(l, box.cx - box.cw / 2 + inset, box.cy - box.ch / 2 + m.inner.y * s + inset, label, fs, bg, ink, box.cw - inset * 2);
    };
    pillAt(0, 'Avant', 'rgba(255,255,255,0.94)', '#3a3a40');
    pillAt(1, 'Après', '#121215', '#ffffff');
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
  }

  private layerBento(l: CanvasRenderingContext2D, W: number, H: number, region: Rect, style: Style, src: SourceImage, opts: RenderOpts, u: number): void {
    const unit = Math.min(W, H);
    const cols = opts.tiles?.map((t) => ({ x: t.x * W, w: t.w * W }));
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
    const draw = (cell: BentoCell) => {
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
      if (cell.kind === 'whole') {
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

