import { composition, exportFileNames, type Format } from '../core/formats';
import type { ExportType, Persisted, Style } from '../core/state';
import { download, renderFormat, zipFiles } from '../core/export';
import { loadImageFile, InputError } from '../core/input';
import type { SourceImage } from '../render/card';
import { Renderer } from '../render/renderer';
import { makeCanvas } from '../render/util';
import { ToolError } from './validate';
import type { AgentHost, RenderedFile } from './tools';

/** What the app hands to the agent layer (read on every call, so always current). */
export interface AppLink {
  state: Persisted;
  setState: (fn: (p: Persisted) => Persisted) => void;
  image: { key: string; name: string; src: SourceImage };
  openFiles: (files: File[], mode: 'replace' | 'add') => Promise<void>;
}

/** Background time used for agent renders: same still frame as the first preview. */
const STILL_T = 2.4;

function toBlob(c: HTMLCanvasElement, type: ExportType): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('render'))), type === 'png' ? 'image/png' : 'image/jpeg', type === 'png' ? undefined : 0.93),
  );
}

async function shrink(blob: Blob, maxWidth: number, type: ExportType): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(blob);
  try {
    const s = Math.min(1, maxWidth / bmp.width);
    const w = Math.max(1, Math.round(bmp.width * s));
    const h = Math.max(1, Math.round(bmp.height * s));
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, w, h);
    return { blob: await toBlob(c, type), width: w, height: h };
  } finally {
    bmp.close();
  }
}

/**
 * Build the host the tools talk to. `link()` returns the app's latest props; state
 * changes are mirrored into `shadow` right away so a tool called just after another
 * sees its effect before React re-renders.
 */
export function createHost(link: () => AppLink): AgentHost & { sync(state: Persisted): void } {
  let shadow: Persisted | null = null;
  let lastProps: Persisted | null = null;
  const renderer = new Renderer();

  const waitFor = async (ok: () => boolean, ms: number) => {
    const end = Date.now() + ms;
    while (!ok()) {
      if (Date.now() > end) return false;
      await new Promise((r) => setTimeout(r, 30));
    }
    return true;
  };

  return {
    sync(state) {
      if (state !== lastProps) {
        lastProps = state;
        shadow = state;
      }
    },
    getState() {
      return shadow ?? link().state;
    },
    setState(fn) {
      shadow = fn(shadow ?? link().state);
      link().setState(fn);
    },
    getImage() {
      const { image } = link();
      return { name: image.name, width: image.src.origW, height: image.src.origH, isSample: image.key === 'exemple' };
    },
    async loadImage(file) {
      // decode once here to give the agent a precise error, then use the app's own path (as a paste)
      let r;
      try {
        r = await loadImageFile(file);
      } catch (e) {
        if (e instanceof InputError) throw new ToolError(e.message, 'could not read this image (PNG, JPG or WebP expected)', 'bad_image');
        throw e;
      }
      const before = link().image.src.id;
      await link().openFiles([file], 'replace');
      const swapped = await waitFor(() => link().image.src.id !== before, 4000);
      if (!swapped) throw new ToolError('l’image n’a pas pu être affichée', 'the image could not be shown', 'load_failed');
      // let the state of the new image (proposed formats, phone frame) reach the shadow copy
      shadow = null;
      await waitFor(() => link().state === lastProps, 500);
      return { width: r.src.origW, height: r.src.origH, notes: r.notes };
    },
    async renderFormat(format: Format, style: Style, compensate: boolean, type: ExportType, maxWidth?: number): Promise<RenderedFile[]> {
      const files = await renderFormat(renderer, format, style, link().image.src, STILL_T, compensate, type);
      const tiles = composition(format, compensate).tiles;
      const names = exportFileNames(format, type);
      const out: RenderedFile[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (maxWidth && maxWidth < tiles[i].w) {
          const s = await shrink(f.blob, maxWidth, type);
          out.push({ name: names[i].replace(/(\.\w+)$/, `_apercu$1`), ...s });
        } else out.push({ name: f.name, blob: f.blob, width: tiles[i].w, height: tiles[i].h });
      }
      return out;
    },
    download,
    zip: (files, extra) => zipFiles(files, extra),
  };
}
