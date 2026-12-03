import { useState, type CSSProperties, type JSX } from 'react';
import s from './FeedPreview.module.css';
import { compactFr, plausibleCounts, tokenizeCaption, truncateLinkedIn, truncateX, type Truncated } from './caption';
import { linkedInMediaLayout, MAX_IMAGES, xMediaLayout, type FeedImage } from './layout';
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
};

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

function XMedia({ images }: { images: FeedImage[] }) {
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
      className={cx(s.xStrip, layout.scrollable && s.xScroll)}
      data-layout="strip"
      data-count={n}
      tabIndex={layout.scrollable ? 0 : undefined}
      role={layout.scrollable ? 'region' : undefined}
      aria-label={layout.scrollable ? `${n} images, faire défiler` : undefined}
    >
      {images.map((img, i) => (
        <div key={i} className={s.xTile} style={{ width: layout.tileWidth, aspectRatio: String(layout.aspect) }}>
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

function XPost({ caption, images, author, seed }: { caption: string; images: FeedImage[]; author: { name: string; handle: string }; seed: string }) {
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
        <XMedia images={images} />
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

function LinkedInPost({ caption, images, author, seed, device }: { caption: string; images: FeedImage[]; author: { name: string; handle: string }; seed: string; device: 'mobile' | 'desktop' }) {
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
      <LinkedInMedia images={images} />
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

/** How the post will look in the X or LinkedIn feed. Pure preview: nothing is clickable but "Afficher plus". */
export function FeedPreview(props: FeedPreviewProps): JSX.Element {
  const { network, theme, caption, author = DEFAULT_AUTHOR, device = 'mobile' } = props;
  const images = props.images.slice(0, MAX_IMAGES);
  const seed = `post-${images.length}`; // stable: counts must not jump while typing
  const label = network === 'x' ? 'Aperçu du post sur X' : 'Aperçu du post sur LinkedIn';
  return (
    <div className={cx(s.root, s[theme], s[device], network === 'x' ? s.x : s.li)} data-network={network} data-theme={theme} data-device={device}>
      <article className={network === 'x' ? s.xPost : s.liPost} aria-label={label}>
        {network === 'x'
          ? <XPost caption={caption} images={images} author={author} seed={seed} />
          : <LinkedInPost caption={caption} images={images} author={author} seed={seed} device={device} />}
      </article>
    </div>
  );
}

export default FeedPreview;
