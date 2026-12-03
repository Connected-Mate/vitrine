#!/usr/bin/env node
// WebVTT captions + text transcript for the silent film.
//   node captions.mjs <vttOutDir> [<transcript.json>]
// Each cue = the text on screen, plus [what the picture shows] (the film has no sound).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COPY } from './copy.mjs';
import { BEATS as B } from './beats.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SEE = {
  fr: {
    intro: 'L’icône de Vitrine apparaît sur fond gris clair.',
    drop: 'L’app Vitrine est ouverte. Une capture d’écran (l’exemple de l’app, un tableau de bord) glisse dans la fenêtre, le voile de dépôt s’affiche, puis l’image se pose.',
    staged: 'Zoom sur la scène : la fenêtre est posée droite sur un fond d’écran, avec une ombre douce, prête à poster.',
    scenes: 'Un clic par scène : Paysage, Affiche, Spectaculaire, Arc, Flottante. La mise en page et le fond changent à chaque fois.',
    formats: 'Un clic sur Instagram 4:5, puis LinkedIn carré, puis X en 3 images : la scène se recadre à chaque format.',
    split: 'Les 3 images s’écartent, numérotées 1/3, 2/3, 3/3, puis se rejoignent : le dégradé et la fenêtre continuent de l’une à l’autre.',
    caption: 'La légende se tape dans le panneau Style ; les compteurs X et LinkedIn montent jusqu’à 120 caractères.',
    feed: 'Aperçu dans le fil : le post avec sa légende et le carrousel d’images.',
    export: 'Un clic sur « Exporter PNG (ZIP) ».',
    private: 'Le texte s’affiche sur l’app floutée.',
    agent: 'Le bouton agent ouvre sa fenêtre : un prompt à copier pour ton assistant IA.',
    end: 'Écran de fin : l’icône, le nom et l’adresse.',
  },
  en: {
    intro: 'The Vitrine icon appears on a light grey background. (The app’s interface is in French.)',
    drop: 'Vitrine is open. A screenshot (the app’s own example, a dashboard) slides into the window, the drop veil shows, then the image lands.',
    staged: 'Zoom on the stage: the window sits straight on a wallpaper, with a soft shadow, ready to post.',
    scenes: 'One click per scene: Landscape, Poster, Dramatic, Arc, Floating. The layout and the background change each time.',
    formats: 'A click on Instagram 4:5, then LinkedIn square, then X in 3 images: the scene reframes for each size.',
    split: 'The 3 images move apart, numbered 1/3, 2/3, 3/3, then join again: the gradient and the window run on from one to the next.',
    caption: 'A caption is typed in the Style panel; the X and LinkedIn counters climb to 120 characters.',
    feed: 'Feed preview: the post with its caption and the image carousel.',
    export: 'A click on “Export PNG (ZIP)”.',
    private: 'The line appears over the blurred app.',
    agent: 'The agent button opens its panel: a prompt to copy for your AI assistant.',
    end: 'End card: the icon, the name and the address.',
  },
};

const ts = (s) => {
  const ms = Math.round(s * 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor((ms % 3600000) / 60000))}:${p(Math.floor((ms % 60000) / 1000))}.${p(ms % 1000, 3)}`;
};

export function cues(lang) {
  const T = COPY[lang], S = SEE[lang];
  return [
    [0.3, B.intro.z, `${T.name}. ${T.promise}`, S.intro],
    [B.drop.a + 0.3, B.drop.z, T.drop, S.drop],
    [B.staged.a, B.staged.z, T.staged, S.staged],
    [B.scenes.a, B.scenes.z, T.scenes, S.scenes],
    [B.formats.a, B.formats.x3 + 1.6, `${T.formats} ${T.formatNames.join(' · ')}`, S.formats],
    [B.formats.x3 + 1.6, B.split.z, T.split, S.split],
    [B.caption.a, B.caption.z, T.caption, S.caption],
    [B.feed.a, B.feed.z, T.feed, S.feed],
    [B.export.a, B.export.z, `${T.export} (${T.exportNote})`, S.export],
    [B.private.a, B.private.z, `${T.private} ${T.chips.join(' · ')}`, S.private],
    [B.agent.a, B.agent.z, `${T.agent} (${T.agentNote})`, S.agent],
    [B.end.a, B.end.z, `${T.name}. ${T.endLine} ${T.url} — ${T.endChips}`, S.end],
  ];
}

const out = process.argv[2] || path.join(HERE, 'renders');
fs.mkdirSync(out, { recursive: true });
const transcript = {};
for (const lang of Object.keys(COPY)) {
  const list = cues(lang);
  const vtt = list.map(([a, b, text, see], i) => `${i + 1}\n${ts(a)} --> ${ts(b)}\n${text}\n[${see}]`);
  fs.writeFileSync(path.join(out, `promo-${lang}.vtt`), `WEBVTT\n\n${vtt.join('\n\n')}\n`);
  transcript[lang] = list.map(([, , text, see]) => `${text} [${see}]`);
  console.log(path.join(out, `promo-${lang}.vtt`));
}
const tfile = process.argv[3] || path.join(HERE, 'transcript.json');
fs.writeFileSync(tfile, JSON.stringify(transcript, null, 2) + '\n');
console.log(tfile);
