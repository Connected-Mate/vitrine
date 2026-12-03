import { useRef, useState, type ReactNode } from 'react';
import type { FeedTheme } from '../core/state';
import { instagramMediaLayout } from '../feed/layout';
import './Feed.css';

/**
 * Instagram mock (post and story). X and LinkedIn use the feed module
 * (src/feed/FeedPreview), which only covers those two networks.
 */

export interface FeedImage {
  src: string;
  width: number;
  height: number;
}

interface Props {
  story?: boolean;
  /** Story: bands covered by Instagram's own interface, in exported pixels (1080×1920). */
  safe?: { top: number; bottom: number };
  caption: string;
  theme: FeedTheme;
  images: FeedImage[];
}

const S = ({ children }: { children: ReactNode }) => (
  <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const heart = <S><path d="M12 19.5s-7.5-4.4-7.5-9.7A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6c0 5.3-7.5 9.7-7.5 9.7z" /></S>;
const bubble = <S><path d="M12 4.5c4.7 0 8.5 3.2 8.5 7.3 0 4-3.8 7.2-8.5 7.2-.9 0-1.8-.1-2.6-.3L5 20.5l.9-3.6C4.4 15.6 3.5 13.8 3.5 11.8c0-4.1 3.8-7.3 8.5-7.3z" /></S>;
const send = <S><path d="M20.5 3.5 10.5 13.5M20.5 3.5l-6.3 17-3.7-7-7-3.7z" /></S>;
const bookmark = <S><path d="M7 4.5h10a1 1 0 0 1 1 1v14l-6-4-6 4v-14a1 1 0 0 1 1-1z" /></S>;
const more = <S><circle cx="5.5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18.5" cy="12" r="1" /></S>;

function Avatar({ size }: { size: number }) {
  return (
    <span className="fd-avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden="true">
      VN
    </span>
  );
}

/** Swipeable slides with a "1/3" badge and dots under the image, like the app. */
function IgCarousel({ images }: { images: FeedImage[] }) {
  const layout = instagramMediaLayout(images);
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const n = images.length;
  const onScroll = () => {
    const el = ref.current;
    if (el && el.clientWidth) setIndex(Math.max(0, Math.min(n - 1, Math.round(el.scrollLeft / el.clientWidth))));
  };
  if (layout.kind === 'single') {
    return (
      <div className="ig-media" style={{ aspectRatio: String(layout.aspect) }} data-layout="single">
        <img src={images[0].src} alt="Image du post" width={images[0].width} height={images[0].height} className="ig-img" />
      </div>
    );
  }
  return (
    <>
      <div className="ig-media" style={{ aspectRatio: String(layout.aspect) }} data-layout="carousel" data-count={n}>
        <div ref={ref} className="ig-track" onScroll={onScroll} tabIndex={0} role="region" aria-roledescription="carrousel" aria-label={`${n} images, faire défiler`}>
          {images.map((im, i) => (
            <img key={i} src={im.src} alt={`Image ${i + 1} sur ${n}`} width={im.width} height={im.height} className="ig-slide" draggable={false} />
          ))}
        </div>
        <span className="ig-count" aria-hidden="true">{index + 1}/{n}</span>
      </div>
      <div className="ig-dots" aria-hidden="true">
        {Array.from({ length: layout.dots }, (_, i) => <i key={i} className={i === index ? 'is-on' : undefined} />)}
      </div>
    </>
  );
}

export function InstagramFeed({ story, safe, caption, theme, images }: Props) {
  const text = caption.trim();
  const im = images[0];
  if (story) {
    return (
      <div className={`feed feed-story theme-${theme}`} data-testid="feed" data-network="instagram">
        <div className="story" aria-label="Aperçu de la story Instagram" role="img">
          {im && <img src={im.src} alt="" width={im.width} height={im.height} className="story-img" />}
          <div className="story-top" aria-hidden="true">
            <span className="story-bar"><i /></span>
            <span className="story-who"><Avatar size={28} /> <b>vous</b> <span>2 h</span></span>
          </div>
          {safe && (
            <div className="story-reply" aria-hidden="true" style={{ height: `${(safe.bottom / 1920) * 100}%` }}>
              <span>Envoyer un message</span>
              {heart}
              {send}
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className={`feed feed-ig theme-${theme}`} data-testid="feed" data-network="instagram">
      <article className="ig-card" aria-label="Aperçu du post Instagram">
        <header className="ig-head"><Avatar size={32} /> <b>vous</b> <span className="fd-more">{more}</span></header>
        {im && <IgCarousel images={images} />}
        <div className="ig-actions" aria-hidden="true">{heart}{bubble}{send}<span className="ig-spacer" />{bookmark}</div>
        <p className="ig-likes">128 J’aime</p>
        <p className={`ig-text${text ? '' : ' is-empty'}`}><b>vous</b> {text || 'Le texte de ton post apparaîtra ici.'}</p>
      </article>
    </div>
  );
}
