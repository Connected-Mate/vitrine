import { describe, expect, it } from 'vitest';
import { DEFAULT_PERSISTED, sanitize, applyScene, DEFAULT_STYLE, SCENES } from '../../src/core/state';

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
