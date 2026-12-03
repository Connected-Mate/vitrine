import { NETWORK_LABEL, type Format } from '../../core/formats';

/** Short names, network included: export checklist, canvas footer, labels. */
export const FORMAT_SHORT: Record<string, string> = {
  'x-single': 'X 16:9',
  'x-portrait': 'X 4:5',
  'x-split-2': 'X ×2',
  'x-split-2-tall': 'X ×2 haut',
  'x-split-3': 'X ×3',
  'x-split-4': 'X ×4',
  'instagram-portrait': 'Insta 4:5',
  'instagram-tall': 'Insta 3:4',
  'instagram-square': 'Insta carré',
  'instagram-story': 'Story / Reel',
  'instagram-split-2': 'Insta pano ×2',
  'instagram-split-3': 'Insta pano ×3',
  'instagram-split-4': 'Insta pano ×4',
  'linkedin-square': 'LinkedIn carré',
  'linkedin-landscape': 'LinkedIn lien',
  'linkedin-portrait': 'LinkedIn 4:5',
  'linkedin-carousel': 'LinkedIn carrousel',
  'threads-portrait': 'Threads 4:5',
  'facebook-portrait': 'Facebook 4:5',
  'bluesky-landscape': 'Bluesky 16:9',
  'mastodon-square': 'Mastodon carré',
  'youtube-thumbnail': 'YouTube miniature',
  'product-hunt': 'Product Hunt',
  'dribbble-shot': 'Dribbble 4:3',
  'github-social': 'GitHub aperçu',
  'appstore-69': 'App Store 6,9″',
  'appstore-63': 'App Store 6,3″',
  'googleplay-feature': 'Google Play bannière',
  'open-graph': 'Open Graph',
};

/** Even shorter names for the format tiles, where the logo already says the network. */
export const FORMAT_TILE: Record<string, string> = {
  'x-single': '16:9',
  'x-portrait': '4:5',
  'x-split-2': '×2',
  'x-split-2-tall': '×2 haut',
  'x-split-3': '×3',
  'x-split-4': '×4',
  'instagram-portrait': '4:5',
  'instagram-tall': '3:4',
  'instagram-square': 'Carré',
  'instagram-story': 'Story',
  'instagram-split-2': 'Pano ×2',
  'instagram-split-3': 'Pano ×3',
  'instagram-split-4': 'Pano ×4',
  'linkedin-square': 'Carré',
  'linkedin-landscape': 'Lien',
  'linkedin-portrait': '4:5',
  'linkedin-carousel': 'Pages ×3',
  'threads-portrait': '4:5',
  'facebook-portrait': '4:5',
  'bluesky-landscape': '16:9',
  'mastodon-square': 'Carré',
  'youtube-thumbnail': '16:9',
  'product-hunt': 'Galerie',
  'dribbble-shot': '4:3',
  'github-social': 'Aperçu',
  'appstore-69': '6,9″',
  'appstore-63': '6,3″',
  'googleplay-feature': 'Bannière',
  'open-graph': 'Lien',
};

export const shortName = (f: Format) => FORMAT_SHORT[f.id] ?? `${NETWORK_LABEL[f.network]} ${f.name}`;
export const tileName = (f: Format) => FORMAT_TILE[f.id] ?? f.name;

/** The format's shape, drawn inside the tile's swatch (one block per image of a split). */
export function RatioSwatch({ f, fill }: { f: Format; fill: string }) {
  const n = f.split ?? 1;
  const maxH = 12;
  const maxW = 32;
  const s = Math.min(maxH / f.h, (maxW - (n - 1) * 2) / (n * f.w));
  const w = Math.max(3, Math.round(f.w * s));
  const h = Math.max(5, Math.round(f.h * s));
  return (
    <span className="ratio">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} style={{ width: w, height: h, background: fill }} />
      ))}
    </span>
  );
}
