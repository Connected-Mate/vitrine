/**
 * Reading an image from the system clipboard (the "Coller" button and the
 * "an image is in your clipboard" suggestion). ⌘V itself goes through the
 * paste event, which needs no permission.
 */

export class ClipboardError extends Error {
  constructor(
    message: string,
    readonly kind: 'denied' | 'unsupported' | 'empty',
  ) {
    super(message);
  }
}

export const CLIPBOARD_MSG = {
  unsupported: 'Ce navigateur ne laisse pas lire le presse-papier : fais ⌘V à la place.',
  denied: 'Le navigateur a refusé l’accès au presse-papier. Fais ⌘V, ou autorise le presse-papier dans les réglages du site.',
  empty: 'Pas d’image dans le presse-papier : copie d’abord une capture (⌘⇧4 puis Contrôle pour la copier).',
} as const;

/** Is reading the clipboard already allowed, without asking? (Chrome / Edge only; Safari and Firefox say no.) */
export async function clipboardReadGranted(): Promise<boolean> {
  try {
    if (!navigator.permissions?.query) return false;
    const st = await navigator.permissions.query({ name: 'clipboard-read' as PermissionName });
    return st.state === 'granted';
  } catch {
    return false;
  }
}

/** Pick the image out of clipboard items, preferring PNG. */
export async function imageFromItems(items: readonly ClipboardItem[]): Promise<File | null> {
  for (const item of items) {
    const type = item.types.find((t) => t === 'image/png') ?? item.types.find((t) => t.startsWith('image/') && t !== 'image/svg+xml');
    if (!type) continue;
    const blob = await item.getType(type);
    const ext = type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'png';
    return new File([blob], `image.${ext}`, { type });
  }
  return null;
}

/** Read the image in the clipboard. Throws a ClipboardError with a French message. */
export async function readClipboardImage(): Promise<File> {
  if (!navigator.clipboard?.read) throw new ClipboardError(CLIPBOARD_MSG.unsupported, 'unsupported');
  let items: ClipboardItems;
  try {
    items = await navigator.clipboard.read();
  } catch (e) {
    const name = (e as { name?: string })?.name;
    // an empty clipboard also lands here in some browsers
    if (name === 'DataError') throw new ClipboardError(CLIPBOARD_MSG.empty, 'empty');
    throw new ClipboardError(CLIPBOARD_MSG.denied, 'denied');
  }
  const file = await imageFromItems(items);
  if (!file) throw new ClipboardError(CLIPBOARD_MSG.empty, 'empty');
  return file;
}

/** A cheap fingerprint, so the same clipboard image is offered only once. */
export async function fingerprint(file: Blob): Promise<string> {
  const head = new Uint8Array(await file.slice(Math.max(0, file.size - 64)).arrayBuffer());
  let h = 2166136261;
  for (const b of head) h = Math.imul(h ^ b, 16777619);
  return `${file.type}:${file.size}:${(h >>> 0).toString(36)}`;
}

/** Pixel size of an image blob, or null when it cannot be decoded. */
export async function imageSize(file: Blob): Promise<{ w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const s = { w: bmp.width, h: bmp.height };
    bmp.close();
    return s;
  } catch {
    return null;
  }
}
