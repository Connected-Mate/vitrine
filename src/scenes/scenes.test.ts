import { describe, expect, it } from 'vitest';
import { AUTO_PALETTE, backgrounds, getBackground } from './index';
import { chroma, dominantColors, tintPalette } from './dominant';
import { luma } from './util';
import { arcField, barsField, ditherIndices, gradientLum, asciiLum, meshField, normalizeLum, resampleLum } from './fields';
import { BAYER8, boxBlur, fbm, GLYPH_RAMP, glyphIndex, hexToRgb, LOOP_SECONDS, loopPhase, noise2, paletteRgb, rng, samplePalette } from './util';

const IDS = ['tilted-dots', 'floating-mesh', 'banner-ascii', 'layered-bars', 'light-arc', 'dither-pixels', 'auto-tint', 'wallpaper', 'plain', 'picture', 'poster', 'dot-paper', 'halftone'];
const HEX = /^#[0-9a-f]{6}$/i;

describe('contract', () => {
  it('exposes the backgrounds in order with French names and valid palettes', () => {
    expect(backgrounds.map((b) => b.id)).toEqual(IDS);
    for (const b of backgrounds) {
      expect(b.name.length).toBeGreaterThan(2);
      expect(typeof b.draw).toBe('function');
      expect(b.draw.length).toBe(4);
      expect(typeof b.animated).toBe('boolean');
      expect(b.palettes.length).toBeGreaterThanOrEqual(3);
      expect(b.palettes[0].colors).toEqual(b.defaultPalette);
      for (const p of b.palettes) {
        expect(p.name.length).toBeGreaterThan(1);
        expect(p.colors.length).toBeGreaterThanOrEqual(3);
        for (const c of p.colors) expect(c).toMatch(HEX);
      }
    }
  });
  it('getBackground finds by id and falls back to the first', () => {
    for (const id of IDS) expect(getBackground(id).id).toBe(id);
    expect(getBackground('nope').id).toBe('tilted-dots');
  });
});

describe('pure helpers', () => {
  it('rng and noise are deterministic per seed', () => {
    const a = rng(42), b = rng(42), c = rng(43);
    const sa = [a(), a(), a()], sb = [b(), b(), b()];
    expect(sa).toEqual(sb);
    expect(c()).not.toBe(sa[0]);
    expect(noise2(1.3, 2.7, 5)).toBe(noise2(1.3, 2.7, 5));
    for (let i = 0; i < 200; i++) {
      const v = fbm(i * 0.17, i * 0.29, 3);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
  it('loop phase wraps exactly every LOOP_SECONDS', () => {
    expect(loopPhase(0)).toBeCloseTo(0);
    expect(loopPhase(LOOP_SECONDS)).toBeCloseTo(0);
    expect(loopPhase(3)).toBeCloseTo(loopPhase(3 + LOOP_SECONDS * 4));
    expect(loopPhase(-1)).toBeCloseTo(loopPhase(LOOP_SECONDS - 1));
  });
  it('parses colours and samples palettes', () => {
    expect(hexToRgb('#ff8000')).toEqual([255, 128, 0]);
    expect(hexToRgb('#fff')).toEqual([255, 255, 255]);
    expect(hexToRgb('garbage')).toEqual([0, 0, 0]);
    const p = paletteRgb(['#000000', '#ffffff'], ['#ff0000']);
    expect(samplePalette(p, 0.5)).toEqual([127.5, 127.5, 127.5]);
    expect(paletteRgb([], ['#ff0000'])).toEqual([[255, 0, 0]]);
  });
  it('maps glyph density monotonically over the ramp', () => {
    expect(GLYPH_RAMP[glyphIndex(0)]).toBe(' ');
    expect(GLYPH_RAMP[glyphIndex(1)]).toBe('@');
    let last = -1;
    for (let d = 0; d <= 1; d += 0.01) {
      const g = glyphIndex(d);
      expect(g).toBeGreaterThanOrEqual(last);
      last = g;
    }
    expect(glyphIndex(-3)).toBe(0);
    expect(glyphIndex(9)).toBe(GLYPH_RAMP.length - 1);
  });
  it('bayer matrix holds 64 distinct thresholds in (0,1)', () => {
    expect(new Set(BAYER8).size).toBe(64);
    expect(Math.min(...BAYER8)).toBeGreaterThan(0);
    expect(Math.max(...BAYER8)).toBeLessThan(1);
  });
  it('box blur keeps a flat field flat and spreads a spike', () => {
    const flat = new Float32Array(20 * 10 * 3).fill(100);
    boxBlur(flat, 20, 10, 3, 3, 2);
    for (const v of flat) expect(v).toBeCloseTo(100, 3);
    const spike = new Float32Array(21 * 21);
    spike[10 * 21 + 10] = 441;
    boxBlur(spike, 21, 21, 1, 2, 2);
    expect(spike[10 * 21 + 10]).toBeLessThan(441);
    expect(spike[10 * 21 + 12]).toBeGreaterThan(0);
  });
});

describe('fields: deterministic, finite, looping', () => {
  const pal = paletteRgb(backgrounds[1].defaultPalette, []);
  const same = (a: ArrayLike<number>, b: ArrayLike<number>) => {
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  const finite = (a: ArrayLike<number>) => {
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false;
    return true;
  };
  it('mesh', () => {
    const a = meshField(40, 24, pal, 7, 1.1, 0.7);
    expect(same(a, meshField(40, 24, pal, 7, 1.1, 0.7))).toBe(true);
    expect(same(a, meshField(40, 24, pal, 8, 1.1, 0.7))).toBe(false);
    const a0 = meshField(40, 24, pal, 7, 0, 0.7), a1 = meshField(40, 24, pal, 7, Math.PI * 2, 0.7);
    for (let i = 0; i < a0.length; i++) expect(a0[i]).toBeCloseTo(a1[i], 2); // seamless loop
    expect(finite(a)).toBe(true);
  });
  it('bars: background on top, last layer at the bottom', () => {
    const p = paletteRgb(backgrounds[3].defaultPalette, []);
    const f = barsField(60, 40, p, 3, 0.4, 0.7);
    expect(same(f, barsField(60, 40, p, 3, 0.4, 0.7))).toBe(true);
    const top = [f[0], f[1], f[2]];
    const o = (39 * 60 + 30) * 3, bottom = [f[o], f[o + 1], f[o + 2]];
    top.forEach((v, i) => expect(Math.abs(v - p[0][i])).toBeLessThan(3));
    bottom.forEach((v, i) => expect(Math.abs(v - p[p.length - 1][i])).toBeLessThan(40));
  });
  it('arc: dark far from the line, bright on it', () => {
    const p = paletteRgb(backgrounds[4].defaultPalette, []);
    const f = arcField(64, 36, 640, 360, p, 0, 0.7);
    expect(same(f, arcField(64, 36, 640, 360, p, 0, 0.7))).toBe(true);
    expect(finite(f)).toBe(true);
    const corner = f[0] + f[1] + f[2];
    const max = Math.max(...Array.from(f));
    expect(corner).toBeLessThan(max * 0.05);
  });
  it('dither + ascii luminance', () => {
    const g = gradientLum(32, 20, 4, 1);
    expect(same(g, gradientLum(32, 20, 4, 1))).toBe(true);
    const idx = ditherIndices(g, 32, 20, 5);
    expect(Math.max(...idx)).toBeLessThanOrEqual(4);
    const flat = ditherIndices(new Float32Array(64).fill(0.5), 8, 8, 2);
    const ones = flat.reduce((a, b) => a + b, 0);
    expect(ones).toBeGreaterThan(24); // ~half the cells lit for mid grey
    expect(ones).toBeLessThan(40);
    const a = asciiLum(30, 20, 2, 0.5, 0.6);
    expect(same(a, asciiLum(30, 20, 2, 0.5, 0.6))).toBe(true);
    const n = normalizeLum(a);
    expect(Math.max(...n)).toBe(1);
    const r = resampleLum(new Float32Array([0, 1, 0, 1]), 2, 2, 8, 8);
    expect(r[0]).toBe(0);
    expect(r[7]).toBe(1);
  });
});

describe('auto tint: dominant colours', () => {
  const pixels = (cols: [number, number, number][], counts: number[]) => {
    const out: number[] = [];
    cols.forEach((c, i) => { for (let n = 0; n < counts[i]; n++) out.push(c[0], c[1], c[2], 255); });
    return Uint8ClampedArray.from(out);
  };
  it('finds the main colours with their share, ignores transparent pixels', () => {
    const data = pixels([[255, 255, 255], [30, 90, 230], [240, 80, 40]], [700, 200, 100]);
    const withHoles = Uint8ClampedArray.from([...data, 0, 255, 0, 0, 0, 255, 0, 0]);
    const cl = dominantColors(withHoles, 3);
    expect(cl.length).toBe(3);
    expect(cl[0].weight).toBeCloseTo(0.7, 2);
    expect(cl[0].rgb.map(Math.round)).toEqual([255, 255, 255]);
    const blue = cl.find((c) => c.rgb[2] > 200 && c.rgb[0] < 60)!;
    expect(blue.weight).toBeCloseTo(0.2, 2);
    expect(cl.reduce((a, c) => a + c.weight, 0)).toBeCloseTo(1, 5);
    expect(dominantColors(new Uint8ClampedArray(16), 4)).toEqual([]);
  });
  it('a mostly white UI still gets a palette led by its accent, light and soft', () => {
    const cl = dominantColors(pixels([[250, 250, 250], [30, 90, 230]], [900, 100]), 4);
    const pal = tintPalette(cl);
    expect(pal.length).toBeGreaterThanOrEqual(3);
    for (const c of pal) expect(c).toMatch(HEX);
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
    expect(luma(rgb(pal[0]))).toBeGreaterThan(0.75); // light base
    const ink = rgb(pal[1]);
    expect(ink[2]).toBeGreaterThan(ink[0]); // blue-ish
    expect(chroma(ink)).toBeGreaterThan(0.1);
  });
  it('a dark capture gives a dark base; a grey one a neutral palette', () => {
    const dark = tintPalette(dominantColors(pixels([[12, 14, 20], [140, 60, 220]], [900, 100]), 4));
    const base = [1, 3, 5].map((i) => parseInt(dark[0].slice(i, i + 2), 16)) as [number, number, number];
    expect(luma(base)).toBeLessThan(0.2);
    const grey = tintPalette(dominantColors(pixels([[240, 240, 240], [120, 120, 120]], [500, 500]), 4));
    expect(grey.length).toBeGreaterThanOrEqual(3);
    expect(tintPalette([]).length).toBeGreaterThanOrEqual(3);
  });
  it('the Auto palette is the background default (compared by reference)', () => {
    const bg = getBackground('auto-tint');
    expect(bg.defaultPalette).toBe(AUTO_PALETTE);
    expect(bg.palettes[0].name).toBe('Auto');
  });
});
