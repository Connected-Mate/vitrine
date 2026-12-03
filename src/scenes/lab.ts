/** Scenes lab: every background at 1:1, 16:9 and 9:16, animated, with a generated sample screenshot. */
import { backgrounds, type SceneBackground } from './index';
import { makeSampleScreenshot } from './sample';

const big = new URLSearchParams(location.search).get('big');
const RATIOS: { label: string; w: number; h: number }[] = big ? [{ label: '16:9', w: 1600, h: 900 }] : [
  { label: '1:1', w: 300, h: 300 },
  { label: '16:9', w: 480, h: 270 },
  { label: '9:16', w: 190, h: 338 },
];

const state = {
  playing: new URLSearchParams(location.search).get('play') !== '0',
  time: Number(new URLSearchParams(location.search).get('t') ?? 0),
  useSource: new URLSearchParams(location.search).get('source') !== '0',
  seed: Number(new URLSearchParams(location.search).get('seed') ?? 1),
  intensity: 0.7,
  palettes: new Map<string, string[]>(),
};
const sample = makeSampleScreenshot();
type Cell = { bg: SceneBackground; canvas: HTMLCanvasElement; w: number; h: number; ms: HTMLElement; times: number[] };
const cells: Cell[] = [];
const dpr = Math.min(2, window.devicePixelRatio || 1);
const root = document.getElementById('rows')!;

for (const bg of backgrounds.filter((b) => !big || b.id === big)) {
  const row = document.createElement('section');
  row.className = 'row';
  const head = document.createElement('header');
  head.innerHTML = `<h2>${bg.name}</h2><code>${bg.id}</code>`;
  const chips = document.createElement('div');
  chips.className = 'chips';
  const palIdx = Math.min(bg.palettes.length - 1, Number(new URLSearchParams(location.search).get('pal') ?? 0));
  if (palIdx > 0) state.palettes.set(bg.id, bg.palettes[palIdx].colors);
  bg.palettes.forEach((p, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (i === palIdx ? ' on' : '');
    b.title = p.name;
    b.setAttribute('aria-label', `Palette ${p.name}`);
    b.style.background = `linear-gradient(90deg, ${p.colors.join(',')})`;
    b.onclick = () => {
      state.palettes.set(bg.id, p.colors);
      chips.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
      b.classList.add('on');
      if (!state.playing) renderAll();
    };
    chips.appendChild(b);
  });
  head.appendChild(chips);
  row.appendChild(head);
  const strip = document.createElement('div');
  strip.className = 'strip';
  for (const r of RATIOS) {
    const fig = document.createElement('figure');
    const c = document.createElement('canvas');
    c.width = Math.round(r.w * dpr);
    c.height = Math.round(r.h * dpr);
    c.style.width = `${r.w}px`;
    c.style.height = `${r.h}px`;
    const cap = document.createElement('figcaption');
    const ms = document.createElement('span');
    cap.append(`${r.label} `, ms);
    fig.append(c, cap);
    strip.appendChild(fig);
    cells.push({ bg, canvas: c, w: c.width, h: c.height, ms, times: [] });
  }
  row.appendChild(strip);
  root.appendChild(row);
}

function renderAll() {
  for (const cell of cells) {
    const ctx = cell.canvas.getContext('2d')!;
    const t0 = performance.now();
    cell.bg.draw(ctx, cell.w, cell.h, {
      time: state.time,
      palette: state.palettes.get(cell.bg.id) ?? cell.bg.defaultPalette,
      seed: state.seed,
      intensity: state.intensity,
      source: state.useSource ? sample : undefined,
    });
    const dt = performance.now() - t0;
    cell.times.push(dt);
    if (cell.times.length > 30) cell.times.shift();
    const avg = cell.times.reduce((a, b) => a + b, 0) / cell.times.length;
    cell.ms.textContent = `${avg.toFixed(1)} ms`;
  }
  (document.getElementById('time') as HTMLInputElement).value = String(state.time % 12);
  document.getElementById('tlabel')!.textContent = `${(state.time % 12).toFixed(1)} s`;
}

let last = performance.now();
function frame(now: number) {
  if (state.playing) {
    state.time += (now - last) / 1000;
    renderAll();
  }
  last = now;
  requestAnimationFrame(frame);
}

const play = document.getElementById('play') as HTMLButtonElement;
const syncPlay = () => (play.textContent = state.playing ? 'Pause' : 'Lecture');
play.onclick = () => { state.playing = !state.playing; syncPlay(); };
syncPlay();
(document.getElementById('time') as HTMLInputElement).oninput = (e) => {
  state.time = Number((e.target as HTMLInputElement).value);
  renderAll();
};
const src = document.getElementById('source') as HTMLInputElement;
src.checked = state.useSource;
src.onchange = () => { state.useSource = src.checked; renderAll(); };
const inten = document.getElementById('intensity') as HTMLInputElement;
inten.value = String(state.intensity);
inten.oninput = () => { state.intensity = Number(inten.value); renderAll(); };
document.getElementById('preview')!.appendChild(sample);

/** Export-size timing, used by the proof script: ms per background at w x h (time 0). */
(window as unknown as { measureScenes: (w: number, h: number) => Record<string, number> }).measureScenes = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const out: Record<string, number> = {};
  for (const bg of backgrounds) {
    // 5 frames back to back, then one readback so queued GPU work is counted too
    const t0 = performance.now();
    for (let r = 0; r < 5; r++) bg.draw(ctx, w, h, { time: r * 0.7, palette: bg.defaultPalette, seed: 1, intensity: 0.7, source: sample });
    ctx.getImageData(0, 0, 1, 1);
    out[bg.id] = Math.round(((performance.now() - t0) / 5) * 10) / 10;
  }
  return out;
};

renderAll();
requestAnimationFrame(frame);
