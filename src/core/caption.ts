export const CAPTION_LIMITS = { x: 280, linkedin: 3000, instagram: 2200 } as const;
export type CaptionNetwork = keyof typeof CAPTION_LIMITS;

const URL_RE = /https?:\/\/[^\s]+/gi;
const X_URL_WEIGHT = 23;

function isLightCodePoint(cp: number): boolean {
  // Ranges X counts as one character (Latin, punctuation…); everything else counts double.
  return (
    (cp >= 0 && cp <= 4351) ||
    (cp >= 8192 && cp <= 8205) ||
    (cp >= 8208 && cp <= 8223) ||
    (cp >= 8242 && cp <= 8247)
  );
}

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

/** Length the way X counts it: links are 23, emoji and CJK count double. */
export function countX(text: string): number {
  const normalized = text.normalize('NFC');
  let total = 0;
  let rest = normalized;
  const urls = normalized.match(URL_RE);
  if (urls) {
    total += urls.length * X_URL_WEIGHT;
    rest = normalized.replace(URL_RE, '');
  }
  const graphemes = segmenter ? Array.from(segmenter.segment(rest), (s) => s.segment) : Array.from(rest);
  for (const g of graphemes) {
    if (/\p{Extended_Pictographic}/u.test(g)) {
      total += 2;
      continue;
    }
    for (const ch of g) total += isLightCodePoint(ch.codePointAt(0)!) ? 1 : 2;
  }
  return total;
}

/** Plain length (LinkedIn, Instagram): UTF-16 units, as their composers count. */
export function countPlain(text: string): number {
  return text.length;
}

export interface CaptionStatus {
  network: CaptionNetwork;
  count: number;
  limit: number;
  remaining: number;
  over: boolean;
}

export function captionStatus(text: string, network: CaptionNetwork): CaptionStatus {
  const count = network === 'x' ? countX(text) : countPlain(text);
  const limit = CAPTION_LIMITS[network];
  return { network, count, limit, remaining: limit - count, over: count > limit };
}
