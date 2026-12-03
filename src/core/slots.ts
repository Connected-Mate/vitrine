/**
 * Image slots: scenes and formats that show several screenshots (Avant / Après,
 * Pile, Bento, one capture per carousel slide…) have one slot per screenshot.
 *
 * Slot 1 (index 0) is always the selected image of the Images list. The other
 * slots hold an image the user put there (dropped, picked, pasted), or by default
 * the next images of the list in order, wrapping around; with a single image,
 * every slot shows it.
 */

/** Longest slot list kept in settings. */
export const MAX_SLOTS = 8;

/** Named slots, filled only by hand: the background picture ("Fond") and the app icon ("Icône"). */
export const BG_SLOT = 6;
export const ICON_SLOT = 7;

/** Name shown for a named slot, null for the numbered ones. */
export function slotLabel(index: number): string | null {
  return index === BG_SLOT ? 'Fond' : index === ICON_SLOT ? 'Icône' : null;
}

/** Image key shown in each of the `n` slots. `chosen[i]` = key the user put in slot i ('' = automatic). */
export function resolveSlots(listKeys: readonly string[], selectedKey: string, chosen: readonly string[], n: number): string[] {
  const count = Math.max(1, Math.min(MAX_SLOTS, Math.floor(n)));
  if (!listKeys.length) return Array.from({ length: count }, () => selectedKey);
  const start = Math.max(0, listKeys.indexOf(selectedKey));
  const main = listKeys[start];
  const out: string[] = [main];
  // automatic order: the images after the selected one, skipping those placed by hand
  const placed = new Set(chosen.slice(1, count).filter((k) => k && listKeys.includes(k)));
  const auto = listKeys.slice(start + 1).concat(listKeys.slice(0, start)).filter((k) => !placed.has(k));
  let a = 0;
  for (let i = 1; i < count; i++) {
    const want = chosen[i];
    if (want && listKeys.includes(want)) out.push(want);
    else out.push(auto[a++] ?? main);
  }
  return out;
}

/** Put `key` in slot `index`, keeping the list short and clean. */
export function setSlot(chosen: readonly string[], index: number, key: string): string[] {
  if (index < 1 || index >= MAX_SLOTS) return [...chosen];
  const out = Array.from({ length: Math.max(chosen.length, index + 1) }, (_, i) => chosen[i] ?? '');
  out[index] = key;
  out[0] = '';
  while (out.length > 1 && !out[out.length - 1]) out.pop();
  return out;
}

/** Forget images that left the list. */
export function pruneSlots(chosen: readonly string[], listKeys: readonly string[]): string[] {
  const out = chosen.map((k) => (k && listKeys.includes(k) ? k : ''));
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

/** Slot numbers (1-based) where each image appears, for the badges of the Images list. */
export function slotsByImage(resolved: readonly string[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  resolved.forEach((k, i) => (out[k] ??= []).push(i + 1));
  return out;
}

/** Is a point inside a convex or concave polygon (even-odd rule)? */
export function inPolygon(x: number, y: number, poly: readonly { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1e-9) + a.x) inside = !inside;
  }
  return inside;
}

export interface SlotShape {
  index: number;
  quad: { x: number; y: number }[];
}

/** The slot under a point: the last painted one wins (slots are given back to front). */
export function slotAt(slots: readonly SlotShape[], x: number, y: number): number | null {
  for (let i = slots.length - 1; i >= 0; i--) if (inPolygon(x, y, slots[i].quad)) return slots[i].index;
  return null;
}

/**
 * Slot indices in the order people read them, used for every number shown
 * ("Image 1", "Image 2", badges): top to bottom, then left to right. In a
 * stack the front (main) image comes first, then the others in reading order.
 */
export function readingOrder(slots: readonly SlotShape[], mainFirst = false): number[] {
  const c = slots.map((s) => {
    const xs = s.quad.map((q) => q.x);
    const ys = s.quad.map((q) => q.y);
    return { index: s.index, left: Math.min(...xs), top: Math.min(...ys), bottom: Math.max(...ys), h: Math.max(...ys) - Math.min(...ys) };
  });
  // one above the other (barely overlapping) → the top one first; side by side → the left one first
  const sorted = [...c]
    .sort((a, b) => {
      const tol = Math.min(a.h, b.h) * 0.15;
      if (a.bottom <= b.top + tol) return -1;
      if (b.bottom <= a.top + tol) return 1;
      return a.left - b.left || a.top - b.top;
    })
    .map((s) => s.index);
  if (!mainFirst || !sorted.includes(0)) return sorted;
  return [0, ...sorted.filter((i) => i !== 0)];
}

/** Number shown for a slot (1-based), from the reading order. */
export function slotNumber(order: readonly number[], index: number): number {
  const at = order.indexOf(index);
  return at < 0 ? index + 1 : at + 1;
}
