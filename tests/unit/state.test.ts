import { describe, expect, it } from 'vitest';
import { DEFAULT_PERSISTED, sanitize, applyScene, DEFAULT_STYLE, SCENES, patchStyle, setLinked, styleFor } from '../../src/core/state';

describe('persisted settings', () => {
  it('falls back to defaults on garbage', () => {
    expect(sanitize(null)).toEqual(DEFAULT_PERSISTED);
    expect(sanitize('x')).toEqual(DEFAULT_PERSISTED);
  });

  it('clamps out-of-range values and drops unknown formats', () => {
    const s = sanitize({ style: { rotX: 999, zoom: -5, frame: 'nope' }, selected: ['x-single', 'bogus'], active: 'bogus' });
    expect(s.style.rotX).toBe(60);
    expect(s.style.zoom).toBe(30);
    expect(s.style.frame).toBe(DEFAULT_PERSISTED.style.frame);
    expect(s.selected).toEqual(['x-single']);
    expect(s.active).toBe('x-single');
  });

  it('round-trips a valid state', () => {
    const s = { ...DEFAULT_PERSISTED, caption: 'salut', selected: ['x-split-3', 'open-graph'], active: 'open-graph' };
    expect(sanitize(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('scenes keep the user words and switch to a phone frame for tall captures', () => {
    const st = { ...DEFAULT_STYLE, headline: 'Mon titre' };
    const s = applyScene(st, 'flottante', true);
    expect(s.headline).toBe('Mon titre');
    expect(s.frame).toBe('iphone');
    expect(SCENES.length).toBeGreaterThanOrEqual(6);
  });
});

describe('linked styles', () => {
  it('linked: one style for every format', () => {
    let p = { ...DEFAULT_PERSISTED, active: 'x-single' };
    p = patchStyle(p, { zoom: 120 });
    expect(styleFor(p, 'open-graph').zoom).toBe(120);
  });

  it('unlinked: a change only touches the active format, and survives sanitize', () => {
    let p = setLinked({ ...DEFAULT_PERSISTED, active: 'x-single' }, false);
    p = patchStyle(p, { zoom: 77 });
    expect(styleFor(p, 'x-single').zoom).toBe(77);
    expect(styleFor(p, 'open-graph').zoom).toBe(DEFAULT_PERSISTED.style.zoom);
    const back = sanitize(JSON.parse(JSON.stringify(p)));
    expect(styleFor(back, 'x-single').zoom).toBe(77);
    expect(back.linked).toBe(false);
  });

  it('linking again keeps the active format style for everyone', () => {
    let p = setLinked({ ...DEFAULT_PERSISTED, active: 'open-graph' }, false);
    p = patchStyle(p, { grain: 42 });
    p = setLinked(p, true);
    expect(p.perFormat).toEqual({});
    expect(styleFor(p, 'x-single').grain).toBe(42);
  });

  it('clamps speed and drops per-format styles of unknown formats', () => {
    const s = sanitize({ speed: 9999, linked: false, perFormat: { bogus: {}, 'x-single': { zoom: 5000 } } });
    expect(s.speed).toBe(300);
    expect(Object.keys(s.perFormat)).toEqual(['x-single']);
    expect(s.perFormat['x-single'].zoom).toBe(400);
  });
});
