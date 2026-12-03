import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { Composition, Format, Network } from '../core/formats';
import type { FeedTheme, Style } from '../core/state';
import type { SourceImage } from '../render/card';
import { renderOptsFor, type Renderer } from '../render/renderer';
import { makeCanvas } from '../render/util';
import { FeedPreview } from '../feed/FeedPreview';
import { InstagramFeed, type FeedImage } from './Feed';
import type { Clock } from './Stage';

interface FeedViewProps {
  format: Format;
  network: Exclude<Network, 'web'>;
  comp: Composition;
  style: Style;
  src: SourceImage;
  renderer: Renderer;
  clock: MutableRefObject<Clock>;
  caption: string;
  theme: FeedTheme;
  fontEpoch: number;
}

/** Longest side of the images shown in the feed preview (they are displayed small). */
const FEED_MAX_SIDE = 1100;

/** Renders the post's images (same renderer, a still frame) and shows them inside a mock feed. */
export function FeedView({ format, network, comp, style, src, renderer, clock, caption, theme, fontEpoch }: FeedViewProps) {
  const [images, setImages] = useState<FeedImage[]>([]);
  const urls = useRef<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    const id = setTimeout(async () => {
      const k = Math.min(1, FEED_MAX_SIDE / Math.max(comp.tiles[0].w, comp.tiles[0].h));
      const full = makeCanvas(comp.W * k, comp.H * k);
      renderer.render(full, style, src, clock.current.t, renderOptsFor(comp));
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
  }, [comp, style, src, renderer, clock, fontEpoch]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const note = format.network === 'web' ? 'Aperçu générique : l’image partagée dans un post X.' : undefined;

  return (
    <div className={`feed-scroll theme-${theme}`} data-testid="feed-view">
      {images.length > 0 ? (
        network === 'instagram' ? (
          <InstagramFeed story={format.id === 'instagram-story'} caption={caption} theme={theme} images={images} />
        ) : (
          <div className="feed-host">
            <FeedPreview network={network} theme={theme} caption={caption} images={images} />
            {note && <p className="feed-note">{note}</p>}
          </div>
        )
      ) : (
        <p className="feed-loading">Préparation de l’aperçu…</p>
      )}
    </div>
  );
}
