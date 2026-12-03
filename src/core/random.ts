import { getBackground } from '../scenes';
import { applyScene, SCENES, type Style } from './state';

/** Scenes whose window stays straight (the recipe says so). */
const STRAIGHT = new Set(['hero', 'poster', 'series', 'detail', 'compare']);

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * "Au hasard": another scene, one of its palettes, and small variations of
 * tilt, zoom, position and shadow that stay inside ranges that always look good.
 * The user's words (headline, subline, badge, text on/off) and their points
 * (loupe detail, pointer) are kept.
 */
export function randomizeStyle(style: Style, tall: boolean, rnd: () => number = Math.random): Style {
  const pool = SCENES.filter((s) => s.id !== style.scene);
  const scene = pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))] ?? SCENES[0];
  const next = applyScene(style, scene.id, tall);
  const jitter = (amp: number) => (rnd() * 2 - 1) * amp;
  const palettes = getBackground(next.bg).palettes;
  next.palette = palettes[Math.min(palettes.length - 1, Math.floor(rnd() * palettes.length))]?.name ?? '';
  const tilted = next.rotX !== 0 || next.rotY !== 0;
  if (tilted) {
    next.rotX = clamp(next.rotX + jitter(4), -28, 28);
    next.rotY = clamp(next.rotY + jitter(5), -28, 28);
    next.rotZ = clamp(next.rotZ + jitter(3), -18, 18);
  } else if (!STRAIGHT.has(next.layout)) {
    next.rotZ = clamp(next.rotZ + jitter(1.5), -4, 4);
  }
  next.zoom = Math.round(clamp(next.zoom * (1 + jitter(0.06)), 60, 160));
  next.posX = Math.round(clamp(next.posX + jitter(3), -30, 30));
  next.posY = Math.round(clamp(next.posY + jitter(3), -30, 30));
  next.shadow = Math.round(clamp(next.shadow + jitter(10), 20, 95));
  next.intensity = Math.round(clamp(next.intensity + jitter(10), 30, 90));
  next.textOn = style.textOn;
  return next;
}
