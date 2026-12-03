import { describe, expect, it } from 'vitest';
import { CAPTION_LIMITS, captionStatus, countPlain, countX } from '../../src/core/caption';

describe('caption counters', () => {
  it('limits are X 280 and LinkedIn 3000', () => {
    expect(CAPTION_LIMITS.x).toBe(280);
    expect(CAPTION_LIMITS.linkedin).toBe(3000);
  });

  it('counts plain Latin text one per character', () => {
    expect(countX('Bonjour à tous')).toBe(14);
    expect(countPlain('Bonjour à tous')).toBe(14);
  });

  it('counts a link as 23 on X whatever its length', () => {
    const t = 'Voir https://exemple.fr/un/chemin/tres/long/qui/depasse/vingt-trois';
    expect(countX(t)).toBe(5 + 23);
  });

  it('counts emoji and CJK double on X', () => {
    expect(countX('🚀')).toBe(2);
    expect(countX('👩‍💻')).toBe(2);
    expect(countX('日本')).toBe(4);
  });

  it('flags captions over the limit', () => {
    const long = 'a'.repeat(281);
    expect(captionStatus(long, 'x')).toMatchObject({ count: 281, over: true, remaining: -1 });
    expect(captionStatus(long, 'linkedin')).toMatchObject({ count: 281, over: false, remaining: 2719 });
    expect(captionStatus('a'.repeat(3001), 'linkedin').over).toBe(true);
    expect(captionStatus('a'.repeat(280), 'x').over).toBe(false);
  });

  it('empty caption', () => {
    expect(captionStatus('', 'x')).toMatchObject({ count: 0, over: false });
  });
});
