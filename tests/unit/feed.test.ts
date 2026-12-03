import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { FeedPreview, type FeedPreviewProps } from '../../src/feed/FeedPreview';
import { compactFr, tokenizeCaption, truncateLinkedIn, truncateX } from '../../src/feed/caption';
import { linkedInMediaLayout, xMediaLayout } from '../../src/feed/layout';
import { countX } from '../../src/core/caption';

const img = (w: number, h: number) => ({ src: 'data:image/png;base64,', width: w, height: h });
const render = (p: Partial<FeedPreviewProps>) =>
  renderToString(createElement(FeedPreview, { network: 'x', theme: 'dark', caption: 'Bonjour', images: [img(1600, 1000)], ...p }));

describe('truncateX', () => {
  it('keeps a post of 280 characters or less whole', () => {
    const t = 'a'.repeat(280);
    expect(truncateX(t)).toEqual({ visible: t, truncated: false });
  });
  it('cuts a long post at a word boundary, within the limit', () => {
    const t = 'mot '.repeat(120);
    const r = truncateX(t);
    expect(r.truncated).toBe(true);
    expect(countX(r.visible)).toBeLessThanOrEqual(280);
    expect(r.visible.endsWith('mot')).toBe(true);
  });
  it('never splits an emoji or a link', () => {
    const emo = '🚀'.repeat(200);
    const r = truncateX(emo);
    expect(r.truncated).toBe(true);
    expect(Array.from(r.visible).every((c) => c === '🚀')).toBe(true);
    const url = 'https://exemple.fr/une/adresse/tres/longue/qui/deborde';
    // A link weighs 23: it fits after 250 characters, not after 270.
    expect(truncateX('x '.repeat(125) + url + ' ' + 'fin '.repeat(20)).visible).toContain(url);
    const cut = truncateX('x '.repeat(135) + url + ' ' + 'fin '.repeat(20));
    expect(cut.truncated).toBe(true);
    expect(cut.visible).not.toContain('https');
  });
  it('handles empty text', () => {
    expect(truncateX('')).toEqual({ visible: '', truncated: false });
  });
});

describe('truncateLinkedIn', () => {
  it('keeps three short lines', () => {
    expect(truncateLinkedIn('un\ndeux\ntrois').truncated).toBe(false);
  });
  it('cuts the fourth line', () => {
    const r = truncateLinkedIn('un\ndeux\ntrois\nquatre');
    expect(r).toEqual({ visible: 'un\ndeux\ntrois', truncated: true });
  });
  it('cuts a long paragraph earlier on mobile than on desktop', () => {
    const t = 'Lorem ipsum dolor sit amet '.repeat(20);
    const m = truncateLinkedIn(t, 'mobile');
    const d = truncateLinkedIn(t, 'desktop');
    expect(m.truncated && d.truncated).toBe(true);
    expect(m.visible.length).toBeLessThan(d.visible.length);
    expect(d.visible.length).toBeLessThanOrEqual(3 * 66);
  });
});

describe('tokenizeCaption', () => {
  it('finds links, hashtags and mentions, leaves trailing punctuation as text', () => {
    const t = tokenizeCaption('Voir https://www.exemple.fr/page-tres-longue-pour-tester. #design @alex, c’est#pas');
    expect(t.map((x) => x.kind)).toEqual(['text', 'link', 'text', 'hashtag', 'text', 'mention', 'text']);
    const link = t[1];
    expect(link.kind === 'link' && link.display).toBe('exemple.fr/page-tres-long…');
    expect(t[2].text).toBe('. ');
  });
});

describe('compactFr', () => {
  it('formats like the apps do in French', () => {
    expect(compactFr(318)).toBe('318');
    expect(compactFr(6840)).toBe('6,8 k');
    expect(compactFr(20400)).toBe('20 k');
    expect(compactFr(1_400_000)).toBe('1,4 M');
  });
});

describe('xMediaLayout', () => {
  it('1 image keeps its ratio', () => {
    expect(xMediaLayout([img(1600, 1000)])).toMatchObject({ kind: 'single', aspect: 1.6, cropped: [false] });
  });
  it('1 very tall image is cropped to 3:4', () => {
    expect(xMediaLayout([img(1179, 2556)])).toMatchObject({ kind: 'single', aspect: 0.75, cropped: [true] });
  });
  it('2 images share the width, no scroll', () => {
    const l = xMediaLayout([img(1600, 1000), img(1200, 1200)]);
    expect(l).toMatchObject({ kind: 'strip', aspect: 1, scrollable: false });
    expect(l.tileWidth).toBe('calc((100% - 4px) / 2)');
  });
  it('3 and 4 images become a sideways strip', () => {
    for (const n of [3, 4]) {
      const l = xMediaLayout(Array.from({ length: n }, () => img(900, 1200)));
      expect(l).toMatchObject({ kind: 'strip', aspect: 0.75, scrollable: true, tileWidth: '44%' });
      expect(l.cropped).toHaveLength(n);
    }
  });
  it('more than 4 images keeps the first 4; none gives no media', () => {
    expect(xMediaLayout(Array.from({ length: 6 }, () => img(1, 1))).cropped).toHaveLength(4);
    expect(xMediaLayout([]).kind).toBe('none');
  });
});

describe('linkedInMediaLayout', () => {
  it('maps each count to its LinkedIn layout', () => {
    expect(linkedInMediaLayout([img(1600, 1000)])).toMatchObject({ kind: 'single', aspect: 1.6 });
    expect(linkedInMediaLayout([img(400, 2000)]).aspect).toBe(0.8);
    expect(linkedInMediaLayout([img(1, 1), img(1, 1)])).toMatchObject({ kind: 'pair', areas: ['a b'] });
    expect(linkedInMediaLayout([img(16, 9), img(1, 1), img(1, 1)])).toMatchObject({ kind: 'hero-top', areas: ['a a', 'b c'] });
    expect(linkedInMediaLayout([img(9, 16), img(1, 1), img(1, 1)])).toMatchObject({ kind: 'hero-left', areas: ['a b', 'a c'] });
    expect(linkedInMediaLayout([img(1, 1), img(1, 1), img(1, 1), img(1, 1)])).toMatchObject({ kind: 'grid', cells: ['a', 'b', 'c', 'd'] });
  });
  it('survives broken sizes', () => {
    expect(linkedInMediaLayout([img(0, 0)]).aspect).toBe(1);
  });
});

describe('FeedPreview (server render)', () => {
  it('renders an X article with author, alt texts and counts', () => {
    const html = render({ images: [img(1, 1), img(1, 1), img(1, 1)] });
    expect(html).toContain('<article');
    expect(html).toContain('Aperçu du post sur X');
    expect(html).toContain('Votre nom');
    expect(html).toContain('@vous');
    expect(html).toContain('Image 1 sur 3');
    expect(html).toContain('Image 3 sur 3');
    expect(html).toContain('data-layout="strip"');
  });
  it('shows "Afficher plus" only when the X post is long', () => {
    expect(render({ caption: 'court' })).not.toContain('Afficher plus');
    expect(render({ caption: 'long '.repeat(80) })).toContain('Afficher plus');
  });
  it('renders LinkedIn with title, "…voir plus" and the four actions', () => {
    const html = render({ network: 'linkedin', theme: 'light', caption: 'a\nb\nc\nd\ne', images: [img(1, 1), img(1, 1), img(1, 1), img(1, 1)], author: { name: 'Camille', handle: 'camille' } });
    expect(html).toContain('Camille');
    expect(html).toContain('Votre titre');
    expect(html).toContain('…voir plus');
    for (const a of ['J’aime', 'Commenter', 'Republier', 'Envoyer']) expect(html).toContain(a);
    expect(html).toContain('data-layout="grid"');
  });
  it('accepts no images and an empty caption', () => {
    const html = render({ images: [], caption: '' });
    expect(html).toContain('<article');
    expect(html).not.toContain('<img');
  });
});
