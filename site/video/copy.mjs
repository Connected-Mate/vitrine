// All on-screen copy of the film, FR (tutoiement) and EN (written natively).
// Lines reuse the app's own words and the site sheet (site/project.json), so the
// film never promises more than the app does. Timings live in beats.mjs.
const NB = ' '; // narrow no-break space before French ? ! : ;

export const COPY = {
  fr: {
    name: 'Vitrine',
    tagline: 'mets ta capture d’écran en scène',
    promise: 'Ta capture d’écran, prête pour chaque réseau.',
    drop: 'Glisse ta capture. Ou colle-la.',
    dropNote: 'un fichier PNG, JPG ou WebP',
    staged: 'Elle est mise en scène tout de suite.',
    scenes: 'Une mise en scène complète, en un clic.',
    formats: 'Le bon format pour chaque réseau.',
    formatNames: ['Instagram 4:5', 'LinkedIn carré', 'X en 3 images'],
    split: 'Coupée en 3 pour X, elle se lit d’un seul tenant.',
    caption: 'Ta légende, comptée pour X et LinkedIn.',
    feed: 'Et ton post dans le fil, avant de publier.',
    export: 'Exporte en PNG, JPG ou ZIP.',
    exportNote: 'chaque image à la taille du réseau',
    private: 'Rien ne quitte ton navigateur.',
    chips: ['Gratuit', 'Open source', 'Sans compte'],
    agent: 'Utilisable par ton agent.',
    agentNote: `outils WebMCP · window.vitrine · un prompt à copier`,
    endLine: 'Ta capture d’écran, prête pour chaque réseau.',
    endChips: 'Gratuit · open source · dans ton navigateur',
    url: 'connected-mate.github.io/vitrine',
  },
  en: {
    name: 'Vitrine',
    tagline: 'stage your screenshot for every feed',
    promise: 'Your screenshot, ready for every feed.',
    drop: 'Drop your screenshot. Or paste it.',
    dropNote: 'a PNG, JPG or WebP file',
    staged: 'It’s staged right away.',
    scenes: 'A complete look, in one click.',
    formats: 'The right size for every network.',
    formatNames: ['Instagram 4:5', 'LinkedIn square', 'X in 3 images'],
    split: 'Split in 3 for X, it still reads as one picture.',
    caption: 'Your caption, counted for X and LinkedIn.',
    feed: 'And your post in the feed, before you publish.',
    export: 'Export as PNG, JPG or ZIP.',
    exportNote: 'each image at the size the network expects',
    private: 'Nothing leaves your browser.',
    chips: ['Free', 'Open source', 'No account'],
    agent: 'Your AI agent can use it too.',
    agentNote: 'WebMCP tools · window.vitrine · a prompt to copy',
    endLine: 'Your screenshot, ready for every feed.',
    endChips: 'Free · open source · in your browser',
    url: 'connected-mate.github.io/vitrine',
  },
};
export { NB };
