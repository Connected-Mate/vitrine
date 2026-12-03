import { describe, expect, it } from 'vitest';
import { emptyHistory, HISTORY_LIMIT, record, redo, undo } from '../../src/core/history';
import { describeChange, restoreInto, type Snapshot } from '../../src/core/changes';
import { applyScene, DEFAULT_PERSISTED, patchStyle, setLinked } from '../../src/core/state';

describe('history reducer', () => {
  it('records, undoes and redoes in order', () => {
    let h = emptyHistory<number>();
    h = record(h, 0, 'a', { group: 'x', now: 0 });
    h = record(h, 1, 'b', { group: 'y', now: 10 });
    const u1 = undo(h, 2)!;
    expect(u1.state).toBe(1);
    expect(u1.label).toBe('b');
    const u2 = undo(u1.history, 1)!;
    expect(u2.state).toBe(0);
    expect(undo(u2.history, 0)).toBeNull();
    const r1 = redo(u2.history, 0)!;
    expect(r1.state).toBe(1);
    const r2 = redo(r1.history, 1)!;
    expect(r2.state).toBe(2);
    expect(redo(r2.history, 2)).toBeNull();
  });

  it('merges a burst of the same change within 400 ms, not after a pause', () => {
    let h = emptyHistory<number>();
    // a slider drag: 0 → 1 → 2 … each 50 ms apart
    for (let i = 0; i < 20; i++) h = record(h, i, 'zoom', { group: 'z', now: i * 50 });
    expect(h.past).toHaveLength(1);
    expect(h.past[0].state).toBe(0);
    // after a pause: a new step
    h = record(h, 20, 'zoom', { group: 'z', now: 2000 });
    expect(h.past).toHaveLength(2);
    // another kind of change, even quickly: a new step
    h = record(h, 21, 'ombre', { group: 's', now: 2010 });
    expect(h.past).toHaveLength(3);
  });

  it('one pointer gesture is one step, however slow', () => {
    let h = emptyHistory<number>();
    h = record(h, 0, 'pos', { group: 'p', now: 0, gesture: 7 });
    h = record(h, 1, 'pos', { group: 'p', now: 3000, gesture: 7 });
    h = record(h, 2, 'pos', { group: 'p', now: 9000, gesture: 7 });
    expect(h.past).toHaveLength(1);
    h = record(h, 3, 'pos', { group: 'p', now: 20000, gesture: 8 });
    expect(h.past).toHaveLength(2);
  });

  it('a closed step (word finished) is not merged into', () => {
    let h = emptyHistory<string>();
    h = record(h, '', 'titre', { group: 't', now: 0 });
    h = record(h, 'a', 'titre', { group: 't', now: 50 });
    h = record(h, 'ab', 'titre', { group: 't', now: 100, close: true });
    h = record(h, 'ab ', 'titre', { group: 't', now: 150 });
    expect(h.past.map((e) => e.state)).toEqual(['', 'ab ']);
  });

  it('a new action clears redo', () => {
    let h = emptyHistory<number>();
    h = record(h, 0, 'a', { group: 'x', now: 0 });
    h = record(h, 1, 'b', { group: 'y', now: 1000 });
    const u = undo(h, 2)!;
    expect(u.history.future).toHaveLength(1);
    const h2 = record(u.history, 1, 'c', { group: 'z', now: 5000 });
    expect(h2.future).toHaveLength(0);
    expect(redo(h2, 9)).toBeNull();
  });

  it('an undo is never merged into by the next change', () => {
    let h = emptyHistory<number>();
    h = record(h, 0, 'a', { group: 'x', now: 0 });
    h = record(h, 1, 'a', { group: 'x', now: 1000 });
    const u = undo(h, 2)!;
    const h2 = record(u.history, 1, 'a', { group: 'x', now: 1010 });
    expect(h2.past).toHaveLength(2);
  });

  it('keeps at least 100 steps and drops the oldest past the limit', () => {
    expect(HISTORY_LIMIT).toBeGreaterThanOrEqual(100);
    let h = emptyHistory<number>();
    for (let i = 0; i < HISTORY_LIMIT + 30; i++) h = record(h, i, 's', { group: `g${i}`, now: i * 1000 });
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0].state).toBe(30);
    let n = 0;
    let cur = HISTORY_LIMIT + 30;
    let hh = h;
    for (;;) {
      const u = undo(hh, cur);
      if (!u) break;
      hh = u.history;
      cur = u.state;
      n++;
    }
    expect(n).toBe(HISTORY_LIMIT);
    expect(cur).toBe(30);
  });
});

describe('describeChange', () => {
  const img = (key: string) => ({ key });
  const base: Snapshot = { p: DEFAULT_PERSISTED, images: [img('exemple')], selectedKey: 'exemple' };
  const withP = (p: Snapshot['p']): Snapshot => ({ ...base, p });

  it('names each kind of action in French', () => {
    expect(describeChange(base, base)).toBeNull();
    expect(describeChange(base, withP(patchStyle(base.p, (s) => applyScene(s, 'flottante', false))))!.label).toBe('scène');
    expect(describeChange(base, withP(patchStyle(base.p, { zoom: 120 })))!.label).toBe('zoom');
    expect(describeChange(base, withP(patchStyle(base.p, { posX: 3, posY: 4 })))!.label).toBe('position de la capture');
    expect(describeChange(base, withP({ ...base.p, active: 'x-split-2' }))!.label).toBe('format');
    expect(describeChange(base, { ...base, images: [img('exemple'), img('b')] })!.label).toBe('image ajoutée');
    expect(describeChange({ ...base, images: [img('a'), img('b')] }, { ...base, images: [img('a')] })!.label).toBe('image retirée');
    expect(describeChange(base, { ...base, images: [img('c')], selectedKey: 'c' })!.label).toBe('image remplacée');
    expect(describeChange(base, withP({ ...base.p, slots: ['', 'b'] }))!.label).toBe('image d’un emplacement');
    expect(describeChange(base, withP({ ...base.p, compensate: true }))!.label).toBe('compenser l’écart de X');
    expect(describeChange(base, withP(setLinked(base.p, false)))!.label).toBe('délier les formats');
  });

  it('ignores preview-only settings', () => {
    expect(describeChange(base, withP({ ...base.p, view: 'feed', animate: false, speed: 150, feedTheme: 'light' }))).toBeNull();
  });

  it('text: grouped per field, a space closes the word', () => {
    const c = describeChange(base, withP(patchStyle(base.p, { headline: 'Bonjour' })))!;
    expect(c).toMatchObject({ label: 'titre', group: 'text:headline', text: true, close: false });
    expect(describeChange(base, withP(patchStyle(base.p, { headline: 'Bonjour ' })))!.close).toBe(true);
    expect(describeChange(base, withP({ ...base.p, caption: 'Salut' }))!.group).toBe('text:caption');
  });

  it('unlinked styles: a change to the active format is still named', () => {
    const un = setLinked(base.p, false);
    const changed = patchStyle(un, { shadow: 10 });
    expect(describeChange(withP(un), withP(changed))!.label).toBe('ombre');
  });

  it('restoreInto keeps preview-only settings of the current state', () => {
    const cur = { ...base.p, view: 'feed' as const, animate: false, caption: 'x' };
    const r = restoreInto(cur, base.p);
    expect(r.view).toBe('feed');
    expect(r.animate).toBe(false);
    expect(r.caption).toBe('');
  });
});

describe('pointer gestures', () => {
  it('two quick drags of the same thing are two steps', () => {
    let h = emptyHistory<number>();
    h = record(h, 0, 'axe Z', { group: 'style:rotZ', now: 0, gesture: 1 });
    h = record(h, 5, 'axe Z', { group: 'style:rotZ', now: 50, gesture: 1 });
    h = record(h, 10, 'axe Z', { group: 'style:rotZ', now: 100, gesture: 2 });
    expect(h.past.map((e) => e.state)).toEqual([0, 10]);
  });
});
