import { describe, expect, it } from 'vitest';
import { filesFromHandoff, HANDOFF_MAX_AGE_MS, isHandoffUrl, stripHandoffParam } from '../../src/core/handoff';

const png = () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });

describe('handoff from the showcase site', () => {
  it('turns a fresh hand-off into Files', () => {
    const now = 1_000_000;
    const files = filesFromHandoff({ at: now - 1000, files: [{ name: 'Capture.png', type: 'image/png', blob: png() }] }, now);
    expect(files).toHaveLength(1);
    expect(files[0].name).toBe('Capture.png');
    expect(files[0].type).toBe('image/png');
  });
  it('ignores stale, empty, malformed or non-image hand-offs', () => {
    const now = 5_000_000;
    expect(filesFromHandoff(null, now)).toEqual([]);
    expect(filesFromHandoff({ at: now - HANDOFF_MAX_AGE_MS - 1, files: [{ name: 'a', type: 'image/png', blob: png() }] }, now)).toEqual([]);
    expect(filesFromHandoff({ at: now, files: 'nope' }, now)).toEqual([]);
    expect(filesFromHandoff({ at: now, files: [{ name: 'a.txt', type: 'text/plain', blob: new Blob(['x']) }, { name: 'b', blob: 'x' }] }, now)).toEqual([]);
  });
  it('keeps at most 4 files and names unnamed ones', () => {
    const now = 1;
    const many = Array.from({ length: 6 }, () => ({ name: '', type: 'image/png', blob: png() }));
    const files = filesFromHandoff({ at: now, files: many }, now);
    expect(files).toHaveLength(4);
    expect(files[0].name).toBe('capture.png');
  });
  it('reads and strips the from=site parameter', () => {
    expect(isHandoffUrl('?from=site')).toBe(true);
    expect(isHandoffUrl('?from=other')).toBe(false);
    expect(stripHandoffParam('?from=site')).toBe('');
    expect(stripHandoffParam('?a=1&from=site')).toBe('?a=1');
  });
});
