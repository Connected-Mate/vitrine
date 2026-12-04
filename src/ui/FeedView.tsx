import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { isGrid, type Composition, type Format, type Network } from '../core/formats';
import type { FeedTheme, Style } from '../core/state';
import type { SourceImage } from '../render/card';
import { renderOptsFor, type Renderer, type RenderOpts } from '../render/renderer';
import { makeCanvas } from '../render/util';
import { FeedPreview } from '../feed/FeedPreview';
import { InstagramFeed, type FeedImage } from './Feed';
import type { Clock } from './Stage';

interface FeedViewProps {
  format: Format;
  /** Kept for callers; the mock is chosen from `format` itself. */
  network?: Exclude<Network, 'web'>;
  comp: Composition;
  style: Style;
  src: SourceImage;
  renderer: Renderer;
  clock: MutableRefObject<Clock>;
  caption: string;
  theme: FeedTheme;
  fontEpoch: number;
  /** Extra render options (second image, stacked images), as on the canvas. */
  opts?: RenderOpts;
}

type Mock = 'x' | 'linkedin' | 'instagram';

/**
 * Which feed mock shows a format, and a short note when it is only the closest one.
 * Threads, Bluesky and Mastodon lay images out like X; Facebook like LinkedIn.
 */
export function feedMockFor(f: Format): { mock: Mock; note?: string } {
  switch (f.network) {
    case 'x':
    case 'linkedin':
    case 'instagram':
      return { mock: f.network };
    case 'threads':
      return { mock: 'x', note: 'Aperçu proche : Threads montre l’image comme X.' };
    case 'bluesky':
      return { mock: 'x', note: 'Aperçu proche : Bluesky montre l’image comme X.' };
    case 'mastodon':
      return { mock: 'x', note: 'Aperçu proche : Mastodon montre l’image comme X.' };
    case 'facebook':
      return { mock: 'linkedin', note: 'Aperçu proche : Facebook montre l’image comme LinkedIn.' };
    case 'youtube':
      return { mock: 'x', note: 'Aperçu générique : la miniature partagée dans un post X.' };
    case 'appstore':
    case 'googleplay':
      return { mock: 'x', note: 'Aperçu générique : la page de la boutique n’est pas simulée, voici l’image partagée dans un post X.' };
    default:
      return { mock: 'x', note: 'Aperçu générique : l’image partagée dans un post X.' };
  }
}

/** Longest side of the images shown in the feed preview (they are displayed small). */
const FEED_MAX_SIDE = 1100;

/** Renders the post's images (same renderer, a still frame) and shows them inside a mock feed. */
export function FeedView({ format, comp, style, src, renderer, clock, caption, theme, fontEpoch, opts }: FeedViewProps) {
  const [images, setImages] = useState<FeedImage[]>([]);
  const urls = useRef<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    const id = setTimeout(async () => {
      const k = Math.min(1, FEED_MAX_SIDE / Math.max(comp.tiles[0].w, comp.tiles[0].h));
      const full = makeCanvas(comp.W * k, comp.H * k);
      renderer.render(full, style, src, clock.current.t, { ...renderOptsFor(comp), ...opts });
      const next: FeedImage[] = [];
      const made: string[] = [];
      for (const r of comp.tiles) {
        const tile = makeCanvas(r.w * k, r.h * k);
        tile.getContext('2d')!.drawImage(full, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, tile.width, tile.height);
        const blob = await new Promise<Blob | null>((res) => tile.toBlob(res, 'image/jpeg', 0.9));
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        made.push(url);
        next.push({ src: url, width: r.w, height: r.h });
      }
      if (cancelled) {
        made.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      const old = urls.current;
      urls.current = made;
      setImages(next);
      setTimeout(() => old.forEach((u) => URL.revokeObjectURL(u)), 500);
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [comp, style, src, renderer, clock, fontEpoch, opts]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const { mock, note } = feedMockFor(format);
  const story = format.id === 'instagram-story';

  return (
    <div className={`feed-scroll theme-${theme}`} data-testid="feed-view" data-mock={mock}>
      {images.length > 0 ? (
        mock === 'instagram' ? (
          <InstagramFeed story={story} safe={story ? format.safe : undefined} caption={caption} theme={theme} images={images} />
        ) : (
          <div className="feed-host">
            <FeedPreview
              network={mock}
              theme={theme}
              caption={caption}
              images={images}
              document={mock === 'linkedin' && format.splitKind === 'document'}
              grid={
                mock === 'x' && isGrid(format)
                  ? { aspect: comp.W / comp.H, cells: comp.tiles.map((t) => ({ x: t.x / comp.W, y: t.y / comp.H, w: t.w / comp.W, h: t.h / comp.H })) }
                  : undefined
              }
            />
            {note && <p className="feed-note">{note}</p>}
          </div>
        )
      ) : (
        <p className="feed-loading">Préparation de l’aperçu…</p>
      )}
    </div>
  );
}
