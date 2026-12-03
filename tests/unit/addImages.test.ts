import { describe, expect, it } from 'vitest';
import { EXAMPLE_KEY as EX, planAdd } from '../../src/core/addImages';
import { resolveSlots } from '../../src/core/slots';

const shown = (p: ReturnType<typeof planAdd>, n: number) => resolveSlots(p.listKeys, p.selectedKey, p.chosen, n);

describe('planAdd', () => {
  it('first real image replaces the example, which leaves the list', () => {
    const p = planAdd({ listKeys: [EX], selectedKey: EX, chosen: [], order: [0], newKeys: ['a'] });
    expect(p.listKeys).toEqual(['a']);
    expect(p.selectedKey).toBe('a');
    expect(p.replaced).toBeNull();
  });

  it('single scene: a second image takes slot 1, the first stays in the list, flagged as replaced', () => {
    const p = planAdd({ listKeys: ['a'], selectedKey: 'a', chosen: [], order: [0], newKeys: ['b'] });
    expect(p.listKeys).toEqual(['a', 'b']);
    expect(p.selectedKey).toBe('b');
    expect(p.replaced).toBe(0);
  });

  it('duo with one image: the second one fills the repeated slot, nothing replaced', () => {
    const p = planAdd({ listKeys: ['a'], selectedKey: 'a', chosen: [], order: [1, 0], newKeys: ['b'] });
    expect(p.selectedKey).toBe('a');
    expect(p.replaced).toBeNull();
    expect(shown(p, 2)).toEqual(['a', 'b']);
  });

  it('two pastes in a row on a duo that shows the example: both images shown', () => {
    const p1 = planAdd({ listKeys: [EX], selectedKey: EX, chosen: [], order: [1, 0], newKeys: ['a'] });
    expect(p1.listKeys).toEqual(['a']);
    const p2 = planAdd({ listKeys: p1.listKeys, selectedKey: p1.selectedKey, chosen: p1.chosen, order: [1, 0], newKeys: ['b'] });
    expect(p2.listKeys).toEqual(['a', 'b']);
    expect(new Set(shown(p2, 2))).toEqual(new Set(['a', 'b']));
    expect(p2.replaced).toBeNull();
  });

  it('full duo: the new image takes slot 1, slot 2 keeps its image', () => {
    const p = planAdd({ listKeys: ['a', 'b'], selectedKey: 'a', chosen: [], order: [1, 0], newKeys: ['c'] });
    expect(shown(p, 2)).toEqual(['c', 'b']);
    expect(p.listKeys).toEqual(['a', 'b', 'c']);
    expect(p.replaced).toBe(0);
  });

  it('pile of three: fills the free slots in reading order', () => {
    const p = planAdd({ listKeys: ['a'], selectedKey: 'a', chosen: [], order: [0, 2, 1], newKeys: ['b', 'c'] });
    expect(p.placed).toEqual([
      { key: 'b', index: 2 },
      { key: 'c', index: 1 },
    ]);
    expect(shown(p, 3)).toEqual(['a', 'c', 'b']);
  });

  it('extra images beyond the slots only join the list', () => {
    const p = planAdd({ listKeys: ['a'], selectedKey: 'a', chosen: [], order: [0], newKeys: ['b', 'c'] });
    expect(p.placed).toEqual([
      { key: 'b', index: 0 },
      { key: 'c', index: null },
    ]);
    expect(p.listKeys).toEqual(['a', 'b', 'c']);
  });

  it('target slot: replaces that slot only, the others keep their images', () => {
    const p = planAdd({ listKeys: ['a', 'b'], selectedKey: 'a', chosen: [], order: [1, 0], newKeys: ['r'], target: 1 });
    expect(shown(p, 2)).toEqual(['a', 'r']);
    expect(p.replaced).toBe(1);
    expect(p.listKeys).toEqual(['a', 'b', 'r']);
  });

  it('target slot 1 on a duo: slot 2 is pinned so it does not move', () => {
    const p = planAdd({ listKeys: ['a', 'b'], selectedKey: 'a', chosen: [], order: [1, 0], newKeys: ['r'], target: 0 });
    expect(shown(p, 2)).toEqual(['r', 'b']);
    expect(p.replaced).toBe(0);
  });

  it('drop on slot 2 while the example is image 1: the example stays', () => {
    const p = planAdd({ listKeys: [EX], selectedKey: EX, chosen: [], order: [1, 0], newKeys: ['r'], target: 1 });
    expect(p.listKeys).toEqual([EX, 'r']);
    expect(shown(p, 2)).toEqual([EX, 'r']);
    expect(p.replaced).toBeNull();
  });
});

describe('planAdd and named slots', () => {
  it('never fills a named slot (background picture, icon) on its own', () => {
    const p = planAdd({ listKeys: ['a'], selectedKey: 'a', chosen: [], order: [0, 6], newKeys: ['b'] });
    expect(p.placed).toEqual([{ key: 'b', index: 0 }]);
    expect(p.chosen.slice(6).filter(Boolean)).toEqual([]);
  });
});

describe('planAdd with a target outside the numbered slots', () => {
  it('a file picked for the background slot goes there, slot 1 unchanged', () => {
    const p = planAdd({ listKeys: ['a'], selectedKey: 'a', chosen: [], order: [0], newKeys: ['bg'], target: 6 });
    expect(p.selectedKey).toBe('a');
    expect(p.chosen[6]).toBe('bg');
    expect(p.replaced).toBeNull();
  });
});
