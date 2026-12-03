#!/usr/bin/env node
// One command for the whole film:  cd site/video && npm i && node make.mjs
//   1. starts the app (Vite, port 4887, separate from the dev server on 4871)
//   2. captures it for real, headless (capture.mjs)
//   3. renders FR + EN masters with Skia (render.mjs)
//   4. encodes the web cuts, posters, captions, transcript into site/docs/assets/
//   (also, unless --film-only: stills.mjs and hero.mjs for the site's images and hero loop)
// Flags: --skip-capture (reuse captures/), --url <app url> (capture a running app or the live site),
//        --lang fr|en (one language only).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ffmpeg from 'ffmpeg-static';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const ASSETS = path.resolve(HERE, '../docs/assets');
const RENDERS = path.join(HERE, 'renders');
const has = (f) => process.argv.includes(`--${f}`);
const val = (f) => { const i = process.argv.indexOf(`--${f}`); return i > 0 ? process.argv[i + 1] : undefined; };
const LANGS = val('lang') ? [val('lang')] : ['fr', 'en'];
const PORT = 4887;

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', cwd: HERE, ...opts });
  if (r.status !== 0) throw new Error(`${path.basename(cmd)} ${args.slice(0, 3).join(' ')} failed (${r.status})`);
}
const ff = (args) => run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);

async function waitFor(url, ms = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`app not reachable at ${url}`);
}

// ---------- 1-2. capture ----------
if (!has('skip-capture')) {
  let url = val('url');
  let server;
  if (!url) {
    url = `http://127.0.0.1:${PORT}/`;
    server = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore', detached: true });
  }
  try {
    await waitFor(url);
    run('node', ['capture.mjs', '--url', url]);
    // the site stills (scene gallery, format demo, UI shots, OG) and the hero loop, same server
    if (!has('film-only')) {
      run('node', ['stills.mjs', '--url', url]);
      run('node', ['hero.mjs', '--url', url]);
    }
  } finally {
    if (server) try { process.kill(-server.pid); } catch {}
  }
}

// ---------- 3-4. render + encode ----------
fs.mkdirSync(ASSETS, { recursive: true });
fs.mkdirSync(RENDERS, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrine-video-'));
try {
  for (const l of LANGS) {
    run('node', ['render.mjs', '--lang', l]);
    const master = path.join(RENDERS, `vitrine-${l}-16x9.mp4`);
    const mp4 = path.join(ASSETS, `promo-${l}.mp4`);
    const webm = path.join(ASSETS, `promo-${l}.webm`);
    const log = path.join(tmp, `pass-${l}`);
    // H.264 High, 2-pass, faststart, no audio track (the film is silent)
    ff(['-i', master, '-c:v', 'libx264', '-preset', 'veryslow', '-b:v', '560k', '-pass', '1', '-passlogfile', log, '-an', '-f', 'mp4', '/dev/null']);
    ff(['-i', master, '-c:v', 'libx264', '-preset', 'veryslow', '-b:v', '560k', '-maxrate', '1400k', '-bufsize', '2800k', '-pass', '2', '-passlogfile', log,
      '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', '-an', mp4]);
    ff(['-i', master, '-c:v', 'libvpx-vp9', '-b:v', '520k', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-pass', '1', '-passlogfile', log + 'v', '-an', '-f', 'webm', '/dev/null']);
    ff(['-i', master, '-c:v', 'libvpx-vp9', '-b:v', '520k', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-pass', '2', '-passlogfile', log + 'v', '-an', webm]);
    // poster: the X-in-3 beat (scene, formats, the split) — also the reduced-motion still
    run('node', ['render.mjs', '--lang', l, '--still', '23.4', '--out', tmp]);
    const png = path.join(tmp, `still-${l}-23.40.png`);
    const poster = path.join(ASSETS, `poster-${l}.jpg`);
    let q = 6;
    do { ff(['-i', png, '-q:v', String(q), poster]); q++; } while (fs.statSync(poster).size > 150000 && q < 20);
    for (const [f, max] of [[mp4, 4 * 1024 * 1024], [poster, 150000]]) {
      if (fs.statSync(f).size > max) throw new Error(`too big: ${f}`);
    }
  }
  run('node', ['captions.mjs', ASSETS, path.join(HERE, 'transcript.json')]);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const l of LANGS) for (const f of [`promo-${l}.mp4`, `promo-${l}.webm`, `poster-${l}.jpg`, `promo-${l}.vtt`]) {
  console.log(`${String(fs.statSync(path.join(ASSETS, f)).size).padStart(9)}  site/docs/assets/${f}`);
}
