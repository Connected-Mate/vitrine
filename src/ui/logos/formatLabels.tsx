import { composition, isGrid, NETWORK_LABEL, type Format } from '../../core/formats';

/** Short names, network included: export checklist, canvas footer, labels. */
export const FORMAT_SHORT: Record<string, string> = {
  'x-single': 'X paysage',
  'x-square': 'X carré',
  'x-portrait': 'X portrait',
  'x-split-2': 'X 2 images',
  'x-split-2-tall': 'X 2 portraits',
  'x-split-3': 'X 3 images',
  'x-split-4': 'X 4 images',
  'instagram-portrait': 'Insta portrait',
  'instagram-tall': 'Insta grand portrait',
  'instagram-square': 'Insta carré',
  'instagram-story': 'Story / Reel',
  'instagram-split-2': 'Insta pano ×2',
  'instagram-split-3': 'Insta pano ×3',
  'instagram-split-4': 'Insta pano ×4',
  'linkedin-square': 'LinkedIn carré',
  'linkedin-landscape': 'LinkedIn paysage',
  'linkedin-portrait': 'LinkedIn portrait',
  'linkedin-carousel': 'LinkedIn carrousel',
  'threads-square': 'Threads carré',
  'threads-portrait': 'Threads portrait',
  'facebook-square': 'Facebook carré',
  'facebook-portrait': 'Facebook portrait',
  'bluesky-landscape': 'Bluesky paysage',
  'bluesky-square': 'Bluesky carré',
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
  'x-single': 'Paysage',
  'x-square': 'Carré',
  'x-portrait': 'Portrait',
  'x-split-2': '2 images',
  'x-split-2-tall': '2 portraits',
  'x-split-3': '3 images',
  'x-split-4': '4 images',
  'instagram-portrait': 'Portrait',
  'instagram-tall': 'Grand',
  'instagram-square': 'Carré',
  'instagram-story': 'Story',
  'instagram-split-2': '2 images',
  'instagram-split-3': '3 images',
  'instagram-split-4': '4 images',
  'linkedin-square': 'Carré',
  'linkedin-landscape': 'Paysage',
  'linkedin-portrait': 'Portrait',
  'linkedin-carousel': 'Document',
  'threads-square': 'Carré',
  'threads-portrait': 'Portrait',
  'facebook-square': 'Carré',
  'facebook-portrait': 'Portrait',
  'bluesky-landscape': 'Paysage',
  'bluesky-square': 'Carré',
  'mastodon-square': 'Carré',
  'youtube-thumbnail': 'Miniature',
  'product-hunt': 'Galerie',
  'dribbble-shot': 'Shot',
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
  if (isGrid(f)) {
    // X, 3 or 4 images: the grid X shows (1 tall + 2 stacked, or 2×2), 2px apart
    const comp = composition(f);
    const gap = 2;
    const H = 12;
    const cw = Math.round((comp.tiles[0].w / comp.H) * H);
    const sh = (H - gap) / 2;
    const at = (v: number, full: number, cell: number) => (v > 0 ? full - cell : 0);
    return (
      <span className="ratio is-grid" style={{ width: 2 * cw + gap, height: H }} data-grid={n}>
        {comp.tiles.map((t, i) => {
          const h = t.h === comp.H ? H : sh;
          return <i key={i} style={{ left: at(t.x, 2 * cw + gap, cw), top: at(t.y, H, h), width: cw, height: h, background: fill }} />;
        })}
      </span>
    );
  }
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
