# Vitrine — guide pour les agents / agent guide

Vitrine (https://connected-mate.github.io/vitrine/app/) transforme une capture d’écran en visuels prêts à publier : X, LinkedIn, Instagram, Threads, Product Hunt, Open Graph… Tout se passe dans le navigateur : aucune image n’est envoyée à un serveur.

Vitrine turns a screenshot into ready-to-post visuals. Everything runs in the browser; no image leaves it.

## Deux façons de piloter / Two ways in

1. **WebMCP** — si le navigateur expose `document.modelContext` (Chrome avec WebMCP, ou une extension WebMCP), Vitrine y enregistre ses outils au chargement. Appelle-les directement.
2. **JavaScript dans la page** — ouvre la page dans un navigateur que tu pilotes (Playwright, Chrome DevTools MCP, Claude in Chrome, computer use…) et appelle `window.vitrine.<outil>(params)`. Chaque outil est une fonction `async` qui renvoie un objet JSON. `window.vitrine.help()` résume, `window.vitrine.tools` donne les schémas JSON, `window.vitrine.webmcp` dit si WebMCP est actif.

Les deux chemins appellent exactement le même code. Les erreurs sont en français puis en anglais (`« message FR » / "EN message"`). Par WebMCP elles reviennent sous la forme `{ ok: false, error: { code, message } }` ; par `window.vitrine` la promesse est rejetée.

## Outils / Tools

| Outil | Paramètres | Renvoie |
|---|---|---|
| `list_formats` | `network?` | `formats[]` : `id`, `network`, `name`, `width`, `height`, `images` (nombre d’images ; >1 = post découpé), `size_label`, `caption_limit` ; pour un post découpé : `visual` (taille du visuel entier) et `image_boxes` (place et taille de chaque image, dans l’ordre du post). X en 3 ou 4 images = grille (`split_kind: grid`) : 1 grande à gauche + 2 empilées (1080×1243 puis 2 × 1080×596), ou 2 × 2 (4 × 1080×596, ligne par ligne) |
| `list_scenes` | — | `scenes[]` (préréglages), `backgrounds[]` avec leurs `palettes`, `frames` |
| `load_image` | **une** source : `data_url` \| `base64` (+ `mime_type`) \| `url` (https, CORS requis) ; `name?` | taille, notes (image réduite, petite…), état |
| `set_format` | `format`, `select_only?` | rend le format actif et l’ajoute à l’export |
| `set_scene` | `scene` | applique un préréglage complet, garde les textes |
| `list_backgrounds` | — | `families[]` de fonds et leurs `variants` (n’importe quel fond va avec n’importe quelle scène) |
| `set_background` | `family`, `variant?`, `params?` (`intensity`, `grain`) | choisit le fond ; il est gardé quand la scène change |
| `set_style` | `tilt_x` `tilt_y` (-60…60), `tilt_z` (-45…45), `zoom` (30…400), `position_x` `position_y` (-100…100), `fit` (fit\|fill), `shadow` (0…100), `radius` (0…80), `frame` (none\|macos\|browser\|iphone), `background`, `palette`, `intensity`, `grain` (0…100), `text_visible`, `text_position` (auto\|left\|top\|bottom) | état |
| `set_text` | `headline?` (≤120), `subline?` (≤200), `badge?` (≤60), `caption?` (légende du post), `show_text?` | état + contrôle de la légende |
| `get_state` | — | format actif, sélection, style, textes, légende, image |
| `render` | `format?`, `type?` (png\|jpg), `max_width?` | `files[]` : `name`, `width`, `height`, `data_url` — une image par morceau pour les carrousels, dans l’ordre du post |
| `export_all` | `formats?`, `type?`, `download?`, `include_data?` | tous les fichiers ; `download: true` télécharge `vitrine-export.zip` (images + `legende.txt`) |
| `suggest_caption_limits` | `text?`, `network?` | limite, décompte (X : liens = 23, emoji = 2), reste, texte visible avant « voir plus » |

Les styles sont liés par défaut : un réglage vaut pour tous les formats. `render` produit le format à sa taille exacte ; `max_width` donne une copie réduite pour **regarder** le résultat (ne pas la publier).

## Méthode conseillée / Recommended flow

1. `list_formats`, `list_scenes`.
2. Demande à la personne : la capture, le(s) réseau(x), le message, le public.
3. `load_image({ data_url })`. Si tu n’as qu’un fichier local, lis-le et encode-le en base64.
4. Pour chaque réseau : `set_format`, `set_scene`, `set_text({ headline, subline, caption })`, puis `set_style` pour affiner.
5. `render({ max_width: 800 })` et regarde l’image : capture lisible ? texte non coupé ? rien d’important sous l’interface (stories) ?
6. Propose 2 ou 3 versions différentes (scène, cadrage, accroche), avec leur légende vérifiée par `suggest_caption_limits`.
7. Après le choix : `export_all({ formats, download: true })`, ou `render` pour récupérer les fichiers en data URL.

## Exemple (Playwright / evaluate)

```js
await page.goto('https://connected-mate.github.io/vitrine/app/');
await page.waitForFunction(() => window.vitrine);
const formats = await page.evaluate(() => window.vitrine.list_formats({ network: 'linkedin' }));
await page.evaluate((d) => window.vitrine.load_image({ data_url: d, name: 'capture' }), dataUrl);
await page.evaluate(() => window.vitrine.set_format({ format: 'linkedin-square', select_only: true }));
await page.evaluate(() => window.vitrine.set_scene({ scene: 'flottante' }));
await page.evaluate(() => window.vitrine.set_text({ headline: 'Vos chiffres, en un coup d’œil', caption: '…' }));
const { files } = await page.evaluate(() => window.vitrine.render());
// files[0].data_url → data:image/png;base64,…  (1200×1200)
```

## Limites / Limits

- Une capture à la fois pour le rendu (la dernière chargée).
- Le fond animé est rendu à un instant fixe (image fixe).
- `url` ne marche que si le site source autorise CORS ; sinon envoie l’image en `data_url`.
- Ne publie rien à la place de la personne : Vitrine produit les fichiers, la personne les poste.
