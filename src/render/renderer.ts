import { PALETTE_BY_ID, PALETTES, type Style } from '../core/state';
import type { Rect } from '../core/formats';
import { drawBackground, getFontEpoch, newBgCache, toneOf, type BgCache } from './backgrounds';
import { buildCard, type Card, type SourceImage } from './card';
import { layoutText } from './text';
import { fitCanvas, makeCanvas, seeded } from './util';
import { projector, Warp } from './warp';

export interface RenderOpts {
  /** Split posts: width share of the first image, which holds the headline. */
  textFrac?: number;
}

/** Render options that follow from a composition (split posts keep their text in image 1). */
export function renderOptsFor(comp: { W: number; tiles: { w: number }[] }): RenderOpts {
  return comp.tiles.length > 1 ? { textFrac: comp.tiles[0].w / comp.W } : {};
}

export interface CardBox {
  cx: number;
  cy: number;
  cw: number;
  ch: number;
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

/**
 * The one renderer. The preview and every export go through `render`, only the
 * size of the output canvas changes.
 */
export class Renderer {
  private warp = new Warp();
  private card: Card | null = null;
  private cardKey = '';
  private raw: HTMLCanvasElement | null = null;
  private layer: HTMLCanvasElement | null = null;
  private layerKey = '';
  private bgCache: BgCache = newBgCache();

  get usesWebGL(): boolean {
    return this.warp.webgl;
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
    const pal = PALETTE_BY_ID[style.palette] ?? PALETTES[0];
    const tone = toneOf(style, pal);

    drawBackground({ ctx, W, H, u, t, style, pal, src, cache: this.bgCache });

    const text = layoutText(ctx, W, H, style, tone, pal.colors[Math.min(2, pal.colors.length - 1)], opts.textFrac);
    const region: Rect = text?.region ?? { x: 0, y: 0, w: W, h: H };

    if (src) {
      const cardKey = [src.id, style.frame, style.frame === 'iphone' ? 0 : style.radius, getFontEpoch()].join('|');
      if (cardKey !== this.cardKey || !this.card) {
        this.card = buildCard(src, style.frame, style.radius, this.warp.maxTexture);
        this.cardKey = cardKey;
        this.warp.setTexture(this.card.canvas);
        this.layerKey = '';
      }
      const card = this.card;
      const box = placeCard(W, H, region, card.w, card.h, style);
      const layerKey = [cardKey, W, H, box.cx, box.cy, box.cw, box.ch, style.rotX, style.rotY, style.rotZ, style.shadow].join('|');
      if (layerKey !== this.layerKey || !this.layer || !this.raw) {
        this.layerKey = layerKey;
        this.raw = fitCanvas(this.raw, W, H);
        this.layer = fitCanvas(this.layer, W, H);
        // the texture carries a transparent margin: stretch the quad so the card itself keeps its size
        const fx = (card.w + card.pad * 2) / card.w;
        const fy = (card.h + card.pad * 2) / card.h;
        this.warp.draw(this.raw, projector(box.cx, box.cy, box.cw * fx, box.ch * fy, style));
        const l = this.layer.getContext('2d')!;
        l.setTransform(1, 0, 0, 1, 0, 0);
        l.clearRect(0, 0, W, H);
        const k = style.shadow / 100;
        if (k > 0) {
          // shadows only: the card is drawn far off-canvas and its shadow is offset back into place
          const far = W + H + 2000;
          l.save();
          l.shadowColor = `rgba(0,0,0,${0.36 * k})`;
          l.shadowBlur = (36 + 120 * k) * u;
          l.shadowOffsetX = far;
          l.shadowOffsetY = (16 + 56 * k) * u;
          l.drawImage(this.raw, -far, 0);
          l.shadowColor = `rgba(0,0,0,${0.2 * k})`;
          l.shadowBlur = (6 + 14 * k) * u;
          l.shadowOffsetY = (3 + 7 * k) * u;
          l.drawImage(this.raw, -far, 0);
          l.restore();
        }
        l.drawImage(this.raw, 0, 0);
      }
      ctx.drawImage(this.layer, 0, 0);
    }

    text?.draw(ctx);

    if (style.grain > 0) {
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
}
