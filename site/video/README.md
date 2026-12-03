# Vitrine — presentation film

A 46-second silent film in FR and EN, made only from Vitrine's own material: real headless captures of the running app (with its built-in example screenshot), the icon (`public/favicon.svg`, redrawn as vector), the Geist font (OFL, from the app's own `node_modules/geist`) and the app's colours (`#f5f5f5`, white, `#141416`, `#ff5a3c`). There's no music and no voice. No browser renders the film itself: frames are drawn with Skia (`@napi-rs/canvas`) and encoded with `ffmpeg-static`.

## Re-capture and re-render (one command)

```sh
npm ci                      # once, at the repo root (Vite + Geist)
cd site/video && npm i && node make.mjs
```

`make.mjs` does the following:

1. It starts the app with Vite on port 4887, so the dev server on 4871 is left alone.
2. It runs `capture.mjs`, which uses headless Chromium through playwright-core and drives the app for real:
   - drops the app's own built-in example (the "Atelier" dashboard) as a PNG file;
   - switches scenes and formats;
   - types a caption;
   - opens the feed;
   - exports a ZIP;
   - opens the agent panel.
3. Unless `--film-only`, it runs `stills.mjs` and `hero.mjs` on the same server (site images and hero loop, see below).
4. It stops the server.
5. It renders the FR and EN masters into `renders/`.
6. It writes the web cuts to `../docs/assets/`, then writes `transcript.json`.

The fake clock makes the animated scenes 30 fps sequences of virtual time.

Flags:

- `--skip-capture` re-renders from the existing `captures/`.
- `--url https://connected-mate.github.io/vitrine/` captures the live site.
- `--lang fr` builds one language only.

If Chromium is not found, set `CHROME_PATH` to a `chrome-headless-shell` binary (`npx playwright install chromium-headless-shell`).

## Files

| File | Role |
|---|---|
| `copy.mjs` | All on-screen text, FR (tutoiement) and EN |
| `beats.mjs` | Timeline in seconds, shared by the renderer and the captions |
| `capture.mjs` | Real captures of the app → `captures/` (git-ignored) |
| `render.mjs` | Skia composition → `renders/vitrine-<lang>-16x9.mp4` (1920×1080 master, git-ignored); `--still 12.5,30 --jpg` for review stills |
| `captions.mjs` | WebVTT cues (on-screen text plus `[what the picture shows]`) and `transcript.json` |
| `make.mjs` | Everything above, plus the encodes and the size checks |
| `lib.mjs` | Shared helpers: open the app headless (manipulation hint dismissed), call `window.vitrine` tools, encode JPEG/WebP in the page |
| `stills.mjs` | Site images from the app's own export path (`window.vitrine.render`), see below |
| `hero.mjs` | The hero loop: 12 s (one background loop) of the real app, a drawn pointer, real DOM clicks |

## Site images and hero loop

Both scripts need a running app (`npx vite --host 127.0.0.1 --port 4882 --strictPort --bypass-lock` at the repo root, never the dev server on 4871) and take `--url`.

`node stills.mjs [--only scenes,demo,shots,og] [--demo-scene paysage]` writes into `../docs/assets/` (and the same names into `../assets/`):

| File | What |
|---|---|
| `scene-<id>.{jpg,webp}` | one 800×450 render per scene of `src/core/state.ts` (X 16:9, built-in example) |
| `scenes.json` | `[{id, fr, en, name_fr, detail_fr, detail_en}]`: `fr` = the tile label the app shows, `name_fr`/`detail_fr` = the app's full name and description, EN = our translation (the app is French only) |
| `demo-<format>.webp` (+ `demo-x-split-3-{1,2,3}.webp`) | the example in the Paysage scene at X 16:9, LinkedIn link, Instagram square and story, X carousel of 3 (slides + the whole), ≤1200 px |
| `demo.json` | `[{id, network, label_fr, label_en, w, h, file, images?, slides?}]`, sizes from `src/core/formats.ts` |
| `shot-split-{fr,en}.{jpg,webp}` | the app, X carousel of 3 with its cut lines, 1600×1000 |
| `shot-feed-{fr,en}.{jpg,webp}` | the X feed preview (light), 880×1140 |
| `og.jpg`, `og-en.jpg` | 1200×630: two real renders + the headline |

`node hero.mjs [--frames <dir>]` writes `hero-{fr,en}.mp4` (1920×1200, H.264, no audio, < 2 MB), `hero-{fr,en}-m.mp4` (720×624 crop of the stage, < 700 KB) and the posters `hero-{fr,en}.jpg` / `-m.jpg` (first frame = last frame, so the loop has no seam). The UI is French only, so the FR and EN files are the same pixels.

## Outputs (`site/docs/assets/`)

| File | Spec |
|---|---|
| `promo-{fr,en}.mp4` | 1920×1080, H.264 High, 2-pass, faststart, no audio track, under 4 MB |
| `promo-{fr,en}.webm` | same in VP9 |
| `poster-{fr,en}.jpg` | the "X in 3" frame at 23.4 s, 150 KB or less; also the still for `prefers-reduced-motion` |
| `promo-{fr,en}.vtt` | captions: what is written on screen, then what the picture shows |

`site/video/transcript.json` holds `{"fr": [...], "en": [...]}`, the same lines as the captions, for the `<details>` transcript.

The app's interface is French, so the EN cut shows French UI with English titles. Its captions say so.

```html
<video autoplay muted loop playsinline preload="none" poster="assets/poster-fr.jpg">
  <source src="assets/promo-fr.webm" type="video/webm">
  <source src="assets/promo-fr.mp4" type="video/mp4">
  <track kind="captions" src="assets/promo-fr.vtt" srclang="fr" label="Français" default>
</video>
```
