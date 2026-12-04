import { describe, expect, it } from 'vitest';
import { inPolygon, pruneSlots, readingOrder, resolveSlots, setSlot, slotAt, slotNumber, slotsByImage } from '../../src/core/slots';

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

describe('reading order', () => {
  const box = (index: number, x: number, y: number, w = 100, h = 80) => ({ index, quad: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] });
  it('Avant / Après: left is image 1 even though it is slot index 1', () => {
    const order = readingOrder([box(1, 0, 10), box(0, 200, 0)]);
    expect(order).toEqual([1, 0]);
    expect(slotNumber(order, 1)).toBe(1);
    expect(slotNumber(order, 0)).toBe(2);
  });
  it('rows top to bottom, then left to right (bento, slides)', () => {
    expect(readingOrder([box(2, 200, 100), box(0, 0, 0, 180, 180), box(1, 200, 0)])).toEqual([0, 1, 2]);
    expect(readingOrder([box(0, 0, 0), box(1, 300, 0), box(2, 600, 0)])).toEqual([0, 1, 2]);
  });
  it('a stack puts the front image first', () => {
    expect(readingOrder([box(2, 0, 0), box(1, 20, 10), box(0, 40, 20)], true)).toEqual([0, 2, 1]);
  });
});

describe('reading order on X grid posts', () => {
  const rect = (index: number, x: number, y: number, w: number, h: number) => ({ index, quad: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] });
  it('3 images: the tall left one, then right-top, then right-bottom (post order)', () => {
    const cards = [rect(2, 1200, 700, 900, 480), rect(0, 60, 80, 960, 1080), rect(1, 1200, 60, 900, 480)];
    expect(readingOrder(cards)).toEqual([0, 1, 2]);
  });
  it('4 images: row by row', () => {
    const cards = [rect(3, 1200, 700, 900, 480), rect(2, 60, 700, 900, 480), rect(1, 1200, 60, 900, 480), rect(0, 60, 60, 900, 480)];
    expect(readingOrder(cards)).toEqual([0, 1, 2, 3]);
  });
});
