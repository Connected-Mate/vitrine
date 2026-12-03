import { MAX_SLOTS, pruneSlots, resolveSlots, setSlot } from './slots';

/**
 * Adding images never silently loses one: a new image goes to the Images list,
 * then into an empty slot of the visual (one showing the example, or a repeat of
 * another image). Only when every slot already shows its own image does the new
 * one take slot 1, and the previous image stays in the list.
 */

/** Slots from this index on are named ones (background picture, app icon), filled only by hand. */
export const FIRST_NAMED_SLOT = 6;

/** Key of the built-in example image. */
export const EXAMPLE_KEY = 'exemple';

export interface AddInput {
  /** Keys of the Images list, before the add. */
  listKeys: readonly string[];
  selectedKey: string;
  /** Slots placed by hand (see Persisted.slots). */
  chosen: readonly string[];
  /** Slot indices of the visual in reading order (their count is the number of slots). */
  order: readonly number[];
  /** Keys of the new images, in order. */
  newKeys: readonly string[];
  /** Put the first new image in this slot (dropped on it, picked or pasted from its menu). */
  target?: number;
}

export interface AddPlan {
  listKeys: string[];
  selectedKey: string;
  chosen: string[];
  /** Where each new image went: slot index, or null when it only joined the list. */
  placed: { key: string; index: number | null }[];
  /** Slot index whose real image was replaced by a new one (it stays in the list), or null. */
  replaced: number | null;
}

/** Plan of an add: new list, selection and slots. Pure. */
export function planAdd(inp: AddInput): AddPlan {
  const order = inp.order.length ? inp.order.slice(0, MAX_SLOTS) : [0];
  const n = Math.max(1, ...order.map((i) => i + 1), (inp.target ?? 0) + 1);
  let list = [...inp.listKeys];
  let selected = inp.selectedKey;
  let chosen = [...inp.chosen];
  const placed: AddPlan['placed'] = [];
  let replaced: number | null = null;
  const fresh = new Set(inp.newKeys);
  /** A slot holds nothing of the user's: the example, a missing image, or a repeat of an earlier slot. */
  // slot 1 (the selected image) first, so a repeat is always one of the other slots
  const numbered = order.filter((i) => i < FIRST_NAMED_SLOT);
  const scan = numbered.includes(0) ? [0, ...numbered.filter((i) => i !== 0)] : numbered;
  const freeSlots = (resolved: string[]) => {
    const seen = new Set<string>();
    const out: number[] = [];
    for (const i of scan) {
      const k = resolved[i];
      if (!k || k === EXAMPLE_KEY || !list.includes(k) || seen.has(k)) out.push(i);
      else seen.add(k);
    }
    return out;
  };
  /** Pin every other slot to what it shows now, so changing one does not reshuffle the rest. */
  const pinOthers = (resolved: string[], except: number) => {
    for (const i of numbered) if (i !== except && i > 0 && resolved[i] && resolved[i] !== EXAMPLE_KEY && list.includes(resolved[i])) chosen = setSlot(chosen, i, resolved[i]);
  };
  const put = (key: string, index: number, resolved: string[]) => {
    pinOthers(resolved, index);
    if (index === 0) selected = key;
    else chosen = setSlot(chosen, index, key);
  };

  inp.newKeys.forEach((key, j) => {
    const resolved = resolveSlots(list, selected, chosen, n);
    list = [...list, key];
    const free = freeSlots(resolved);
    if (j === 0 && inp.target !== undefined && inp.target >= 0 && inp.target < MAX_SLOTS) {
      const t = inp.target;
      // a named slot shows only what was put there by hand
      const was = t >= FIRST_NAMED_SLOT ? (list.includes(chosen[t] ?? '') ? chosen[t] : '') : resolved[t];
      if (was && was !== EXAMPLE_KEY && !free.includes(t) && !fresh.has(was)) replaced = t;
      put(key, t, resolved);
      placed.push({ key, index: t });
      return;
    }
    const slot = free[0];
    if (slot !== undefined) {
      put(key, slot, resolved);
      placed.push({ key, index: slot });
    } else if (j === 0) {
      // every slot shows its own image: the new one takes slot 1 (the old one stays in the list)
      const first = 0;
      if (resolved[first] && !fresh.has(resolved[first])) replaced = first;
      put(key, first, resolved);
      placed.push({ key, index: first });
    } else placed.push({ key, index: null });
  });

  // the example leaves as soon as it is not shown anywhere
  if (list.includes(EXAMPLE_KEY) && list.length > 1) {
    const shown = resolveSlots(list, selected, chosen, n);
    const visible = order.some((i) => shown[i] === EXAMPLE_KEY);
    // kept only while it is still image 1 of the visual (a file was dropped on another slot)
    if (!visible || selected !== EXAMPLE_KEY) list = list.filter((k) => k !== EXAMPLE_KEY);
  }
  if (!list.includes(selected)) selected = list[0];
  chosen = pruneSlots(chosen, list);
  return { listKeys: list, selectedKey: selected, chosen, placed, replaced };
}
