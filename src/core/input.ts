import { MAX_SOURCE_SIDE, SMALL_IMAGE_SIDE, sourceFromDrawable, type SourceImage } from '../render/card';

export interface LoadResult {
  src: SourceImage;
  /** Plain-French notes to show the user (downscaled, small, transparent…). */
  notes: string[];
}

export class InputError extends Error {}

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp|heic|heif)$/i;

/** Is this file something we can try to read as a picture? */
export function looksLikeImage(file: { type: string; name: string }): boolean {
  if (file.type) return file.type.startsWith('image/') && file.type !== 'image/svg+xml';
  return IMAGE_EXT.test(file.name);
}

async function decode(file: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file);
      return { img: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall back to <img>, which knows a few more formats on Safari */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new InputError('Impossible de lire cette image. Essaie une capture en PNG ou en JPG.');
  }
}

/** Read a dropped, pasted or picked file into a working source image. */
export async function loadImageFile(file: File): Promise<LoadResult> {
  if (!looksLikeImage(file)) {
    const what = file.name ? `« ${file.name} » n’est pas une image.` : 'Ce fichier n’est pas une image.';
    throw new InputError(`${what} Dépose une capture d’écran en PNG, JPG ou WebP.`);
  }
  if (file.size > 80 * 1024 * 1024) throw new InputError('Ce fichier est trop lourd (plus de 80 Mo). Réduis la capture et réessaie.');
  const { img, w, h, close } = await decode(file);
  try {
    if (!w || !h) throw new InputError('Cette image est vide.');
    const src = sourceFromDrawable(img, w, h, file.name || 'capture');
    const notes: string[] = [];
    if (Math.max(w, h) > MAX_SOURCE_SIDE) notes.push(`Grande image (${w}×${h}) : réduite à ${src.w}×${src.h} pour rester fluide.`);
    if (Math.max(w, h) < SMALL_IMAGE_SIDE) notes.push(`Petite image (${w}×${h}) : elle risque d’être floue une fois agrandie.`);
    return { src, notes };
  } finally {
    close();
  }
}

/** The first image file in a clipboard or drop payload. */
export function firstFile(list: FileList | DataTransferItemList | null | undefined): File | null {
  if (!list) return null;
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (it instanceof File) return it;
    const item = it as DataTransferItem;
    if (item.kind === 'file') {
      const f = item.getAsFile();
      if (f) return f;
    }
  }
  return null;
}
