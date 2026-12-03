import type { SceneBackground, SceneId } from './types';
import { tiltedDots } from './tiltedDots';
import { floatingMesh } from './floatingMesh';
import { bannerAscii } from './bannerAscii';
import { layeredBars } from './layeredBars';
import { lightArc } from './lightArc';
import { ditherPixels } from './ditherPixels';
import { autoTint } from './autoTint';
import { wallpaper } from './wallpaper';
import { plain, poster, dotPaper, halftone } from './flat';
import { picture } from './picture';

export type { SceneBackground, SceneOpts, SceneId } from './types';
export { LOOP_SECONDS } from './util';
export { AUTO_PALETTE, autoPaletteOf } from './autoTint';
export { onPictureLoad, pictureReady, drawCover, PICTURES } from './picture';

export const backgrounds: SceneBackground[] = [tiltedDots, floatingMesh, bannerAscii, layeredBars, lightArc, ditherPixels, autoTint, wallpaper, plain, picture, poster, dotPaper, halftone];

/** Background by id; falls back to the first one for unknown ids. */
export function getBackground(id: SceneId | string): SceneBackground {
  return backgrounds.find((b) => b.id === id) ?? backgrounds[0];
}
