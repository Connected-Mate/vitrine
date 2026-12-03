// Timeline of the film, in seconds (30 fps). render.mjs draws it, captions.mjs
// writes the WebVTT cues from the same marks, so both always agree.
export const BEATS = {
  intro: { a: 0, z: 3.4 },
  // the card rises, a real screenshot of Vitrine flies in, the app's drop veil shows, it drops
  drop: { a: 3.1, fly: 3.9, over: 5.0, dropAt: 5.6, z: 7.0 },
  staged: { a: 7.0, z: 9.4 },
  // five scenes, one click each, animated (sequences of 2 s)
  scenes: { a: 9.4, z: 18.4 },
  // X 4:5, LinkedIn square, X in 3
  formats: { a: 18.4, li: 19.9, x3: 21.4 },
  split: { a: 24.2, z: 27.6 },
  caption: { a: 27.6, z: 30.8 },
  feed: { a: 30.8, z: 33.4 },
  export: { a: 33.4, click: 34.8, z: 36.6 },
  private: { a: 36.6, z: 39.6 },
  agent: { a: 39.6, z: 42.8 },
  end: { a: 42.8, z: 46.0 },
};
export const DURATION = BEATS.end.z;
