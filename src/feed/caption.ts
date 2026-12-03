import { countX } from '../core/caption';

/** A piece of caption text: plain, or a link / hashtag / mention the network colours. */
export type CaptionToken =
  | { kind: 'text'; text: string }
  | { kind: 'link'; text: string; display: string }
  | { kind: 'hashtag'; text: string }
  | { kind: 'mention'; text: string };

const TOKEN_RE =
  /(https?:\/\/[^\s]+|www\.[^\s]+|(?<![\p{L}\p{N}_&])#[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*|(?<![\p{L}\p{N}_])@[A-Za-z0-9_]{1,15})/gu;

/** How X shows a link: no protocol, no www, cut with an ellipsis past 25 characters. */
export function displayUrl(url: string): string {
  const bare = url.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  const chars = Array.from(bare);
  return chars.length > 25 ? chars.slice(0, 25).join('') + '…' : bare;
}

function splitTrailingPunct(url: string): [string, string] {
  const m = url.match(/[.,;:!?)\]»"'’]+$/u);
  return m ? [url.slice(0, -m[0].length), m[0]] : [url, ''];
}

export function tokenizeCaption(text: string): CaptionToken[] {
  const out: CaptionToken[] = [];
  let last = 0;
  const push = (t: string) => {
    if (!t) return;
    const prev = out[out.length - 1];
    if (prev && prev.kind === 'text') prev.text += t;
    else out.push({ kind: 'text', text: t });
  };
  for (const m of text.matchAll(TOKEN_RE)) {
    const raw = m[0];
    const at = m.index ?? 0;
    push(text.slice(last, at));
    if (raw.startsWith('#')) out.push({ kind: 'hashtag', text: raw });
    else if (raw.startsWith('@')) out.push({ kind: 'mention', text: raw });
    else {
      const [url, tail] = splitTrailingPunct(raw);
      out.push({ kind: 'link', text: url, display: displayUrl(url) });
      push(tail);
    }
    last = at + raw.length;
  }
  push(text.slice(last));
  return out;
}

export interface Truncated {
  /** Text shown before the "more" control. */
  visible: string;
  truncated: boolean;
}

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('fr', { granularity: 'grapheme' }) : null;
const graphemes = (s: string) => (segmenter ? Array.from(segmenter.segment(s), (g) => g.segment) : Array.from(s));

/** Never end inside a link: back up to the start of the URL it would cut. */
function avoidCutUrl(text: string, end: number): number {
  for (const m of text.matchAll(/https?:\/\/[^\s]+|www\.[^\s]+/gi)) {
    const s = m.index ?? 0;
    if (s < end && end < s + m[0].length) return s;
  }
  return end;
}

/** Back up to the last space if it is not too far, so a word is never cut in half. */
function backToWord(text: string, end: number, maxBack: number): number {
  const slice = text.slice(0, end);
  const ws = Math.max(slice.lastIndexOf(' '), slice.lastIndexOf('\n'));
  if (end < text.length && !/\s/.test(text[end]) && ws > 0 && end - ws <= maxBack) return ws;
  return end;
}

function finish(text: string, end: number): Truncated {
  const visible = text.slice(0, end).replace(/[\s.,;:…-]+$/u, '');
  return { visible, truncated: true };
}

/** X timeline: posts longer than 280 (X-weighted) characters show the first ~280 then "… Afficher plus". */
export const X_FEED_LIMIT = 280;

export function truncateX(text: string, limit = X_FEED_LIMIT): Truncated {
  const clean = text.replace(/\s+$/u, '');
  if (countX(clean) <= limit) return { visible: clean, truncated: false };
  const g = graphemes(clean);
  let lo = 0;
  let hi = g.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (countX(g.slice(0, mid).join('')) <= limit) lo = mid;
    else hi = mid - 1;
  }
  let end = g.slice(0, lo).join('').length;
  end = avoidCutUrl(clean, end);
  end = backToWord(clean, end, 30);
  return finish(clean, end);
}

/** LinkedIn feed: about 3 lines, then "…voir plus". Line width is estimated in characters. */
export const LINKEDIN_LINES = 3;
export const LINKEDIN_CHARS_PER_LINE = { mobile: 40, desktop: 66 } as const;

export function truncateLinkedIn(text: string, device: 'mobile' | 'desktop' = 'desktop', maxLines = LINKEDIN_LINES): Truncated {
  const clean = text.replace(/\s+$/u, '');
  const perLine = LINKEDIN_CHARS_PER_LINE[device];
  const paragraphs = clean.split('\n');
  let used = 0;
  let offset = 0;
  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    const len = graphemes(p).length;
    const lines = Math.max(1, Math.ceil(len / perLine));
    if (used + lines <= maxLines) {
      used += lines;
      offset += p.length + 1;
      continue;
    }
    // This paragraph overflows: keep what fits, minus room for "…voir plus" on the last line.
    const room = (maxLines - used) * perLine - 12;
    if (room <= 0) return finish(clean, Math.max(0, offset - 1));
    const g = graphemes(p).slice(0, room).join('');
    let end = offset + g.length;
    end = avoidCutUrl(clean, end);
    end = backToWord(clean, end, 20);
    return finish(clean, end);
  }
  return { visible: clean, truncated: false };
}

/** Stable small engagement numbers so a preview does not change on every render. */
export function plausibleCounts(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const r = (n: number) => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) % n;
  };
  const likes = 40 + r(320);
  return {
    replies: 2 + r(18),
    reposts: 2 + r(14),
    likes,
    views: likes * (28 + r(40)),
    comments: 1 + r(14),
    shares: r(6),
  };
}

const NNBSP = ' ';
/** French compact numbers like X and LinkedIn show them: 318, 6,8 k, 20 k, 1,4 M. */
export function compactFr(n: number): string {
  if (n < 1000) return String(n);
  const [div, unit] = n < 1_000_000 ? [1000, 'k'] : [1_000_000, 'M'];
  const v = n / div;
  const s = v >= 10 ? String(Math.floor(v)) : (Math.floor(v * 10) / 10).toString().replace('.', ',');
  return `${s}${NNBSP}${unit}`;
}
