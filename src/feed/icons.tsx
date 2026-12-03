import type { ReactNode } from 'react';

/** Generic line icons drawn for the preview (no network artwork). */
function Icon({ children, size = 18, stroke = 1.75 }: { children: ReactNode; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

type P = { size?: number };

export const ReplyIcon = ({ size }: P) => (
  <Icon size={size}><path d="M9.5 4.5h4.8a6.2 6.2 0 0 1 .4 12.4l-5.2 3.6v-3.6a6.2 6.2 0 0 1 0-12.4z" /></Icon>
);
export const RepostIcon = ({ size }: P) => (
  <Icon size={size}>
    <path d="M4.5 8 7.5 5l3 3M7.5 5.5v9a3 3 0 0 0 3 3h3.5" />
    <path d="M19.5 16l-3 3-3-3M16.5 18.5v-9a3 3 0 0 0-3-3H10" />
  </Icon>
);
export const HeartIcon = ({ size }: P) => (
  <Icon size={size}><path d="M12 19.6s-7.6-4.5-7.6-10A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.6 2.2c0 5.5-7.6 10-7.6 10z" /></Icon>
);
export const ViewsIcon = ({ size }: P) => (
  <Icon size={size}><path d="M5 19.5V12M9.7 19.5V4.5M14.3 19.5V9M19 19.5v-5" /></Icon>
);
export const BookmarkIcon = ({ size }: P) => (
  <Icon size={size}><path d="M6.5 4h11v16l-5.5-4-5.5 4z" /></Icon>
);
export const ShareIcon = ({ size }: P) => (
  <Icon size={size}><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 14.5v3.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3.5" /></Icon>
);
export const MoreIcon = ({ size }: P) => (
  <svg width={size ?? 18} height={size ?? 18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    <circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" />
  </svg>
);
export const GlobeIcon = ({ size = 14 }: P) => (
  <Icon size={size} stroke={1.6}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z" />
  </Icon>
);
export const ThumbIcon = ({ size }: P) => (
  <Icon size={size}><path d="M7.5 10.5 11 4c1.5 0 2.4 1 2.4 2.4 0 .8-.3 2.3-.6 3.2h5.1c1.2 0 2 1 1.8 2.1l-1.1 5.8c-.2 1-1.1 1.8-2.1 1.8H7.5zM7.5 10.5H4.2v8.8h3.3" /></Icon>
);
export const CommentIcon = ({ size }: P) => (
  <Icon size={size}><path d="M4 6.5A2 2 0 0 1 6 4.5h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6.5L7 20v-3.5H6a2 2 0 0 1-2-2z" /></Icon>
);
export const SendIcon = ({ size }: P) => (
  <Icon size={size}><path d="M20.5 3.5 10.6 13.4M20.5 3.5l-6.2 17-3.7-7.1-7.1-3.7z" /></Icon>
);

/** Small coloured reaction bubbles (generic thumb, heart, spark). */
export function ReactionBubbles() {
  const ring = 'var(--li-card)';
  return (
    <svg width="46" height="18" viewBox="0 0 46 18" aria-hidden="true" focusable="false">
      <circle cx="9" cy="9" r="8" fill="#378fe9" stroke={ring} strokeWidth="1.5" />
      <path d="M5.7 8.4h1.6v4.1H5.7zM7.8 8.4l1.7-3c.8 0 1.2.5 1.2 1.2l-.3 1.5h2.2c.6 0 1 .5.9 1l-.5 2.6c-.1.5-.5.8-1 .8H7.8z" fill="#fff" />
      <circle cx="23" cy="9" r="8" fill="#df704d" stroke={ring} strokeWidth="1.5" />
      <path d="M23 13s-3.6-2.1-3.6-4.6a1.9 1.9 0 0 1 3.6-.9 1.9 1.9 0 0 1 3.6.9C26.6 10.9 23 13 23 13z" fill="#fff" />
      <circle cx="37" cy="9" r="8" fill="#6dae4f" stroke={ring} strokeWidth="1.5" />
      <path d="m37 4.6 1.2 3 3.1.3-2.4 2 .8 3-2.7-1.6-2.7 1.6.8-3-2.4-2 3.1-.3z" fill="#fff" />
    </svg>
  );
}

/** Neutral person placeholder: a soft disc with head-and-shoulders, no face. */
export function Avatar({ size, className }: { size: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="fpAvatarBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9aa4b1" />
          <stop offset="1" stopColor="#6b7684" />
        </linearGradient>
        <clipPath id="fpAvatarClip"><circle cx="24" cy="24" r="24" /></clipPath>
      </defs>
      <g clipPath="url(#fpAvatarClip)">
        <rect width="48" height="48" fill="url(#fpAvatarBg)" />
        <circle cx="24" cy="19" r="8.5" fill="#e7eaee" />
        <path d="M7 48c1.5-10 8.5-15.5 17-15.5S39.5 38 41 48z" fill="#e7eaee" />
      </g>
    </svg>
  );
}
