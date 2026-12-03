#!/usr/bin/env node
// Site stills from the REAL app (headless), with the app's built-in example screenshot:
//   node stills.mjs [--url http://127.0.0.1:4882/] [--only scenes,demo,shots,og]
// Writes into ../docs/assets/ (and mirrors into ../assets/ when the file already lived there):
//   scene-<id>.{jpg,webp} 800×450 + scenes.json, demo-<format>.webp + demo.json,
//   shot-split-{fr,en}.{jpg,webp}, shot-feed-{fr,en}.{jpg,webp}, og.jpg, og-en.jpg.
// Renders go through window.vitrine.render (the app's own export path).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openApp, encode, write, tool, real } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const ASSETS = path.resolve(HERE, '../docs/assets');
const MIRROR = path.resolve(HERE, '../assets');
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const URL = arg('url', 'http://127.0.0.1:4882/');
const ONLY = arg('only', 'scenes,demo,shots,og').split(',');

const out = (name, buf, mirror = true) => {
  write(path.join(ASSETS, name), buf);
  if (mirror) write(path.join(MIRROR, name), buf);
};

// Short tile labels exactly as the app shows them (src/ui/LeftPanel.tsx SCENE_SHORT), full names
// and descriptions from src/core/state.ts SCENES. The app UI is French only: EN is our translation.
const src = fs.readFileSync(path.join(ROOT, 'src/ui/LeftPanel.tsx'), 'utf8');
const SHORT = Object.fromEntries([...src.match(/SCENE_SHORT[^{]*\{([^}]*)\}/)[1].matchAll(/'?([\w-]+)'?:\s*'([^']*)'/g)].map((m) => [m[1], m[2]]));
const EN = {
  'fond-ecran': ['Wallpaper', 'The window straight and centred on a desktop-style wallpaper, soft shadow, no text'],
  epure: ['Clean', 'The window alone on a light background, tight framing, almost no shadow'],
  paysage: ['Landscape', 'A big picture as the background (or your own), the window very wide, running off the bottom'],
  serie: ['Series', 'For carousels: the icon on the first image, then a title in capitals and the window running off the right on each image'],
  affiche: ['Poster', 'Bold colour, icon, app name and tagline on the left, three phones fanned out on the right'],
  detail: ['Detail', 'One area of the screenshot, magnified in a crisp card (move the point on the preview)'],
  'avant-apres': ['Duo', 'Before / After: two screens side by side on grey, big “Before” and “After” titles, a hand-drawn arrow'],
  spectaculaire: ['Dramatic', 'Strong 3D perspective, the screen cut off, depth blur and a rim of light'],
  trame: ['Halftone', 'The window centred on a dot pattern that thickens toward the edges, rounded corners'],
  inclinee: ['Tilted', 'The screenshot tilted in 3D, corner cropped, big soft shadow, dot grid'],
  flottante: ['Floating', 'The window centred on a vivid gradient'],
  banniere: ['Banner', 'Title on the left, screenshot on the right, ASCII-art background'],
  couches: ['Layers', 'Layered gradient: blended colour columns, the screenshot laid on top'],
  arc: ['Arc', 'Light arc: a dark background crossed by an arc of light, tilted screenshot'],
  pixels: ['Pixels', 'Dithered pixels: a background in a pixel pattern'],
  'gros-plan': ['Loupe', 'Close-up: a smaller screenshot and a loupe that magnifies a detail (move the point on the preview)'],
  pile: ['Stack', 'Three stacked cards, slightly turned, the front one sharp'],
  bento: ['Bento', 'The screenshot and two or three details in rounded boxes, on a calm background'],
  curseur: ['Cursor', 'A mouse pointer clicks a point of the screenshot (move it on the preview)'],
  rognage: ['Crop', 'Tilted crop: the screenshot enlarged and tilted, running off the corner, dark grainy background'],
  'couleur-auto': ['Colours', 'Auto colour: a soft background taken from your screenshot’s colours'],
};

const { browser, page } = await openApp(URL);
await real(1500);

async function renderFmt(format, type = 'png') {
  // two passes: the first one loads the pictures some backgrounds need, the second one is the keeper
  await tool(page, 'render', { format, type });
  await real(500);
  const r = await tool(page, 'render', { format, type });
  return r.files;
}

// ---------- 1. one render per scene ----------
if (ONLY.includes('scenes')) {
  const { scenes } = await tool(page, 'list_scenes');
  await tool(page, 'set_format', { format: 'x-single', select_only: true });
  const manifest = [];
  for (const s of scenes) {
    await tool(page, 'set_scene', { scene: s.id });
    const [f] = await renderFmt('x-single');
    out(`scene-${s.id}.jpg`, await encode(page, f.data_url, { w: 800, h: 450, type: 'image/jpeg', quality: 0.86 }));
    out(`scene-${s.id}.webp`, await encode(page, f.data_url, { w: 800, h: 450, type: 'image/webp', quality: 0.82 }));
    const en = EN[s.id] ?? [s.name, s.description];
    manifest.push({
      id: s.id,
      fr: SHORT[s.id] ?? s.name,
      en: en[0],
      name_fr: s.name,
      detail_fr: ((d) => d[0].toUpperCase() + d.slice(1))(s.description.replace(/^[^:]+ : /, '')),
      detail_en: en[1],
    });
  }
  fs.writeFileSync(path.join(ASSETS, 'scenes.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log('scenes.json', manifest.length);
}

// ---------- 2. formats for the hero live demo ----------
if (ONLY.includes('demo')) {
  const { formats } = await tool(page, 'list_formats');
  const byId = Object.fromEntries(formats.map((f) => [f.id, f]));
  const LABEL = {
    'x-single': ['X · Paysage 16:9', 'X · Landscape 16:9'],
    'linkedin-landscape': ['LinkedIn · Paysage (lien)', 'LinkedIn · Link landscape'],
    'instagram-square': ['Instagram · Carré', 'Instagram · Square'],
    'instagram-story': ['Instagram · Story', 'Instagram · Story'],
    'x-split-3': ['X · Carrousel en 3', 'X · Carousel of 3'],
  };
  await tool(page, 'set_scene', { scene: arg('demo-scene', 'paysage') });
  const manifest = [];
  const longSide = (w, h, max = 1200) => (w >= h ? { w: Math.min(max, w) } : { h: Math.min(max, h) });
  for (const id of Object.keys(LABEL)) {
    const f = byId[id];
    await tool(page, 'set_format', { format: id, select_only: true });
    const files = await renderFmt(id);
    const base = { network: f.network, label_fr: LABEL[id][0], label_en: LABEL[id][1], w: f.width, h: f.height };
    if (files.length === 1) {
      const file = `demo-${id}.webp`;
      out(file, await encode(page, files[0].data_url, { ...longSide(f.width, f.height), type: 'image/webp', quality: 0.82 }), false);
      manifest.push({ id, ...base, file });
    } else {
      // each slide, then the whole joined picture
      const slides = [];
      for (let i = 0; i < files.length; i++) {
        const file = `demo-${id}-${i + 1}.webp`;
        out(file, await encode(page, files[i].data_url, { ...longSide(f.width, f.height), type: 'image/webp', quality: 0.82 }), false);
        slides.push(file);
      }
      const file = `demo-${id}.webp`;
      out(file, await encode(page, files.map((x) => x.data_url), { w: 1200, type: 'image/webp', quality: 0.82 }), false);
      manifest.push({ id, ...base, images: files.length, file, slides });
    }
  }
  fs.writeFileSync(path.join(ASSETS, 'demo.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log('demo.json', manifest.length);
}

// ---------- 3. screenshots of the app UI (French only: same pixels for both languages) ----------
if (ONLY.includes('shots')) {
  const both = async (name, png, w, h) => {
    const url = 'data:image/png;base64,' + png.toString('base64');
    for (const l of ['fr', 'en']) {
      out(`${name}-${l}.jpg`, await encode(page, url, { w, h, type: 'image/jpeg', quality: 0.86 }));
      out(`${name}-${l}.webp`, await encode(page, url, { w, h, type: 'image/webp', quality: 0.82 }));
    }
  };
  // the whole app, X carousel of 3 with its cut lines (pointer parked, focus cleared: no tooltip)
  await page.setViewportSize({ width: 1600, height: 1000 });
  await tool(page, 'set_scene', { scene: 'arc' });
  await tool(page, 'set_format', { format: 'x-split-3', select_only: true });
  await page.click('[data-testid=mode-static]').catch(() => {});
  await page.evaluate(() => document.activeElement?.blur());
  await page.mouse.move(1599, 999);
  await real(1500);
  await both('shot-split', await page.screenshot({ type: 'png' }), 1600, 1000);

  // the feed preview (light X feed), the post cropped at 2x: a second, sharper page
  const f = await openApp(URL, { width: 1600, height: 1140, dpr: 2, browser });
  await tool(f.page, 'set_scene', { scene: 'flottante' });
  await tool(f.page, 'set_format', { format: 'x-split-3', select_only: true });
  await tool(f.page, 'set_text', {
    caption: 'Nouvelle version d’Atelier : le tableau de bord de ton équipe, plus clair et plus rapide. Dis-nous ce que tu en penses !',
  });
  await f.page.click('[data-testid=view-feed]');
  await f.page.click('[data-testid=feed-theme]');
  await f.page.evaluate(() => document.activeElement?.blur());
  await f.page.mouse.move(2, 1138);
  await real(2000);
  const hb = await f.page.locator('.feed-host').first().boundingBox();
  const png = await f.page.screenshot({ type: 'png', clip: { x: hb.x + 80, y: hb.y - 25, width: 440, height: 570 } });
  await both('shot-feed', png, 880, 1140);
  await f.ctx.close();
}

// ---------- 4. OG images: a real render + the headline ----------
if (ONLY.includes('og')) {
  await tool(page, 'set_format', { format: 'x-single', select_only: true });
  await tool(page, 'set_scene', { scene: 'flottante' });
  const [a] = await renderFmt('x-single');
  await tool(page, 'set_scene', { scene: 'arc' });
  const [b] = await renderFmt('x-single');
  const font = fs.readFileSync(path.join(ROOT, 'node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.ttf')).toString('base64');
  const icon = fs.readFileSync(path.join(ROOT, 'public/favicon.svg')).toString('base64');
  for (const [lang, title, sub] of [
    ['fr', 'Ta capture d’écran, prête pour chaque réseau.', 'X · LinkedIn · Instagram · gratuit, dans ton navigateur'],
    ['en', 'Your screenshot, ready for every feed.', 'X · LinkedIn · Instagram · free, in your browser'],
  ]) {
    const data = await page.evaluate(
      async ({ a, b, font, icon, title, sub }) => {
        const ff = new FontFace('OGGeist', `url(data:font/ttf;base64,${font})`);
        await ff.load();
        document.fonts.add(ff);
        const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = s; });
        const [ia, ib, ic] = await Promise.all([load(a), load(b), load('data:image/svg+xml;base64,' + icon)]);
        const W = 1200, H = 630;
        const c = document.createElement('canvas');
        c.width = W * 2; c.height = H * 2;
        const g = c.getContext('2d');
        g.scale(2, 2);
        g.fillStyle = '#f5f5f5';
        g.fillRect(0, 0, W, H);
        // two real renders, overlapping on the right, with soft shadows
        const card = (img, x, y, w, rot) => {
          const h = (w * img.height) / img.width;
          g.save();
          g.translate(x + w / 2, y + h / 2);
          g.rotate((rot * Math.PI) / 180);
          g.shadowColor = 'rgba(20,20,22,.22)';
          g.shadowBlur = 40;
          g.shadowOffsetY = 18;
          const r = 14;
          g.beginPath();
          g.roundRect(-w / 2, -h / 2, w, h, r);
          g.fillStyle = '#fff';
          g.fill();
          g.shadowColor = 'transparent';
          g.clip();
          g.drawImage(img, -w / 2, -h / 2, w, h);
          g.restore();
        };
        card(ib, 640, 300, 520, 4);
        card(ia, 560, 112, 560, -3);
        // icon + name
        g.drawImage(ic, 64, 64, 56, 56);
        g.fillStyle = '#141416';
        g.font = '600 30px OGGeist';
        g.textBaseline = 'middle';
        g.fillText('Vitrine', 136, 93);
        // headline, wrapped in the left column
        g.font = '600 54px OGGeist';
        g.textBaseline = 'alphabetic';
        const words = title.split(' ');
        const lines = [];
        let line = '';
        for (const w of words) {
          const t = line ? line + ' ' + w : w;
          if (g.measureText(t).width > 460 && line) { lines.push(line); line = w; } else line = t;
        }
        lines.push(line);
        let y = 230;
        for (const l of lines) { g.fillText(l, 64, y); y += 62; }
        g.fillStyle = '#ff5a3c';
        g.fillRect(64, y - 26, 56, 5);
        g.fillStyle = '#55555c';
        g.font = '600 20px OGGeist';
        g.fillText(sub, 64, y + 24);
        g.fillStyle = '#8a8a90';
        g.font = '600 18px OGGeist';
        g.fillText('connected-mate.github.io/vitrine', 64, H - 56);
        const o = document.createElement('canvas');
        o.width = W; o.height = H;
        const og = o.getContext('2d');
        og.imageSmoothingQuality = 'high';
        og.drawImage(c, 0, 0, W, H);
        return o.toDataURL('image/jpeg', 0.88);
      },
      { a: a.data_url, b: b.data_url, font, icon, title, sub },
    );
    out(lang === 'fr' ? 'og.jpg' : 'og-en.jpg', Buffer.from(data.split(',')[1], 'base64'));
  }
}

await browser.close();
