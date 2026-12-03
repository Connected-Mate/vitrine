import './logos.css';
import type { Network } from '../../core/formats';
import { NETWORK_LABEL } from '../../core/formats';
import { LOGO_PATHS, type LogoSlug } from './paths';

/** Which logo labels each network. "web" has no brand: a plain globe drawn here. */
const SLUG: Record<Network, LogoSlug | null> = {
  x: 'x',
  instagram: 'instagram',
  linkedin: 'linkedin',
  threads: 'threads',
  facebook: 'facebook',
  bluesky: 'bluesky',
  mastodon: 'mastodon',
  youtube: 'youtube',
  producthunt: 'producthunt',
  dribbble: 'dribbble',
  github: 'github',
  appstore: 'appstore',
  googleplay: 'googleplay',
  web: null,
};

interface Props {
  network: Network;
  /** Side in CSS pixels. */
  size?: number;
  /**
   * Accessible name. Leave it out when the network is already named next to the logo:
   * the logo is then decorative (aria-hidden).
   */
  title?: string | true;
  className?: string;
}

/**
 * A network's logo, unmodified, in one colour (currentColor), as a label in the app UI.
 * Never drawn on exported visuals.
 */
export function NetworkLogo({ network, size = 12, title, className }: Props) {
  const slug = SLUG[network];
  const name = title === true ? NETWORK_LABEL[network] : title;
  const a11y = name ? { role: 'img', 'aria-label': name } : { 'aria-hidden': true as const };
  return (
    <svg
      className={className ? `net-logo ${className}` : 'net-logo'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      focusable="false"
      data-logo={network}
      {...a11y}
    >
      {name && <title>{name}</title>}
      {slug ? (
        <path d={LOGO_PATHS[slug]} />
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M2.5 12h19M12 2.5c2.6 2.7 3.9 5.9 3.9 9.5s-1.3 6.8-3.9 9.5c-2.6-2.7-3.9-5.9-3.9-9.5s1.3-6.8 3.9-9.5z" />
        </g>
      )}
    </svg>
  );
}

export default NetworkLogo;
