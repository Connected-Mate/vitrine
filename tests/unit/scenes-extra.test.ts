import { describe, expect, it } from 'vitest';
import { applyScene, DEFAULT_STYLE, SCENES, sanitize } from '../../src/core/state';
import { randomizeStyle } from '../../src/core/random';
import { getBackground } from '../../src/scenes';
import { rng } from '../../src/scenes/util';

const NEW = ['gros-plan', 'avant-apres', 'pile', 'bento', 'curseur', 'rognage', 'couleur-auto'];

describe('new scenes', () => {
  it('exist with French names and tooltips, and set a layout', () => {
    for (const id of NEW) {
      const s = SCENES.find((x) => x.id === id)!;
      expect(s, id).toBeTruthy();
      expect(s.title.startsWith(s.name)).toBe(true);
      expect(s.preset.layout).toBeTruthy();
      expect(getBackground(s.preset.bg!).id).toBe(s.preset.bg);
    }
  });
  it('going back to an old scene resets the layout', () => {
    const s = applyScene(applyScene(DEFAULT_STYLE, 'pile', false), 'flottante', false);
    expect(s.layout).toBe('single');
  });
  it('rognage incliné: zoom 140, rotateX 20, rotateY -15, dark background', () => {
    const s = applyScene(DEFAULT_STYLE, 'rognage', false);
    expect([s.zoom, s.rotX, s.rotY]).toEqual([140, 20, -15]);
    expect(s.palette).toBe('Graphite');
    expect(s.grain).toBeGreaterThan(0);
  });
});

describe('sanitize new style fields', () => {
  it('defaults for old saved settings', () => {
    const old = sanitize({ style: { zoom: 120 } }).style;
    expect(old.layout).toBe('single');
    expect(old.transparent).toBe(false);
    expect(old.perSlide).toBe(false);
    expect(sanitize({ style: { perSlide: true } }).style.perSlide).toBe(true);
    expect(sanitize({ style: { perSlide: 'oui' } }).style.perSlide).toBe(false);
    expect([old.focusX, old.focusY, old.cursorX, old.cursorY].every((v) => v >= 0 && v <= 1)).toBe(true);
  });
  it('clamps and rejects junk', () => {
    const s = sanitize({ style: { layout: 'nope', focusX: 9, focusY: -2, cursorX: 'a', cursorY: 0.25, transparent: 'yes', bg: 'auto-tint', scene: 'bento' } }).style;
    // an unknown layout falls back to the saved scene's own
    expect(s.layout).toBe('bento');
    expect([s.focusX, s.focusY]).toEqual([1, 0]);
    expect(s.cursorX).toBe(DEFAULT_STYLE.cursorX);
    expect(s.cursorY).toBe(0.25);
    expect(s.transparent).toBe(false);
    expect(s.bg).toBe('auto-tint');
    expect(s.scene).toBe('bento');
    const t = sanitize({ style: { transparent: true, layout: 'stack' } }).style;
    expect(t.transparent).toBe(true);
    expect(t.layout).toBe('stack');
  });
});

describe('randomizeStyle', () => {
  it('stays in bounds, keeps the words, changes scene, is reproducible', () => {
    const base = { ...DEFAULT_STYLE, headline: 'Mon titre', subline: 'Ma phrase', badge: 'Nouveau', textOn: true, transparent: true, focusX: 0.8 };
    for (let seed = 1; seed < 300; seed++) {
      const r = randomizeStyle(base, seed % 3 === 0, rng(seed));
      expect(r.headline).toBe('Mon titre');
      expect(r.subline).toBe('Ma phrase');
      expect(r.badge).toBe('Nouveau');
      expect(r.textOn).toBe(true);
      expect(r.transparent).toBe(true);
      expect(r.focusX).toBe(0.8);
      expect(r.scene).not.toBe(base.scene);
      expect(r.zoom).toBeGreaterThanOrEqual(60);
      expect(r.zoom).toBeLessThanOrEqual(160);
      for (const v of [r.rotX, r.rotY]) expect(Math.abs(v)).toBeLessThanOrEqual(28);
      expect(Math.abs(r.rotZ)).toBeLessThanOrEqual(18);
      expect(Math.abs(r.posX)).toBeLessThanOrEqual(30);
      expect(r.shadow).toBeGreaterThanOrEqual(20);
      expect(getBackground(r.bg).palettes.some((p) => p.name === r.palette)).toBe(true);
      if (seed % 3 === 0 && r.frame !== 'none') expect(r.frame).toBe('iphone');
      // survives a save / load untouched
      expect(sanitize({ style: r }).style).toEqual(r);
    }
    expect(randomizeStyle(base, false, rng(5))).toEqual(randomizeStyle(base, false, rng(5)));
  });
});
