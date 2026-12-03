import type { CSSProperties, ReactNode } from 'react';
import { countX, CAPTION_LIMITS } from '../core/caption';
import { X_FEED } from '../core/formats';
import type { FeedTheme } from '../core/state';

export interface FeedImage {
  src: string;
  width: number;
  height: number;
}

interface FeedProps {
  network: 'x' | 'linkedin' | 'instagram';
  story?: boolean;
  caption: string;
  theme: FeedTheme;
  images: FeedImage[];
  note?: string;
}

const S = ({ children, size = 18 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const ico = {
  reply: <S><path d="M12 4.500c4.700 0 8.500 3.200 8.500 7.300 0 4-3.800 7.200-8.500 7.200-.9 0-1.800-.1-2.600-.3L5 20.500l.9-3.600C4.400 15.600 3.500 13.800 3.500 11.800c0-4.100 3.800-7.300 8.500-7.300z" /></S>,
  repost: <S><path d="M7 7h9a3 3 0 0 1 3 3v5M17 17H8a3 3 0 0 1-3-3V9M4.500 9.500 7 7 4.500 4.500M19.500 14.500 17 17l2.500 2.500" /></S>,
  heart: <S><path d="M12 19.500s-7.500-4.400-7.500-9.700A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600c0 5.300-7.500 9.700-7.500 9.700z" /></S>,
  views: <S><path d="M5 19V11M10 19V5M15 19v-6M20 19V8" /></S>,
  bookmark: <S><path d="M7 4.500h10a1 1 0 0 1 1 1v14l-6-4-6 4v-14a1 1 0 0 1 1-1z" /></S>,
  share: <S><path d="M12 15V4M8 7.500 12 3.500l4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></S>,
  more: <S><circle cx="5.500" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18.500" cy="12" r="1" /></S>,
  globe: <S size={13}><circle cx="12" cy="12" r="8.500" /><path d="M3.500 12h17M12 3.500c2.500 2.300 3.800 5.100 3.800 8.500s-1.300 6.200-3.800 8.500c-2.500-2.300-3.800-5.100-3.800-8.500s1.300-6.200 3.800-8.500z" /></S>,
  like: <S><path d="M7.500 10.500 11 4.500c1.400 0 2.300 1 2.300 2.300 0 .8-.3 2.300-.6 3.200h4.800c1.100 0 2 .9 1.800 2l-1 5.500c-.2 1-1 1.800-2.100 1.800H7.500zM7.500 10.500h-3v8.800h3" /></S>,
  comment: <S><path d="M5 5.500h14a1.500 1.500 0 0 1 1.500 1.500v8.500A1.500 1.500 0 0 1 19 17h-6l-4.500 3.500V17H5a1.500 1.500 0 0 1-1.500-1.500V7A1.500 1.500 0 0 1 5 5.500z" /></S>,
  send: <S><path d="M20.500 3.500 10.500 13.500M20.500 3.500l-6.300 17-3.700-7-7-3.700z" /></S>,
};

function Avatar({ size }: { size: number }) {
  return (
    <span className="fd-avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden="true">
      VN
    </span>
  );
}

/** Cut a caption the way X does in the feed when it runs past the limit. */
export function truncateForX(text: string): { shown: string; cut: boolean } {
  if (countX(text) <= CAPTION_LIMITS.x) return { shown: text, cut: false };
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (countX(text.slice(0, mid)) <= CAPTION_LIMITS.x - 12) lo = mid;
    else hi = mid - 1;
  }
  return { shown: text.slice(0, lo).trimEnd(), cut: true };
}

function Media({ images, className }: { images: FeedImage[]; className: string }) {
  const n = images.length;
  const t = images[0];
  // the seam is drawn to scale: border + gap + border next to a 250px image
  const style = {
    '--n': n,
    '--gap-ratio': X_FEED.gap / X_FEED.tileWidth,
    aspectRatio: n > 1 || !t ? undefined : `${t.width} / ${t.height}`,
  } as CSSProperties;
  return (
    <div className={`${className}${n > 1 ? ' is-multi' : ''}`} style={style} role="img" aria-label={n > 1 ? `Aperçu des ${n} images du post, côte à côte` : 'Aperçu de l’image du post'}>
      {images.map((im, i) => (
        <img key={i} src={im.src} alt="" width={im.width} height={im.height} style={{ aspectRatio: `${im.width} / ${im.height}` }} data-tile={i} draggable={false} />
      ))}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="fd-skel" aria-hidden="true">
      <span className="fd-skel-avatar" />
      <span className="fd-skel-lines">
        <i style={{ width: '38%' }} />
        <i style={{ width: '86%' }} />
        <i style={{ width: '64%' }} />
      </span>
    </div>
  );
}

export function Feed({ network, story, caption, theme, images, note }: FeedProps) {
  const text = caption.trim();
  const placeholder = 'Le texte de ton post apparaîtra ici.';

  if (story) {
    return (
      <div className={`feed feed-story theme-${theme}`} data-testid="feed" data-network="instagram">
        <div className="story">
          <Media images={images} className="story-media" />
          <div className="story-top" aria-hidden="true">
            <span className="story-bar"><i /></span>
            <span className="story-who"><Avatar size={28} /> <b>vous</b> <span>2 h</span></span>
          </div>
        </div>
        <p className="feed-note">Aperçu générique d’une story.</p>
      </div>
    );
  }

  if (network === 'linkedin') {
    const long = text.length > 210 || text.split('\n').length > 3;
    return (
      <div className={`feed feed-li theme-${theme}`} data-testid="feed" data-network="linkedin">
        <Skeleton />
        <article className="li-card" aria-label="Aperçu du post LinkedIn">
          <header className="li-head">
            <Avatar size={46} />
            <div>
              <b>Votre nom</b>
              <span>Votre titre</span>
              <span>2 h · {ico.globe}</span>
            </div>
            <span className="fd-more">{ico.more}</span>
          </header>
          <p className={`li-text${long ? ' is-long' : ''}${text ? '' : ' is-empty'}`}>{text || placeholder}</p>
          {long && <span className="li-more">… plus</span>}
          <Media images={images} className="li-media" />
          <div className="li-counts"><span>128 réactions</span><span>12 commentaires</span></div>
          <footer className="li-actions" aria-hidden="true">
            <span>{ico.like} J’aime</span>
            <span>{ico.comment} Commenter</span>
            <span>{ico.repost} Republier</span>
            <span>{ico.send} Envoyer</span>
          </footer>
        </article>
        <Skeleton />
      </div>
    );
  }

  if (network === 'instagram') {
    return (
      <div className={`feed feed-ig theme-${theme}`} data-testid="feed" data-network="instagram">
        <article className="ig-card" aria-label="Aperçu du post Instagram">
          <header className="ig-head"><Avatar size={32} /> <b>vous</b> <span className="fd-more">{ico.more}</span></header>
          <Media images={images} className="ig-media" />
          <div className="ig-actions" aria-hidden="true">{ico.heart}{ico.reply}{ico.send}<span className="ig-spacer" />{ico.bookmark}</div>
          <p className="ig-likes">128 J’aime</p>
          <p className={`ig-text${text ? '' : ' is-empty'}`}><b>vous</b> {text || placeholder}</p>
        </article>
      </div>
    );
  }

  const { shown, cut } = truncateForX(text);
  return (
    <div className={`feed feed-x theme-${theme}`} data-testid="feed" data-network="x">
      <Skeleton />
      <article className="x-post" aria-label="Aperçu du post X">
        <Avatar size={40} />
        <div className="x-body">
          <header className="x-head">
            <b>Votre nom</b>
            <span>@vous · 2 h</span>
            <span className="fd-more">{ico.more}</span>
          </header>
          <p className={`x-text${text ? '' : ' is-empty'}`}>
            {shown || placeholder}
            {cut && <span className="x-more">… Voir plus</span>}
          </p>
          <Media images={images} className="x-media" />
          <footer className="x-actions" aria-hidden="true">
            <span>{ico.reply} 12</span>
            <span>{ico.repost} 4</span>
            <span>{ico.heart} 128</span>
            <span>{ico.views} 3,2 k</span>
            <span className="x-end">{ico.bookmark}{ico.share}</span>
          </footer>
        </div>
      </article>
      <Skeleton />
      {note && <p className="feed-note">{note}</p>}
    </div>
  );
}
