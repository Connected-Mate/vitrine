import { useRef, useState, type CSSProperties, type JSX } from 'react';
import s from './FeedPreview.module.css';
import { compactFr, plausibleCounts, tokenizeCaption, truncateLinkedIn, truncateX, type Truncated } from './caption';
import { linkedInDocumentLayout, linkedInMediaLayout, MAX_IMAGES, xMediaLayout, type FeedImage } from './layout';
import {
  Avatar, BookmarkIcon, CommentIcon, GlobeIcon, HeartIcon, MoreIcon, ReactionBubbles,
  ReplyIcon, RepostIcon, SendIcon, ShareIcon, ThumbIcon, ViewsIcon,
} from './icons';

export type FeedPreviewProps = {
  network: 'x' | 'linkedin';
  theme: 'dark' | 'light';
  caption: string;
  /** 1 to 4 images, in post order. */
  images: FeedImage[];
  author?: { name: string; handle: string };
  device?: 'mobile' | 'desktop';
  /** LinkedIn only: show the images as a document (PDF) carousel, one page at a time. */
  document?: boolean;
  /**
   * X only: show the images as a grid (3 or 4 images). Each cell in 0..1 of the whole
   * block, in post order; `aspect` = width / height of the block.
   */
  grid?: XGrid;
};

export interface XGrid {
  aspect: number;
  cells: { x: number; y: number; w: number; h: number }[];
}

const DEFAULT_AUTHOR = { name: 'Votre nom', handle: 'vous' };
const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

function CaptionText({ text }: { text: string }) {
  return (
    <>
      {tokenizeCaption(text).map((t, i) => {
        if (t.kind === 'text') return <span key={i}>{t.text}</span>;
        if (t.kind === 'link') return <span key={i} className={s.link} title={t.text}>{t.display}</span>;
        return <span key={i} className={s.link}>{t.text}</span>;
      })}
    </>
  );
}

function Caption({ text, cut, moreLabel, ellipsis, className }: { text: string; cut: Truncated; moreLabel: string; ellipsis: string; className: string }) {
  const [open, setOpen] = useState(false);
  if (!text.trim()) return null;
  const shown = open || !cut.truncated ? text.replace(/\s+$/u, '') : cut.visible;
  return (
    <div className={cx(s.caption, className)} lang="fr">
      <CaptionText text={shown} />
      {cut.truncated && !open && (
        <>
          {ellipsis}
          <button type="button" className={s.more} onClick={() => setOpen(true)} aria-expanded={false}>
            {moreLabel}
          </button>
        </>
      )}
    </div>
  );
}

function Img({ img, index, total, className, style }: { img: FeedImage; index: number; total: number; className?: string; style?: CSSProperties }) {
  return (
    <img
      className={cx(s.img, className)}
      style={style}
      src={img.src}
      width={img.width || undefined}
      height={img.height || undefined}
      alt={total > 1 ? `Image ${index + 1} sur ${total}` : 'Image du post'}
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
}

/* ---------------- X ---------------- */

function XGridMedia({ images, grid }: { images: FeedImage[]; grid: XGrid }) {
  const n = images.length;
  const pct = (v: number) => `${(v * 100).toFixed(4)}%`;
  return (
    <div className={s.xGrid} style={{ aspectRatio: String(grid.aspect) }} data-layout="grid" data-count={n} role="group" aria-label={`${n} images`}>
      {images.map((img, i) => {
        const c = grid.cells[i];
        if (!c) return null;
        return (
          <div key={i} className={s.xCell} style={{ left: pct(c.x), top: pct(c.y), width: pct(c.w), height: pct(c.h) }} data-cell={i + 1}>
            <Img img={img} index={i} total={n} />
          </div>
        );
      })}
    </div>
  );
}

function XMedia({ images, grid }: { images: FeedImage[]; grid?: XGrid }) {
  if (grid && images.length > 1) return <XGridMedia images={images} grid={grid} />;
  const layout = xMediaLayout(images);
  if (layout.kind === 'none') return null;
  const n = images.length;
  if (layout.kind === 'single') {
    return (
      <div className={s.xSingle} style={{ aspectRatio: String(layout.aspect) }} data-layout="single" data-cropped={layout.cropped[0] || undefined}>
        <Img img={images[0]} index={0} total={1} />
      </div>
    );
  }
  return (
    <div
      className={cx(s.xStrip, s.xScroll)}
      data-layout="carousel"
      data-count={n}
      tabIndex={0}
      role="region"
      aria-roledescription="carrousel"
      aria-label={`${n} images, faire défiler`}
    >
      {images.map((img, i) => (
        <div key={i} className={s.xTile} style={{ width: layout.tileWidth, aspectRatio: String(layout.aspect) }} data-cropped={layout.cropped[i] || undefined}>
          <Img img={img} index={i} total={n} />
        </div>
      ))}
    </div>
  );
}

function XStat({ icon, value, label, className }: { icon: JSX.Element; value?: number; label: string; className?: string }) {
  return (
    <span className={cx(s.xStat, className)}>
      {icon}
      {value !== undefined && <span aria-hidden="true">{compactFr(value)}</span>}
      <span className={s.sr}>{value !== undefined ? `${value} ${label}` : label}</span>
    </span>
  );
}

function XPost({ caption, images, author, seed, grid }: { caption: string; images: FeedImage[]; author: { name: string; handle: string }; seed: string; grid?: XGrid }) {
  const c = plausibleCounts(seed);
  const handle = author.handle.replace(/^@/, '');
  return (
    <>
      <Avatar size={40} className={s.xAvatar} />
      <div className={s.xBody}>
        <header className={s.xHead}>
          <span className={s.xName}>{author.name}</span>
          <span className={s.xMeta}>
            <span className={s.xHandle}>{`@${handle}`}</span>
            <span aria-hidden="true"> · </span>
            <time dateTime="PT1M">1 min</time>
          </span>
          <span className={s.xMoreIcon}><MoreIcon size={17} /></span>
        </header>
        <Caption text={caption} cut={truncateX(caption)} ellipsis="… " moreLabel="Afficher plus" className={s.xCaption} />
        <XMedia images={images} grid={grid} />
        <footer className={s.xActions} role="group" aria-label="Réactions">
          <XStat icon={<ReplyIcon />} value={c.replies} label="réponses" />
          <XStat icon={<RepostIcon />} value={c.reposts} label="republications" />
          <XStat icon={<HeartIcon />} value={c.likes} label="J’aime" />
          <XStat icon={<ViewsIcon />} value={c.views} label="vues" />
          <span className={s.xEnd}>
            <XStat icon={<BookmarkIcon />} label="Signet" />
            <XStat icon={<ShareIcon />} label="Partager" />
          </span>
        </footer>
      </div>
    </>
  );
}

/* ---------------- LinkedIn ---------------- */

function LinkedInMedia({ images }: { images: FeedImage[] }) {
  const layout = linkedInMediaLayout(images);
  if (layout.kind === 'none') return null;
  const n = images.length;
  return (
    <div
      className={s.liMedia}
      data-layout={layout.kind}
      data-count={n}
      style={{
        aspectRatio: String(layout.aspect),
        gridTemplateColumns: layout.columns,
        gridTemplateRows: layout.rows,
        gridTemplateAreas: layout.areas.map((a) => `"${a}"`).join(' '),
      }}
    >
      {images.map((img, i) => (
        <div key={i} className={s.liCell} style={{ gridArea: layout.cells[i] }}>
          <Img img={img} index={i} total={n} />
        </div>
      ))}
    </div>
  );
}

/** Index of the slide/page snapped in a horizontal scroller. */
export function useSnapIndex(count: number) {
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const onScroll = () => {
    const el = ref.current;
    if (!el || !el.clientWidth) return;
    setIndex(Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / el.clientWidth))));
  };
  return { index, ref, onScroll };
}

function LinkedInDocument({ images }: { images: FeedImage[] }) {
  const n = images.length;
  const { index, ref, onScroll } = useSnapIndex(n);
  const layout = linkedInDocumentLayout(images, index);
  if (!n) return null;
  return (
    <div className={s.liDoc} data-layout="document" data-count={n}>
      <div className={s.liDocBar}>
        <span className={s.liDocTitle}>Votre document</span>
        <span aria-hidden="true"> · </span>
        <span>{n} pages</span>
      </div>
      <div
        ref={ref}
        className={s.liDocTrack}
        onScroll={onScroll}
        tabIndex={0}
        role="region"
        aria-roledescription="document"
        aria-label={`Document de ${n} pages, faire défiler`}
        style={{ aspectRatio: String(layout.aspect) }}
      >
        {images.map((img, i) => (
          <div key={i} className={s.liDocPage}>
            <Img img={img} index={i} total={n} />
          </div>
        ))}
      </div>
      <div className={s.liDocFoot}>
        <span className={s.liDocCounter} aria-live="polite">{layout.counter}</span>
        <span className={s.liDocProgress} aria-hidden="true">
          <i style={{ width: `${((index + 1) / n) * 100}%` }} />
        </span>
      </div>
    </div>
  );
}

function LinkedInPost({ caption, images, author, seed, device, document }: { caption: string; images: FeedImage[]; author: { name: string; handle: string }; seed: string; device: 'mobile' | 'desktop'; document?: boolean }) {
  const c = plausibleCounts(seed);
  return (
    <>
      <header className={s.liHead}>
        <Avatar size={device === 'mobile' ? 40 : 48} className={s.liAvatar} />
        <div className={s.liWho}>
          <span className={s.liName}>{author.name}</span>
          <span className={s.liSub}>Votre titre</span>
          <span className={s.liSub}>
            <time dateTime="PT1M">1 min</time> · <GlobeIcon size={13} />
            <span className={s.sr}>Visible par tous</span>
          </span>
        </div>
        <span className={s.liMoreIcon}><MoreIcon size={20} /></span>
      </header>
      <Caption text={caption} cut={truncateLinkedIn(caption, device)} ellipsis="" moreLabel="…voir plus" className={s.liCaption} />
      {document && images.length > 1 ? <LinkedInDocument images={images} /> : <LinkedInMedia images={images} />}
      <div className={s.liCounts}>
        <span className={s.liReactions}>
          <ReactionBubbles />
          <span>{c.likes}</span>
          <span className={s.sr}>réactions</span>
        </span>
        <span>
          {c.comments} commentaire{c.comments > 1 ? 's' : ''}
          {c.shares > 0 && ` · ${c.shares} republication${c.shares > 1 ? 's' : ''}`}
        </span>
      </div>
      <footer className={s.liActions} role="group" aria-label="Actions">
        <span><ThumbIcon size={20} /><span className={s.liLabel}>J’aime</span></span>
        <span><CommentIcon size={20} /><span className={s.liLabel}>Commenter</span></span>
        <span><RepostIcon size={20} /><span className={s.liLabel}>Republier</span></span>
        <span><SendIcon size={20} /><span className={s.liLabel}>Envoyer</span></span>
      </footer>
    </>
  );
}

/** How the post will look in the X or LinkedIn feed. Pure preview: only "Afficher plus" and swiping carousels react. */
export function FeedPreview(props: FeedPreviewProps): JSX.Element {
  const { network, theme, caption, author = DEFAULT_AUTHOR, device = 'mobile', document } = props;
  const images = props.images.slice(0, MAX_IMAGES);
  const seed = `post-${images.length}`; // stable: counts must not jump while typing
  const label = network === 'x' ? 'Aperçu du post sur X' : 'Aperçu du post sur LinkedIn';
  return (
    <div className={cx(s.root, s[theme], s[device], network === 'x' ? s.x : s.li)} data-network={network} data-theme={theme} data-device={device}>
      <article className={network === 'x' ? s.xPost : s.liPost} aria-label={label}>
        {network === 'x'
          ? <XPost caption={caption} images={images} author={author} seed={seed} grid={props.grid} />
          : <LinkedInPost caption={caption} images={images} author={author} seed={seed} device={device} document={document} />}
      </article>
    </div>
  );
}

export default FeedPreview;
