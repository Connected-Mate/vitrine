export type SceneOpts = {
  /** Seconds. 0 for a still export. Motion loops every LOOP_SECONDS. */
  time: number;
  palette: string[];
  seed: number;
  /** 0..1 strength of the effect. */
  intensity: number;
  /** The screenshot, used by the ASCII and pixel scenes. */
  source?: CanvasImageSource;
};

export type SceneId =
  | 'tilted-dots'
  | 'floating-mesh'
  | 'banner-ascii'
  | 'layered-bars'
  | 'light-arc'
  | 'dither-pixels'
  | 'auto-tint';

export type SceneBackground = {
  id: SceneId;
  /** French label shown in the UI. */
  name: string;
  animated: boolean;
  defaultPalette: string[];
  palettes: { name: string; colors: string[] }[];
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, o: SceneOpts): void;
};
