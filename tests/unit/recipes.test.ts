import { describe, expect, it } from 'vitest';
import { detailLayout, heroBox, posterLayout } from '../../src/render/layouts';
import { applyScene, DEFAULT_STYLE, SCENES, sanitize } from '../../src/core/state';
import { BG_FAMILIES, findVariant, variantOf, variantPatch } from '../../src/core/bgFamilies';
import { getBackground } from '../../src/scenes';

const geo = { zoom: 100, posX: 0, posY: 0 };

describe('hero window (Fond d’écran, Paysage)', () => {
  it('fits 86 % of the width with 7 % margins when nothing limits the height', () => {
    const b = heroBox(1880, 1576, 1600, 1000, { ...geo, bleed: 'none' });
    expect(b.cw / 1880).toBeCloseTo(0.86, 2);
    expect(b.cx).toBe(940);
    expect(b.cy).toBe(788);
  });
  it('bleeds off the bottom: top margin kept, part of the window below the edge', () => {
    const b = heroBox(1600, 900, 1600, 1000, { ...geo, bleed: 'bottom' });
    expect(b.cy - b.ch / 2).toBeGreaterThanOrEqual(900 * 0.07 - 0.5);
    expect(b.cy + b.ch / 2).toBeGreaterThan(900 * 1.04);
  });
  it('bleeds off the right edge', () => {
    const b = heroBox(1600, 900, 1600, 1000, { ...geo, bleed: 'right' });
    expect(b.cx + b.cw / 2).toBeGreaterThan(1600);
    expect(b.cx - b.cw / 2).toBeGreaterThan(0);
  });
});

describe('poster and detail', () => {
  it('poster: text in the left third, three phones overlapping on the right, cut by the bottom', () => {
    const L = posterLayout(1600, 900, { w: 460, h: 1000 }, true, geo);
    expect(L.text!.x + L.text!.w).toBeLessThan(1600 * 0.4);
    expect(L.phones.map((p) => p.slot)).toEqual([2, 1, 0]);
    const [a, b] = L.phones;
    const overlap = (a.box.cx + a.box.cw / 2 - (b.box.cx - b.box.cw / 2)) / a.box.cw;
    expect(overlap).toBeGreaterThan(0.2);
    expect(overlap).toBeLessThan(0.3);
    expect(L.phones.every((p) => p.box.cy + p.box.ch / 2 > 900)).toBe(true);
  });
  it('detail: the zoomed area follows the focus and stays inside the screenshot', () => {
    const d = detailLayout(1600, 900, 2560, 1600, { zoom: 100, focusX: 1, focusY: 1, detailFrame: 'card' });
    expect(d.crop.x + d.crop.w).toBeCloseTo(2560);
    expect(d.crop.y + d.crop.h).toBeCloseTo(1600);
    expect(d.crop.w / d.crop.h).toBeCloseTo(d.card.w / d.card.h, 3);
    const v = detailLayout(1600, 900, 2560, 1600, { zoom: 100, focusX: 0.5, focusY: 0.5, detailFrame: 'vivid' });
    expect(v.card.x).toBeCloseTo(900 * 0.075);
  });
});

describe('scenes and backgrounds are independent', () => {
  it('the default scene is Fond d’écran, without text', () => {
    expect(SCENES[0].id).toBe('fond-ecran');
    expect(DEFAULT_STYLE.scene).toBe('fond-ecran');
    expect(DEFAULT_STYLE.textOn).toBe(false);
    expect(SCENES.slice(0, 3).map((s) => s.id)).toEqual(['fond-ecran', 'epure', 'paysage']);
  });
  it('a scene brings its background, unless the user chose one', () => {
    const fresh = applyScene(DEFAULT_STYLE, 'paysage', false);
    expect(fresh.bg).toBe('picture');
    const chosen = { ...DEFAULT_STYLE, ...variantPatch(findVariant('trame', 'Blanc sur noir')!) };
    const next = applyScene(chosen, 'avant-apres', false);
    expect([next.layout, next.bg, next.palette]).toEqual(['compare', 'halftone', 'Blanc sur noir']);
  });
  it('every family variant exists, and a style finds its family back', () => {
    for (const f of BG_FAMILIES) {
      for (const v of f.variants) {
        if (v.own || v.transparent) continue;
        expect(getBackground(v.bg).palettes.some((p) => p.name === v.palette), v.id).toBe(true);
        expect(variantOf({ bg: v.bg, palette: v.palette, transparent: false }).variant.id).toBe(v.id);
      }
    }
    expect(variantOf({ bg: 'wallpaper', palette: '', transparent: false }).family.id).toBe('fonds-ecran');
    expect(variantOf({ bg: 'plain', palette: '', transparent: true }).family.id).toBe('transparent');
  });
  it('old saved sessions keep working: no "chosen" flag, layout from their scene', () => {
    const s = sanitize({ style: { scene: 'pile', bg: 'floating-mesh' } }).style;
    expect([s.layout, s.bg, s.bgChosen]).toEqual(['stack', 'floating-mesh', false]);
  });
});
