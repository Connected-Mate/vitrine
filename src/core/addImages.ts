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

/**
 * Plan of an add: new list, selection and slots. Pure.
 *
 * In a batch, the last image is the one for slot 1 when slot 1 is free or when
 * the batch does not fit (as when files are added one after the other); the
 * others fill the free slots in reading order, and what does not fit only joins
 * the list.
 */
export function planAdd(inp: AddInput): AddPlan {
  const order = inp.order.length ? inp.order.slice(0, MAX_SLOTS) : [0];
  const n = Math.max(1, ...order.map((i) => i + 1), (inp.target ?? 0) + 1);
  let list = [...inp.listKeys];
  let selected = inp.selectedKey;
  let chosen = [...inp.chosen];
  let replaced: number | null = null;
  const numbered = order.filter((i) => i < FIRST_NAMED_SLOT);
  const hasTarget = inp.target !== undefined && inp.target >= 0 && inp.target < MAX_SLOTS;

  // adding while the example is image 1: it goes away, every slot is free
  if (!hasTarget && (selected === EXAMPLE_KEY || !list.includes(selected))) {
    list = list.filter((k) => k !== EXAMPLE_KEY);
    chosen = pruneSlots(chosen, list);
  }
  const resolved = resolveSlots(list, selected, chosen, n);
  const real = (k: string | undefined) => !!k && k !== EXAMPLE_KEY && list.includes(k);
  // slot 1 counts only while an image of the list is selected
  const main = list.includes(selected) ? resolved[0] : undefined;

  /** Slots holding nothing of the user's, in reading order: the example, a missing image, or a repeat. */
  const free: number[] = [];
  const seen = new Set<string>(real(main) && main ? [main] : []);
  for (const i of numbered) {
    const k = resolved[i];
    if (i === 0) {
      if (!real(main)) free.push(0);
    } else if (!real(k) || seen.has(k)) free.push(i);
    else seen.add(k);
  }

  const assign = new Map<string, number | null>();
  const keys = [...inp.newKeys];
  if (hasTarget && keys.length) {
    const t = inp.target!;
    // a named slot shows only what was put there by hand
    const was = t >= FIRST_NAMED_SLOT ? (real(chosen[t]) ? chosen[t] : '') : resolved[t];
    if (real(was) && !free.includes(t)) replaced = t;
    assign.set(keys.shift()!, t);
    const at = free.indexOf(t);
    if (at >= 0) free.splice(at, 1);
  }
  if (keys.length) {
    const slot0Free = free.includes(0);
    const others = free.filter((i) => i !== 0);
    const overflow = keys.length > others.length + (slot0Free ? 1 : 0);
    // the last image of the batch is image 1 when slot 1 is free, or when the batch does not fit
    // (unless a slot was targeted: then nothing else is replaced)
    if (slot0Free || (overflow && !hasTarget)) {
      const last = keys.pop()!;
      assign.set(last, 0);
      if (!slot0Free && real(resolved[0])) replaced = 0;
    }
    keys.forEach((k, j) => assign.set(k, others[j] ?? null));
  }

  // pin every other slot to what it shows now, so filling one does not reshuffle the rest
  const taken = new Set([...assign.values()].filter((i): i is number => i !== null));
  for (const i of numbered) if (i > 0 && !taken.has(i) && real(resolved[i])) chosen = setSlot(chosen, i, resolved[i]);
  for (const [key, index] of assign) {
    if (index === 0) selected = key;
    else if (index !== null) chosen = setSlot(chosen, index, key);
  }
  list = [...list, ...inp.newKeys];

  // the example leaves as soon as it is not shown anywhere
  if (list.includes(EXAMPLE_KEY) && list.length > 1) {
    const shown = resolveSlots(list, selected, chosen, n);
    const visible = numbered.some((i) => shown[i] === EXAMPLE_KEY);
    // kept only while it is still image 1 of the visual (a file was dropped on another slot)
    if (!visible || selected !== EXAMPLE_KEY) list = list.filter((k) => k !== EXAMPLE_KEY);
  }
  if (!list.includes(selected)) selected = list[0];
  chosen = pruneSlots(chosen, list);
  const placed = inp.newKeys.map((key) => ({ key, index: assign.get(key) ?? null }));
  return { listKeys: list, selectedKey: selected, chosen, placed, replaced };
}
