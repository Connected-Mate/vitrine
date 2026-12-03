/** Public address of the Vitrine app (GitHub Pages; the showcase site is one level up, /vitrine/). */
export const PAGE_URL = 'https://connected-mate.github.io/vitrine/app/';
export const AGENT_GUIDE_PATH = `${PAGE_URL}agents.md`;

/**
 * The prompt the person pastes into any assistant (kept under 1,200 characters).
 * `url` is replaceable so tests can point the same words at a local server.
 */
export function buildPrompt(url: string = PAGE_URL): string {
  const base = url.endsWith('/') ? url : `${url}/`;
  return [
    `Tu vas utiliser Vitrine (${base}), un outil web qui transforme une capture d’écran en visuels prêts à publier sur X, LinkedIn, Instagram et le web.`,
    '',
    `1. Si ton navigateur te donne des outils WebMCP de Vitrine (list_formats, load_image…), utilise-les. Sinon, ouvre la page dans un navigateur que tu pilotes et appelle en JavaScript window.vitrine.<outil>(params) (fonctions async ; window.vitrine.help() les liste). Guide complet : ${base}agents.md`,
    '2. Commence par list_formats et list_scenes.',
    '3. Demande-moi la capture et l’objectif : réseau(x), message, public.',
    '4. load_image (data_url ou base64), puis pour chaque format : set_format, set_scene, set_style, set_text (titre court, légende), render({ max_width: 800 }) et regarde le résultat avant de le montrer.',
    '5. Propose-moi 2 ou 3 versions différentes avec leur légende (vérifiée par suggest_caption_limits).',
    '6. Quand j’ai choisi : export_all({ download: true }) et donne-moi les fichiers.',
    '',
    'Tout reste dans le navigateur : rien n’est envoyé ailleurs.',
  ].join('\n');
}
