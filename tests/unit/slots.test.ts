import { describe, expect, it } from 'vitest';
import { inPolygon, pruneSlots, resolveSlots, setSlot, slotAt, slotsByImage } from '../../src/core/slots';

describe('resolveSlots', () => {
  it('slot 1 is the selected image, the others follow the list and wrap', () => {
    expect(resolveSlots(['a', 'b', 'c'], 'b', [], 3)).toEqual(['b', 'c', 'a']);
    expect(resolveSlots(['a', 'b', 'c'], 'a', [], 2)).toEqual(['a', 'b']);
  });
  it('with one image every slot shows it', () => {
    expect(resolveSlots(['a'], 'a', [], 3)).toEqual(['a', 'a', 'a']);
    expect(resolveSlots([], 'x', [], 2)).toEqual(['x', 'x']);
  });
  it('an image placed by hand wins, and is not repeated by the automatic order', () => {
    expect(resolveSlots(['a', 'b', 'c'], 'a', ['', 'c'], 3)).toEqual(['a', 'c', 'b']);
    expect(resolveSlots(['a', 'b', 'c'], 'a', ['', '', 'b'], 3)).toEqual(['a', 'c', 'b']);
  });
  it('ignores hand-placed images that left the list', () => {
    expect(resolveSlots(['a', 'b'], 'a', ['', 'gone'], 2)).toEqual(['a', 'b']);
  });
});

describe('setSlot / pruneSlots / badges', () => {
  it('sets a slot and trims empty tails; slot 1 is never stored', () => {
    expect(setSlot([], 2, 'k')).toEqual(['', '', 'k']);
    expect(setSlot(['', '', 'k'], 2, '')).toEqual(['']);
    expect(setSlot([], 0, 'k')).toEqual([]);
  });
  it('prunes removed images', () => {
    expect(pruneSlots(['', 'a', 'b'], ['a'])).toEqual(['', 'a']);
  });
  it('lists the slot numbers of each image', () => {
    expect(slotsByImage(['a', 'b', 'a'])).toEqual({ a: [1, 3], b: [2] });
  });
});

describe('hit testing', () => {
  const sq = (x: number, y: number, s: number) => [
    { x, y },
    { x: x + s, y },
    { x: x + s, y: y + s },
    { x, y: y + s },
  ];
  it('finds the top-most slot under the pointer', () => {
    const slots = [
      { index: 2, quad: sq(0, 0, 100) },
      { index: 0, quad: sq(50, 50, 100) },
    ];
    expect(slotAt(slots, 10, 10)).toBe(2);
    expect(slotAt(slots, 75, 75)).toBe(0);
    expect(slotAt(slots, 300, 300)).toBeNull();
    expect(inPolygon(5, 5, sq(0, 0, 10))).toBe(true);
  });
});
