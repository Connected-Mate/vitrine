/**
 * Undo / redo history, kept in memory only.
 *
 * The app records the state *before* each change. Changes that come in a burst
 * (a slider or handle drag, typing a word) merge into one step: same group, and
 * either the same pointer gesture or less than `windowMs` since the last change.
 */

export interface HistoryEntry<T> {
  state: T;
  /** French name of the action, for the "Annulé : …" toast. */
  label: string;
}

export interface History<T> {
  past: HistoryEntry<T>[];
  future: HistoryEntry<T>[];
  /** Last recorded change, to merge the next one into it. */
  last: { group: string; at: number; gesture: number; closed: boolean } | null;
}

export const HISTORY_LIMIT = 200;
export const COALESCE_MS = 400;

export function emptyHistory<T>(): History<T> {
  return { past: [], future: [], last: null };
}

export interface RecordOpts {
  /** Changes of the same kind merge (e.g. 'style:zoom', 'text:headline'). */
  group: string;
  /** Time of the change, in ms. */
  now: number;
  /** Id of the pointer gesture in progress (0 = none): one drag is one step, however slow. */
  gesture?: number;
  /** Merge window, in ms. */
  windowMs?: number;
  /** After this change, the next one starts a new step (e.g. a word was finished). */
  close?: boolean;
  limit?: number;
}

/** Record a change: `before` is the state just before it. Any redo is dropped. */
export function record<T>(h: History<T>, before: T, label: string, o: RecordOpts): History<T> {
  const gesture = o.gesture ?? 0;
  const win = o.windowMs ?? COALESCE_MS;
  const l = h.last;
  // a pointer gesture is one step, however quick the next one comes; other changes merge by time
  const sameBurst = gesture !== 0 || (l?.gesture ?? 0) !== 0 ? gesture === l?.gesture : o.now - (l?.at ?? 0) < win;
  const merge = !!l && !l.closed && l.group === o.group && h.past.length > 0 && sameBurst;
  const last = { group: o.group, at: o.now, gesture, closed: !!o.close };
  if (merge) return { past: h.past, future: [], last };
  const limit = o.limit ?? HISTORY_LIMIT;
  const past = [...h.past, { state: before, label }];
  if (past.length > limit) past.splice(0, past.length - limit);
  return { past, future: [], last };
}

/** Go back one step: returns the state to show and the new history, or null when there is nothing to undo. */
export function undo<T>(h: History<T>, current: T): { history: History<T>; state: T; label: string } | null {
  const e = h.past[h.past.length - 1];
  if (!e) return null;
  return {
    history: { past: h.past.slice(0, -1), future: [...h.future, { state: current, label: e.label }], last: null },
    state: e.state,
    label: e.label,
  };
}

/** Go forward one step (after an undo). */
export function redo<T>(h: History<T>, current: T): { history: History<T>; state: T; label: string } | null {
  const e = h.future[h.future.length - 1];
  if (!e) return null;
  return {
    history: { past: [...h.past, { state: current, label: e.label }], future: h.future.slice(0, -1), last: null },
    state: e.state,
    label: e.label,
  };
}
