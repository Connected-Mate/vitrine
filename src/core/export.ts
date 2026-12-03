import { zipSync } from 'fflate';
import { composition, exportFileNames, type Composition, type Format } from './formats';
import type { ExportType, Style } from './state';
import type { SourceImage } from '../render/card';
import { renderOptsFor, type Renderer, type RenderOpts } from '../render/renderer';
import { makeCanvas } from '../render/util';
import { paletteOf } from '../render/backgrounds';
import { pictureReady } from '../scenes';

/** A picture background is a file: wait until it is loaded, so no export shows its placeholder. */
async function assetsReady(style: Style): Promise<void> {
  if (style.bg === 'picture' && !style.transparent) await pictureReady(paletteOf(style));
}

export interface ExportedFile {
  name: string;
  blob: Blob;
}

/** Export size multiplier: 1 = the network's size, 2 = twice as many pixels for a crisper picture. */
export type ExportScale = 1 | 2;

/** A composition scaled by `k` (every rectangle rounded to whole pixels). */
export function scaleComposition(comp: Composition, k: number): Composition {
  if (k === 1) return comp;
  const r = (v: number) => Math.round(v * k);
  return { W: r(comp.W), H: r(comp.H), gap: r(comp.gap), tiles: comp.tiles.map((t) => ({ x: r(t.x), y: r(t.y), w: r(t.w), h: r(t.h) })) };
}

/** x-single.png → x-single@2x.png */
export function scaledName(name: string, k: number): string {
  return k === 1 ? name : name.replace(/(\.[a-z]+)$/i, `@${k}x$1`);
}

function toBlob(source: HTMLCanvasElement, type: ExportType): Promise<Blob> {
  // JPG has no transparency: put transparent pixels on white instead of black
  let canvas = source;
  if (type === 'jpg') {
    canvas = makeCanvas(source.width, source.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0);
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('export'))),
      type === 'png' ? 'image/png' : 'image/jpeg',
      type === 'png' ? undefined : 0.93,
    );
  });
}

/** Render one format at its exact pixel size and cut it into its images (canvases, in post order). */
function renderTiles(renderer: Renderer, format: Format, style: Style, src: SourceImage, t: number, compensate: boolean, scale: ExportScale, extra: RenderOpts): HTMLCanvasElement[] {
  const comp = scaleComposition(composition(format, compensate), scale);
  const full = makeCanvas(comp.W, comp.H);
  renderer.render(full, style, src, t, { ...renderOptsFor(comp), ...extra });
  if (comp.tiles.length === 1) return [full];
  return comp.tiles.map((r) => {
    const tile = makeCanvas(r.w, r.h);
    tile.getContext('2d')!.drawImage(full, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    return tile;
  });
}

/** Render one format at its exact pixel size and return its image(s) in post order. */
export async function renderFormat(
  renderer: Renderer,
  format: Format,
  style: Style,
  src: SourceImage,
  t: number,
  compensate: boolean,
  type: ExportType,
  scale: ExportScale = 1,
  extra: RenderOpts = {},
): Promise<ExportedFile[]> {
  await assetsReady(style);
  const tiles = renderTiles(renderer, format, style, src, t, compensate, scale, extra);
  const names = exportFileNames(format, type).map((n) => scaledName(n, scale));
  const out: ExportedFile[] = [];
  for (let i = 0; i < tiles.length; i++) out.push({ name: names[i], blob: await toBlob(tiles[i], type) });
  return out;
}

/**
 * Every image of a format as PNG, exactly as exported (same pixels and size as the
 * downloaded PNG files): for the clipboard, which holds one image at a time, and for
 * dragging an image out of the page.
 */
export async function renderSlidesPng(
  renderer: Renderer,
  format: Format,
  style: Style,
  src: SourceImage,
  t: number,
  compensate: boolean,
  scale: ExportScale = 1,
  extra: RenderOpts = {},
): Promise<(ExportedFile & { w: number; h: number })[]> {
  await assetsReady(style);
  const tiles = renderTiles(renderer, format, style, src, t, compensate, scale, extra);
  const names = exportFileNames(format, 'png').map((n) => scaledName(n, scale));
  const out: (ExportedFile & { w: number; h: number })[] = [];
  for (let i = 0; i < tiles.length; i++) out.push({ name: names[i], blob: await toBlob(tiles[i], 'png'), w: tiles[i].width, h: tiles[i].height });
  return out;
}

export async function zipFiles(files: ExportedFile[], extraText?: { name: string; text: string }): Promise<Blob> {
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.name] = new Uint8Array(await f.blob.arrayBuffer());
  if (extraText) entries[extraText.name] = new TextEncoder().encode(extraText.text);
  // images are already compressed: store them as they are
  const zipped = zipSync(entries, { level: 0 });
  return new Blob([zipped as BlobPart], { type: 'application/zip' });
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
