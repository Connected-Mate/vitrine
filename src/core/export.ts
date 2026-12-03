import { zipSync } from 'fflate';
import { composition, exportFileNames, type Format } from './formats';
import type { ExportType, Style } from './state';
import type { SourceImage } from '../render/card';
import { renderOptsFor, type Renderer } from '../render/renderer';
import { makeCanvas } from '../render/util';

export interface ExportedFile {
  name: string;
  blob: Blob;
}

function toBlob(canvas: HTMLCanvasElement, type: ExportType): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('export'))),
      type === 'png' ? 'image/png' : 'image/jpeg',
      type === 'png' ? undefined : 0.93,
    );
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
): Promise<ExportedFile[]> {
  const comp = composition(format, compensate);
  const full = makeCanvas(comp.W, comp.H);
  renderer.render(full, style, src, t, renderOptsFor(comp));
  const names = exportFileNames(format, type);
  if (comp.tiles.length === 1) return [{ name: names[0], blob: await toBlob(full, type) }];
  const out: ExportedFile[] = [];
  for (let i = 0; i < comp.tiles.length; i++) {
    const r = comp.tiles[i];
    const tile = makeCanvas(r.w, r.h);
    tile.getContext('2d')!.drawImage(full, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    out.push({ name: names[i], blob: await toBlob(tile, type) });
  }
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
