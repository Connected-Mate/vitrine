#!/usr/bin/env python3
"""Writes the Vitrine showcase site: site/docs/index.html (FR) and site/docs/en/index.html (EN).

The showcase lives at https://connected-mate.github.io/vitrine/ (FR) and /vitrine/en/ (EN);
the app itself is built into the app/ subfolder (https://connected-mate.github.io/vitrine/app/).

    python3 site/tools/build-pages.py

Facts are read from the app's own source where possible, so the pages follow the app:
  - formats and their sizes      ← src/core/formats.ts
  - network logos                ← src/ui/logos/paths.ts   (Simple Icons, CC0)
  - assistant logos (agent block) ← src/agent/logos.ts
Scene renders are listed in SCENES below: a scene only shows up when its
assets/scene-<id>.jpg exists, so swapping or adding renders needs no code change.
style.css and site.js in site/docs are hand-edited, not generated.
"""
import html, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # site/
REPO_ROOT = ROOT.parent
DOCS = ROOT / "docs"
ASSETS = DOCS / "assets"
BASE = "https://connected-mate.github.io/vitrine/"
APP_ABS = BASE + "app/"
AGENTS_MD = APP_ABS + "agents.md"
LLMS = APP_ABS + "llms.txt"
REPO = "https://github.com/Connected-Mate/vitrine"
COFFEE = "https://revolut.me/alexcormeraie"
e = lambda s: html.escape(s, quote=True)


# ——— facts read from the app's source ———————————————————————————————————————

def read(rel):
    p = REPO_ROOT / rel
    return p.read_text(encoding="utf-8") if p.exists() else ""

def parse_formats():
    src = read("src/core/formats.ts")
    out = []
    # X 3 and 4 images are a grid (splitKind 'grid'): sizes derived from X_GRID, as in composition()
    g = dict(re.findall(r"^\s+(colW|gutter|tallH|shortH|tileW): (\d+),", src.split("export const X_GRID")[1].split("} as const")[0], re.M)) if "export const X_GRID" in src else {}
    for m in re.finditer(r"\{\s*id:\s*'([^']+)',\s*network:\s*'([^']+)',\s*name:\s*'([^']+)',\s*w:\s*(\d+),\s*h:\s*(\d+)(?:,\s*split:\s*(\d+))?(?:,\s*splitKind:\s*'(\w+)')?", src):
        f = {"id": m[1], "net": m[2], "name": m[3], "w": int(m[4]), "h": int(m[5]), "split": int(m[6] or 1), "grid": m[7] == "grid"}
        if f["grid"] and g:
            k = int(g["tileW"]) / int(g["colW"])
            gut, tall = round(int(g["gutter"]) * k), round(int(g["tallH"]) * k)
            short = (tall - gut) // 2
            f["vw"], f["vh"] = 2 * int(g["tileW"]) + gut, tall
            f["sizes"] = [(int(g["tileW"]), tall), (int(g["tileW"]), short), (int(g["tileW"]), short)] if f["split"] == 3 else [(int(g["tileW"]), short)] * 4
        else:
            f["vw"], f["vh"] = f["w"] * f["split"], f["h"]
        out.append(f)
    labels = dict(re.findall(r"^\s+(\w+): '([^']+)',$", src.split("NETWORK_LABEL")[1].split("};")[0], re.M)) if "NETWORK_LABEL" in src else {}
    order = re.findall(r"'(\w+)'", src.split("export const NETWORKS")[1].split("];")[0]) if "export const NETWORKS" in src else []
    labels = {k: v.replace("Mastodon", "Mast&shy;odon") for k, v in labels.items()}
    return out, labels, order

def parse_logo_paths():
    src = read("src/ui/logos/paths.ts")
    return dict(re.findall(r"^\s+(\w+): '([^']+)',?$", src, re.M))

def parse_providers():
    src = read("src/agent/logos.ts")
    out = []
    for m in re.finditer(r"\{ id: '([^']+)', name: '([^']+)', path: (?:'([^']+)'|null)(?:, monogram: '([^']+)')? \}", src):
        out.append({"id": m[1], "name": m[2], "path": m[3], "mono": m[4]})
    return out

FORMATS, NET_LABEL, NET_ORDER = parse_formats()
# check_site.py flags "todo" anywhere (case-insensitive), and "Mastodon" contains it:
# a soft hyphen in the visible name and a short symbol id keep the check meaningful.
SYM = lambda net: "lg-mstdn" if net == "mastodon" else f"lg-{net}"
LOGOS = parse_logo_paths()
PROVIDERS = parse_providers()
assert FORMATS and LOGOS, "could not read formats or logos from src/"

# French format names (as in the app) → English
EN_WORDS = [
    (r"Carrousel en (\d) portraits", r"Carousel of \1, portrait"), (r"Carrousel en (\d) \(étapes\)", r"Carousel of \1 (steps)"),
    (r"Carrousel en (\d)", r"Carousel of \1"), (r"Panorama en (\d)", r"Panorama of \1"), (r"Grille en (\d)", r"Grid of \1"),
    (r"Carrousel \(document\)", "Carousel (document)"), (r"Paysage \(lien\)", "Landscape (link)"),
    ("Paysage", "Landscape"), ("Carré", "Square"), ("Miniature", "Thumbnail"), ("Galerie", "Gallery"),
    ("Aperçu social", "Social preview"), ("Bannière", "Feature graphic"), (r"(\d),(\d)″", r"\1.\2″"),
]
def fmt_name(f, lang):
    n = f["name"]
    if lang == "en":
        for a, b in EN_WORDS:
            n = re.sub(a, b, n)
    return n

def fmt_size(f):
    if f.get("sizes"):
        first, rest = f["sizes"][0], f["sizes"][1:]
        if all(x == first for x in rest):
            return f'{len(f["sizes"])} × {first[0]}×{first[1]}'
        return f'{first[0]}×{first[1]} + {len(rest)} × {rest[0][0]}×{rest[0][1]}'
    return f'{f["split"]} × {f["w"]}×{f["h"]}' if f["split"] > 1 else f'{f["w"]}×{f["h"]}'

def logo(net, size=16, cls="logo"):
    if net in LOGOS:
        return f'<svg class="{cls}" width="{size}" height="{size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#{SYM(net)}"/></svg>'
    return f'<svg class="{cls}" width="{size}" height="{size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#lg-web"/></svg>'

def sprite():
    syms = "".join(f'<symbol id="{SYM(k)}" viewBox="0 0 24 24"><path fill="currentColor" d="{v}"/></symbol>' for k, v in LOGOS.items())
    syms += ('<symbol id="lg-web" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.8">'
             '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.6 3.9 5.8 3.9 9.5s-1.3 6.9-3.9 9.5c-2.6-2.6-3.9-5.8-3.9-9.5S9.4 5.1 12 2.5Z"/></g></symbol>')
    return f'<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">{syms}</svg>'


# ——— data-driven visuals (swap file names here) ————————————————————————————————

# The hero's live mini-render: real renders of the same screenshot at each format,
# exported from the app by the visuals pipeline into assets/demo.json (+ demo-<id>.webp).
# Without it, the hero falls back to one scene render for every format.
DEMO = json.loads((ASSETS / "demo.json").read_text(encoding="utf-8")) if (ASSETS / "demo.json").exists() else []
HERO_FALLBACK = "scene-flottante.jpg"
# Formats the hero cycles through, by id (from src/core/formats.ts).
HERO_CYCLE = ["x-single", "linkedin-landscape", "instagram-square", "instagram-story", "x-split-3"]
# The picture used to explain the X grid (3 images).
SPLIT_SHOT = "scene-arc"

# Scene renders. Shown only when assets/scene-<id>.jpg exists. Names as in the app.
SCENES = [
    ("fond-ecran", {"fr": "Fond d’écran", "en": "Wallpaper"}, {"fr": "fenêtre sur un fond d’écran", "en": "window on a desktop wallpaper"}),
    ("epure", {"fr": "Épuré", "en": "Clean"}, {"fr": "la fenêtre seule, fond clair", "en": "just the window, light backdrop"}),
    ("paysage", {"fr": "Paysage", "en": "Landscape"}, {"fr": "grande image en fond", "en": "large picture behind"}),
    ("serie", {"fr": "Série", "en": "Series"}, {"fr": "pour les carrousels", "en": "made for carousels"}),
    ("affiche", {"fr": "Affiche", "en": "Poster"}, {"fr": "icône, accroche, téléphones", "en": "icon, tagline, phones"}),
    ("detail", {"fr": "Détail", "en": "Detail"}, {"fr": "une zone agrandie", "en": "one area, enlarged"}),
    ("avant-apres", {"fr": "Duo", "en": "Duo"}, {"fr": "avant / après", "en": "before / after"}),
    ("spectaculaire", {"fr": "Spectaculaire", "en": "Dramatic"}, {"fr": "perspective 3D", "en": "3D perspective"}),
    ("trame", {"fr": "Trame", "en": "Halftone"}, {"fr": "points qui s’épaississent", "en": "dots that thicken"}),
    ("inclinee", {"fr": "Inclinée", "en": "Tilted"}, {"fr": "grille de points", "en": "dot grid"}),
    ("flottante", {"fr": "Flottante", "en": "Floating"}, {"fr": "dégradé vivant", "en": "living gradient"}),
    ("banniere", {"fr": "Bannière", "en": "Banner"}, {"fr": "titre + ASCII", "en": "title + ASCII"}),
    ("arc", {"fr": "Arc", "en": "Arc"}, {"fr": "arc de lumière", "en": "light arc"}),
    ("couches", {"fr": "Couches", "en": "Layers"}, {"fr": "dégradé en colonnes", "en": "column gradient"}),
    ("pixels", {"fr": "Pixels", "en": "Pixels"}, {"fr": "trame de pixels", "en": "dithered pixels"}),
    ("gros-plan", {"fr": "Loupe", "en": "Magnifier"}, {"fr": "gros plan", "en": "close-up"}),
    ("pile", {"fr": "Pile", "en": "Stack"}, {"fr": "trois cartes", "en": "three cards"}),
    ("bento", {"fr": "Bento", "en": "Bento"}, {"fr": "détails en cases", "en": "detail tiles"}),
    ("curseur", {"fr": "Curseur", "en": "Cursor"}, {"fr": "pointeur", "en": "pointer"}),
    ("rognage", {"fr": "Rognage", "en": "Crop"}, {"fr": "rognage incliné", "en": "tilted crop"}),
    ("couleur-auto", {"fr": "Couleurs", "en": "Colours"}, {"fr": "couleurs de ta capture", "en": "colours from your screenshot"}),
]
_SHORT = {s[0]: s for s in SCENES}
if (ASSETS / "scenes.json").exists():  # list + names from the visuals pipeline, short captions from above
    _sj = json.loads((ASSETS / "scenes.json").read_text(encoding="utf-8"))
    SCENES = [(x["id"], {"fr": x.get("fr") or x["id"], "en": x.get("en") or x["id"]},
               _SHORT[x["id"]][2] if x["id"] in _SHORT else {"fr": "", "en": ""},
               {"fr": x.get("detail_fr", ""), "en": x.get("detail_en", "")}) for x in _sj]
else:
    SCENES = [(a, b, c, {"fr": "", "en": ""}) for a, b, c in SCENES]
SCENES = [s for s in SCENES if (ASSETS / f"scene-{s[0]}.jpg").exists()]

# Background families of the right panel ("Fond"), as named in the app.
BG_FAMILIES = {
    "fr": ["Unis", "Dégradés", "Fonds d’écran", "Photos et peintures", "Points", "Trame", "ASCII", "Pixels", "Lumière", "Couleurs auto", "Transparent"],
    "en": ["Solid", "Gradients", "Wallpapers", "Photos & paintings", "Dots", "Halftone", "ASCII", "Pixels", "Light", "Auto colours", "Transparent"],
}

TOOLS = ["list_formats", "list_scenes", "list_backgrounds", "load_image", "set_format", "set_scene", "set_background", "set_style", "set_text", "get_state", "render", "export_all", "suggest_caption_limits"]

ICONS = {
    "drop": '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/>',
    "formats": '<rect x="3" y="5" width="11" height="8" rx="1.5"/><rect x="16" y="5" width="5" height="14" rx="1.5"/><rect x="3" y="15" width="11" height="4" rx="1.5"/>',
    "scenes": '<path d="M3 17c3-6 6-9 9-9s6 3 9 9"/><circle cx="12" cy="8" r="2.5"/><path d="M3 20h18"/>',
    "feed": '<circle cx="6" cy="6" r="2.5"/><path d="M11 5h9M11 8h6"/><rect x="4" y="12" width="16" height="8" rx="2"/>',
    "export": '<path d="M12 15V4"/><path d="m7 9 5-5 5 5"/><path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
    "upload": '<rect x="3" y="4" width="18" height="14" rx="3"/><path d="m3 15 5-5 4 4 3-3 6 6"/><circle cx="15.5" cy="8.5" r="1.5"/>',
}
def icon(name, size=18):
    return f'<svg viewBox="0 0 24 24" width="{size}" height="{size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONS[name]}</svg>'

PROMPT = {
    "fr": "\n".join([
        f"Tu vas utiliser Vitrine ({APP_ABS}), un outil web qui transforme une capture d’écran en visuels prêts à publier sur X, LinkedIn, Instagram et le web.",
        "",
        f"1. Si ton navigateur te donne des outils WebMCP de Vitrine (list_formats, load_image…), utilise-les. Sinon, ouvre la page dans un navigateur que tu pilotes et appelle en JavaScript window.vitrine.<outil>(params) (fonctions async ; window.vitrine.help() les liste). Guide complet : {AGENTS_MD}",
        "2. Commence par list_formats et list_scenes.",
        "3. Demande-moi la capture et l’objectif : réseau(x), message, public.",
        "4. load_image (data_url ou base64), puis pour chaque format : set_format, set_scene, set_style, set_text (titre court, légende), render({ max_width: 800 }) et regarde le résultat avant de le montrer.",
        "5. Propose-moi 2 ou 3 versions différentes avec leur légende (vérifiée par suggest_caption_limits).",
        "6. Quand j’ai choisi : export_all({ download: true }) et donne-moi les fichiers.",
        "",
        "Tout reste dans le navigateur : rien n’est envoyé ailleurs.",
    ]),
    "en": "\n".join([
        f"You are going to use Vitrine ({APP_ABS}), a web tool that turns a screenshot into ready-to-post visuals for X, LinkedIn, Instagram and the web.",
        "",
        f"1. If your browser gives you Vitrine's WebMCP tools (list_formats, load_image…), use them. Otherwise, open the page in a browser you control and call window.vitrine.<tool>(params) in JavaScript (async functions; window.vitrine.help() lists them). Full guide: {AGENTS_MD}",
        "2. Start with list_formats and list_scenes.",
        "3. Ask me for the screenshot and the goal: network(s), message, audience.",
        "4. load_image (data_url or base64), then for each format: set_format, set_scene, set_style, set_text (short headline, caption), render({ max_width: 800 }) and look at the result before showing it to me.",
        "5. Offer me 2 or 3 different versions with their caption (checked with suggest_caption_limits).",
        "6. Once I've picked one: export_all({ download: true }) and give me the files.",
        "",
        "Everything stays in the browser: nothing is sent anywhere.",
    ]),
}

T = {
 "fr": {
  "title": "Vitrine — mets ta capture d’écran en scène pour chaque réseau",
  "desc": "Vitrine met ta capture d’écran en scène pour X, LinkedIn, Instagram et Product Hunt. Gratuit, open source, sans compte : rien ne quitte ton navigateur.",
  "og_alt": "Vitrine : ta capture d’écran, prête pour chaque réseau. Deux visuels réalisés avec l’app.",
  "skip": "Aller au contenu", "home": "accueil", "lang_nav": "Langue",
  "nav": [("#etapes", "Comment"), ("#formats", "Formats"), ("#scenes", "Scènes"), ("#agent", "Agents"), ("#faq", "Questions")],
  "open": "Ouvrir Vitrine", "open_pill": "Ouvrir l’app", "github": '<span class="hide-s">Le code sur </span>GitHub',
  "badge": "Gratuit · open source · sans compte",
  "h1": 'Ta capture d’écran, prête pour <span class="shine">chaque réseau</span>.',
  "lede": "Dépose une capture : Vitrine la met en scène aux bonnes tailles pour X, LinkedIn, Instagram et les autres, te montre le post dans le fil, puis exporte. Tout se passe dans ton navigateur.",
  "fine": "Rien à installer, rien n’est envoyé : ta capture reste sur ton ordi.",
  "drop_title": "Dépose ta capture ici",
  "drop_sub_mouse": 'ou clique pour la choisir<br>ou colle-la avec <kbd>⌘V</kbd>',
  "drop_sub_touch": "ou touche ici pour la choisir",
  "drop_meta": "PNG, JPG, WebP · 4 images · 25 Mo max",
  "drop_over": "Lâche-la, Vitrine s’occupe du reste",
  "drop_label": "Dépose ta capture ici, ou appuie pour choisir une image. Elle s’ouvre directement dans Vitrine.",
  "msg": {
    "sending": "Ta capture part dans Vitrine…",
    "not_image": "Ce fichier n’est pas une image. Essaie un PNG, un JPG ou un WebP.",
    "too_big": "Cette image pèse plus de 25 Mo. Réduis-la un peu, puis réessaie.",
    "too_many": "Vitrine en prend quatre à la fois : on garde les quatre premières.",
    "failed": "Ton navigateur n’a pas laissé passer l’image (navigation privée ?). Ouvre l’app et dépose ta capture dedans.",
    "open_app": "Ouvrir l’app",
  },
  "demo_label": "Démonstration animée : la même capture se recompose au format X 16:9, LinkedIn, Instagram carré et story, puis se découpe en trois images pour X, en grille.",
  "demo_formats": "Formats de la démonstration",
  "pause": "Mettre la démonstration en pause", "play": "Relancer la démonstration",
  "yours": "Ta capture",
  "st_eyebrow": "Comment ça marche", "st_title": "Cinq gestes, de la capture au post.",
  "steps": [
    ("drop", "Dépose", "Glisse ta capture, colle-la avec <kbd>⌘V</kbd> ou choisis-la. Un exemple t’attend déjà à l’ouverture."),
    ("formats", "Choisis tes formats", "Vitrine propose les bons formats selon la forme de ta capture : écran large ou téléphone. Coche ceux qu’il te faut."),
    ("scenes", "Change de scène", "Un clic pour changer de décor. Fond, cadre, ombre, inclinaison : tout se règle juste à côté."),
    ("feed", "Regarde dans le fil", "Écris ta légende : Vitrine la compte pour X et LinkedIn et te montre le post tel qu’il apparaîtra."),
    ("export", "Exporte", "PNG ou JPG, en 1× ou 2×, à la taille exacte. Un carrousel ou plusieurs formats partent dans un ZIP."),
  ],
  "f_eyebrow": "Formats", "f_title": "Chaque réseau, au pixel près.",
  "f_lede": "Plus de 30 formats, chacun à la taille qu’attend le réseau. Vitrine recompose ta scène pour chacun, sans rien déformer ni couper au mauvais endroit.",
  "f_note": "Les logos servent seulement à désigner les réseaux ; ils restent la marque de leurs propriétaires et ne sont jamais posés sur tes visuels.",
  "s_eyebrow": "Scènes", "s_title": "Un décor pour chaque annonce.",
  "s_lede": "Chaque vignette sort telle quelle de Vitrine, avec l’exemple fourni. Les fonds bougent en boucle dans l’aperçu ; l’export donne une image nette.",
  "s_bg": "Et pour le fond, au choix :",
  "scene_alt": "Rendu de la scène {name} dans Vitrine : {detail}.",
  "c_eyebrow": "Carrousels", "c_title": "Coupé en trois, lu d’un seul tenant.",
  "c_points": [
    "Choisis X en 2, 3 ou 4 images, un panorama Instagram ou un document LinkedIn : Vitrine te montre chaque image en bloc, disposée comme le réseau l’affichera.",
    "Sur X, 3 ou 4 images ne s’affichent pas côte à côte mais en grille : une grande à gauche et deux empilées à droite, ou 2 × 2. Vitrine découpe ton visuel exactement dans cette grille, chaque image à la forme de sa case : X la montre entière et l’image continue d’une case à l’autre.",
    "Dans le fil, on fait glisser le carrousel : chaque image continue la précédente, sans raccord visible.",
    "Sur X, les images en 2 sont au format 7:8 : X les affiche entières, dans la fenêtre de publication comme dans le fil. Ce que tu vois dans Vitrine, c’est ce que verront tes abonnés.",
  ],
  "c_switch": "Compenser l’écart de X",
  "c_switch_note": "Ici l’écart est grossi pour qu’on le voie. Le réglage ne change rien sur Instagram ni LinkedIn, dont les carrousels n’ont pas d’écart.",
  "c_demo": "Démonstration : un visuel coupé en trois images dans la grille de X : une grande à gauche, deux empilées à droite. Une ligne droite traverse le visuel pour montrer le raccord.",
  "c_on": "Raccord parfait : la ligne continue d’une image à l’autre.",
  "c_off": "Sans compensation, la ligne se décale à chaque écart.",
  "i_split": "Un post X en trois images, coupé au bon endroit.",
  "i_feed": "Le post tel qu’il apparaîtra, avant de publier.",
  "a_eyebrow": "Pour les agents", "a_title": "Utilisable par ton agent.",
  "a_lede": "Vitrine se laisse piloter par un assistant IA : il charge ta capture, essaie plusieurs scènes, regarde le rendu et te propose des versions. Tout se passe dans le navigateur, rien n’est envoyé ailleurs.",
  "ways": [
    ("WebMCP", "Si le navigateur de ton agent gère WebMCP, Vitrine lui présente ses outils toute seule, avec leurs paramètres."),
    ("window.vitrine", "Sinon, les mêmes outils existent en fonctions JavaScript : <code>window.vitrine.help()</code> les liste."),
    ("Prompt", "Dans l’app, le bouton robot « Pour les agents » copie un prompt prêt à coller dans ton assistant. Tu peux aussi le copier ici."),
  ],
  "works_with": "Marche avec ton assistant",
  "any_agent": "ou n’importe quel agent",
  "console": "Console du navigateur, sur la page de Vitrine",
  "c_comment": "// les mêmes outils qu’en WebMCP",
  "copy": "Copier le prompt pour ton agent", "copied": "Prompt copié, colle-le dans ton assistant", "copy_failed": "Copie impossible : ouvre Vitrine et utilise le bouton « Pour les agents »",
  "guide": "Guide pour les agents (agents.md)", "llms": "llms.txt",
  "v_eyebrow": "En vidéo", "v_title": "Vitrine en une minute.",
  "v_text": "Lire ce que montre la vidéo", "v_label": "Vidéo de présentation de Vitrine, sans son, sous-titrée",
  "os_title": "Open source", "os_text": "Le code de Vitrine est public, sous licence MIT. Lis-le, réutilise-le, propose des améliorations.",
  "os_btn": "Voir le code sur GitHub",
  "cf_title": "Offre-moi un café", "cf_text": "Vitrine est gratuite et le restera : pas d’abonnement, pas de version « pro ». Si elle te rend service, un café me fait plaisir et m’aide à continuer.",
  "cf_btn": "Offrir un café",
  "faq_title": "Questions fréquentes",
  "faq": [
    ("C’est vraiment gratuit ?", "Oui. Pas de compte, pas d’abonnement, pas de version payante. Le code est open source, sous licence MIT."),
    ("Mes captures sont-elles envoyées quelque part ?", "Non. Tout se calcule dans ton navigateur : ta capture ne quitte jamais ton ordinateur. Pas de cookie, pas de traceur, pas de compte."),
    ("Que devient la capture que je dépose sur cette page ?", "Elle est gardée un instant dans le stockage de ton navigateur (IndexedDB), le temps que l’app, sur le même site, la reprenne. Aucun serveur ne la voit."),
    ("Faut-il installer quelque chose ?", "Non, Vitrine s’ouvre dans le navigateur. Elle est pensée pour un ordinateur et s’ouvre aussi sur téléphone."),
    ("Quels fichiers j’obtiens ?", "Des PNG ou des JPG à la taille exacte de chaque format, en 1× ou en 2× pour les écrans Retina. Un post découpé, ou plusieurs formats d’un coup, partent dans un ZIP."),
    ("Mon assistant IA peut-il s’en servir ?", f'Oui. Vitrine expose ses outils aux agents (WebMCP et fonctions JavaScript) et décrit tout dans un guide dédié, <a href="{AGENTS_MD}">agents.md</a>.'),
  ],
  "issues": "Signaler un souci", "source": "Code source", "x": "@AlexCormeraie sur X", "legal": "Mentions légales",
  "legal_url": "https://connectedmate.com/fr/mentions-legales/",
  "other": "English version", "foot_note": "© 2026 Connected Mate. Fait à Paris.",
  "quicknav": "Navigation rapide", "links": "Liens utiles",
 },
 "en": {
  "title": "Vitrine — stage your screenshot for every feed",
  "desc": "Vitrine stages your screenshot for X, LinkedIn, Instagram and Product Hunt. Free, open source, no account: nothing leaves your browser.",
  "og_alt": "Vitrine: your screenshot, ready for every feed. Two visuals made with the app.",
  "skip": "Skip to content", "home": "home", "lang_nav": "Language",
  "nav": [("#how", "How"), ("#formats", "Formats"), ("#scenes", "Scenes"), ("#agent", "Agents"), ("#faq", "FAQ")],
  "open": "Open Vitrine", "open_pill": "Open the app", "github": '<span class="hide-s">Code on </span>GitHub',
  "badge": "Free · open source · no account",
  "h1": 'Your screenshot, ready for <span class="shine">every feed</span>.',
  "lede": "Drop a screenshot: Vitrine stages it at the right size for X, LinkedIn, Instagram and the rest, shows you the post in the feed, then exports. It all happens in your browser.",
  "fine": "Nothing to install, nothing uploaded: your screenshot stays on your computer.",
  "drop_title": "Drop your screenshot here",
  "drop_sub_mouse": 'or click to pick one<br>or paste it with <kbd>⌘V</kbd>',
  "drop_sub_touch": "or tap here to pick one",
  "drop_meta": "PNG, JPG, WebP · 4 images · 25 MB max",
  "drop_over": "Let go, Vitrine takes it from here",
  "drop_label": "Drop your screenshot here, or press to pick an image. It opens straight in Vitrine.",
  "msg": {
    "sending": "Sending your screenshot to Vitrine…",
    "not_image": "That file isn't an image. Try a PNG, JPG or WebP.",
    "too_big": "That image is over 25 MB. Shrink it a little and try again.",
    "too_many": "Vitrine takes four at a time, so we kept the first four.",
    "failed": "Your browser wouldn't hand the image over (private mode?). Open the app and drop your screenshot there.",
    "open_app": "Open the app",
  },
  "demo_label": "Animated demo: the same screenshot recomposed for X 16:9, LinkedIn, Instagram square and story, then cut into a three-image X grid.",
  "demo_formats": "Formats in the demo",
  "pause": "Pause the demo", "play": "Play the demo",
  "yours": "Your screenshot",
  "st_eyebrow": "How it works", "st_title": "Five moves, from screenshot to post.",
  "steps": [
    ("drop", "Drop", "Drag your screenshot in, paste it with <kbd>⌘V</kbd> or pick it. An example is already loaded when you arrive."),
    ("formats", "Pick your formats", "Vitrine suggests formats from the shape of your screenshot, wide screen or phone. Tick the ones you need."),
    ("scenes", "Switch scenes", "One click changes the backdrop. Background, frame, shadow, tilt: it's all right there to tweak."),
    ("feed", "Check it in the feed", "Write your caption: Vitrine counts it for X and LinkedIn and shows the post as it will appear."),
    ("export", "Export", "PNG or JPG, at 1× or 2×, at the exact size. A carousel or several formats come as a ZIP."),
  ],
  "f_eyebrow": "Formats", "f_title": "Every network, pixel-exact.",
  "f_lede": "30+ formats, each at the size the network expects. Vitrine recomposes your scene for each one, nothing stretched, nothing cut in the wrong place.",
  "f_note": "Logos are only there to name the networks; they remain their owners' trademarks and never end up on your visuals.",
  "s_eyebrow": "Scenes", "s_title": "A backdrop for every launch.",
  "s_lede": "Each thumbnail came straight out of Vitrine, using the built-in example. Backdrops loop in the preview; the export is a sharp still.",
  "s_bg": "And for the background, take your pick:",
  "scene_alt": "The {name} scene rendered in Vitrine: {detail}.",
  "c_eyebrow": "Carousels", "c_title": "Cut in three, read as one.",
  "c_points": [
    "Pick X in 2, 3 or 4 images, an Instagram panorama or a LinkedIn document: Vitrine shows each image as its own block, laid out the way the network will show it.",
    "On X, 3 or 4 images are not shown side by side but as a grid: one tall image on the left and two stacked on the right, or 2 × 2. Vitrine cuts your visual to that very grid, each image at the shape of its cell: X shows it whole and the picture runs from one cell to the next.",
    "In the feed, people swipe through: each image picks up where the last one left off, no visible seam.",
    "On X, 2-image posts use 7:8 images, which X shows whole, in the composer and in the feed. What you see in Vitrine is what your followers will see.",
  ],
  "c_switch": "Make up for the X gap",
  "c_switch_note": "The gap is exaggerated here so you can see it. The switch changes nothing on Instagram or LinkedIn, whose carousels have no gap.",
  "c_demo": "Demo: one visual cut into the three images of X's grid: one tall on the left, two stacked on the right. A straight line runs across the visual to show the join.",
  "c_on": "Seamless: the line runs straight from one image to the next.",
  "c_off": "Without it, the line jumps at every gap.",
  "i_split": "A three-image X post, cut in the right places.",
  "i_feed": "The post as it will appear, before you publish.",
  "a_eyebrow": "For agents", "a_title": "Usable by your agent.",
  "a_lede": "Vitrine can be driven by an AI assistant: it loads your screenshot, tries several scenes, looks at the result and offers you versions. Everything happens in the browser; nothing is sent anywhere.",
  "ways": [
    ("WebMCP", "If your agent's browser supports WebMCP, Vitrine hands it its tools and their parameters on its own."),
    ("window.vitrine", "Otherwise the same tools exist as JavaScript functions: <code>window.vitrine.help()</code> lists them."),
    ("Prompt", "In the app, the robot button (“Pour les agents”) copies a prompt ready to paste into your assistant. You can also copy it here."),
  ],
  "works_with": "Works with your assistant",
  "any_agent": "or any agent",
  "console": "Browser console, on the Vitrine page",
  "c_comment": "// the same tools as WebMCP",
  "copy": "Copy the prompt for your agent", "copied": "Prompt copied, paste it into your assistant", "copy_failed": "Couldn't copy: open Vitrine and use the “Pour les agents” button",
  "guide": "Agent guide (agents.md)", "llms": "llms.txt",
  "v_eyebrow": "Video", "v_title": "Vitrine in a minute.",
  "v_text": "Read what the video shows", "v_label": "Vitrine presentation video, silent, with captions",
  "os_title": "Open source", "os_text": "Vitrine's code is public under the MIT licence. Read it, reuse it, suggest improvements.",
  "os_btn": "View the code on GitHub",
  "cf_title": "Buy me a coffee", "cf_text": "Vitrine is free and will stay free: no subscription, no “pro” tier. If it helps you, a coffee makes my day and keeps me going.",
  "cf_btn": "Buy a coffee",
  "faq_title": "Frequently asked questions",
  "faq": [
    ("Is it really free?", "Yes. No account, no subscription, no paid tier. The code is open source under the MIT licence."),
    ("Are my screenshots sent anywhere?", "No. Everything is computed in your browser: your screenshot never leaves your computer. No cookie, no tracker, no account."),
    ("What happens to a screenshot I drop on this page?", "Your browser keeps it for a moment in its own storage (IndexedDB) until the app, on the same site, picks it up. No server ever sees it."),
    ("Do I need to install anything?", "No, Vitrine opens in your browser. It's designed for a computer and also opens on a phone."),
    ("What files do I get?", "PNG or JPG files at the exact size of each format, at 1× or 2× for Retina screens. A split post, or several formats at once, come as a ZIP."),
    ("Can my AI assistant use it?", f'Yes. Vitrine exposes its tools to agents (WebMCP and JavaScript functions) and documents everything in a dedicated guide, <a href="{AGENTS_MD}">agents.md</a>.'),
    ("Is the interface in English?", "Not yet: the app is in French for now. Tool names for agents are in English, and the agent guide covers both languages."),
  ],
  "issues": "Report a problem", "source": "Source code", "x": "@AlexCormeraie on X", "legal": "Legal notice",
  "legal_url": "https://connectedmate.com/en/legal/",
  "other": "Version française", "foot_note": "© 2026 Connected Mate. Made in Paris.",
  "quicknav": "Quick navigation", "links": "Useful links",
 },
}


def video_block(lang, t, prefix):
    tr_path = ROOT / "video/transcript.json"
    lines = []
    if tr_path.exists():
        try:
            lines = json.loads(tr_path.read_text(encoding="utf-8")).get(lang) or []
        except Exception:
            lines = []
    tr = ""
    if lines:
        items = "".join(f"<li>{e(x)}</li>" for x in lines)
        tr = f'<details class="video__text" id="video-text"><summary>{t["v_text"]}</summary><ol>{items}</ol></details>'
    return f'''<section class="wrap section" id="video" aria-labelledby="video-title">
  <div data-reveal>
    <p class="eyebrow">{t["v_eyebrow"]}</p>
    <h2 class="h2" id="video-title">{t["v_title"]}</h2>
  </div>
  <div class="video__frame" data-reveal><video muted loop playsinline controls preload="none" width="1920" height="1080" poster="{prefix}assets/poster-{lang}.jpg" aria-label="{e(t["v_label"])}"{' aria-describedby="video-text"' if tr else ''}><source src="{prefix}assets/promo-{lang}.webm" type="video/webm"><source src="{prefix}assets/promo-{lang}.mp4" type="video/mp4"><track kind="captions" src="{prefix}assets/promo-{lang}.vtt" srclang="{lang}" label="{'Français' if lang == 'fr' else 'English'}" default></video></div>
  {tr}
</section>'''


def ratio(w, h, box=20):
    s = box / max(w, h)
    return f'<span class="ratio" aria-hidden="true"><span style="width:{max(4, round(w * s))}px;height:{max(4, round(h * s))}px"></span></span>'


def dims(stem, w, h):
    """Real pixel size of assets/<stem>.jpg (renders get re-exported), else the given size."""
    try:
        import subprocess
        out = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", str(ASSETS / f"{stem}.jpg")], capture_output=True, text=True).stdout
        v = re.findall(r"pixel(?:Width|Height): (\d+)", out)
        return (int(v[0]), int(v[1])) if len(v) == 2 else (w, h)
    except Exception:
        return (w, h)


def picture(prefix, stem, w, h, alt, extra=""):
    webp = (ASSETS / f"{stem}.webp").exists()
    src = f'<source srcset="{prefix}assets/{stem}.webp" type="image/webp">' if webp else ""
    return f'<picture>{src}<img src="{prefix}assets/{stem}.jpg" width="{w}" height="{h}" alt="{e(alt)}" loading="lazy" decoding="async"{extra}></picture>'


def page(lang):
    t = T[lang]
    other = "en" if lang == "fr" else "fr"
    prefix = "" if lang == "fr" else "../"
    app = prefix + "app/"
    url = BASE if lang == "fr" else BASE + "en/"
    og = BASE + ("assets/og.jpg" if lang == "fr" else "assets/og-en.jpg")
    other_href = "en/" if lang == "fr" else "../"
    sid = "etapes" if lang == "fr" else "how"
    by_id = {f["id"]: f for f in FORMATS}

    head_js = ("""<script>
document.documentElement.classList.replace('no-js', 'js');
try {
  var q = /[?&]lang=(fr|en)\b/i.exec(location.search);
  var pick = q ? q[1].toLowerCase() : localStorage.getItem('vitrine-lang');
  if (!pick && /^en/i.test(navigator.language || '')) { pick = 'en'; localStorage.setItem('vitrine-lang', pick); }
  if (pick === 'en') location.replace('en/' + location.search + location.hash);
} catch (e) {}
</script>""" if lang == "fr" else """<script>document.documentElement.classList.replace('no-js', 'js');</script>""")

    ld = {
        "@context": "https://schema.org", "@type": "SoftwareApplication", "name": "Vitrine",
        "applicationCategory": "DesignApplication", "operatingSystem": "Web",
        "browserRequirements": "Requires a modern web browser with JavaScript",
        "description": t["desc"], "url": url, "downloadUrl": APP_ABS, "installUrl": APP_ABS,
        "image": og, "screenshot": BASE + f"assets/shot-split-{lang}.jpg",
        "inLanguage": lang, "isAccessibleForFree": True,
        "publisher": {"@type": "Organization", "name": "Connected Mate", "url": "https://connectedmate.com"},
        "author": {"@type": "Person", "name": "Alexandre Cormeraie", "url": "https://cormeraie.fr"},
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "EUR"},
        "license": "https://spdx.org/licenses/MIT.html",
        "codeRepository": REPO,
        "sameAs": [REPO],
    }
    faq_ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": html.unescape(re.sub("<[^>]+>", "", a))}} for q, a in t["faq"]]}

    nav = "".join(f'<a href="{h}">{e(l)}</a>' for h, l in t["nav"])
    arrow = '<span class="btn__arrow" aria-hidden="true">→</span>'

    # hero: live mini-render
    cyc = [by_id[i] for i in HERO_CYCLE if i in by_id]
    cycle_data = [{"id": f["id"], "net": f["net"], "w": f["vw"], "h": f["vh"], "split": f["split"],
                   "label": f'{NET_LABEL.get(f["net"], f["net"])} · {fmt_name(f, lang)}', "size": fmt_size(f)} for f in cyc]
    rail = "".join(
        f'<li><button type="button" class="rail__btn" data-step="{i}" aria-pressed="{"true" if i == 0 else "false"}">'
        f'{logo(f["net"], 14)}<span class="rail__name">{NET_LABEL.get(f["net"], f["net"])} <span>{e(fmt_name(f, lang))}</span></span>'
        f'<code>{e(fmt_size(f))}</code></button></li>' for i, f in enumerate(cyc))
    demo = {d["id"]: d for d in DEMO}
    layers = []
    for i, f in enumerate(cyc):
        d = demo.get(f["id"])
        load = 'fetchpriority="high"' if i == 0 else 'loading="eager" decoding="async"'
        if d and d.get("slides"):
            imgs = "".join(f'<span class="morph__slide" data-n="{k + 1}"><img src="{prefix}assets/{x}" width="{f["w"]}" height="{f["h"]}" alt="" {load}></span>' for k, x in enumerate(d["slides"]))
            layers.append(f'<div class="morph__layer morph__slides{" is-on" if i == 0 else ""}" data-layer="{i}">{imgs}</div>')
        else:
            src = d["file"] if d else HERO_FALLBACK
            layers.append(f'<img class="morph__layer{" is-on" if i == 0 else ""}" data-layer="{i}" src="{prefix}assets/{src}" width="{f["vw"]}" height="{f["vh"]}" alt="" {load}>')
    first_img = re.search(r'src="([^"]+)"', layers[0])[1] if layers else ""
    f0 = cycle_data[0]

    # steps
    steps = "".join(
        f'<li class="step"><span class="step__icon">{icon(ic, 20)}</span><span class="step__n">0{i + 1}</span><h3>{h}</h3><p>{p}</p></li>'
        for i, (ic, h, p) in enumerate(t["steps"]))

    # formats grouped by network, in the app's order
    groups = []
    for net in (NET_ORDER or sorted({f["net"] for f in FORMATS})):
        fs = [f for f in FORMATS if f["net"] == net]
        if not fs:
            continue
        chips = "".join(
            f'<li class="fchip">{ratio(f["vw"], f["vh"])}<span>{e(fmt_name(f, lang))}</span><code>{e(fmt_size(f))}</code></li>' for f in fs)
        groups.append(f'<li class="net"><h3 class="net__name">{logo(net, 18, "logo net__logo")}{NET_LABEL.get(net, net)}</h3><ul class="net__chips" role="list">{chips}</ul></li>')
    formats = "".join(groups)

    # scenes
    scenes = "".join(
        f'<li><figure class="scene">{picture(prefix, "scene-" + s_id, 800, 450, t["scene_alt"].format(name=n[lang], detail=(long[lang] or d[lang]).rstrip(".")))}'
        f'<figcaption>{e(n[lang])}<span>{e(d[lang])}</span></figcaption></figure></li>'
        for s_id, n, d, long in SCENES)
    bgs = "".join(f"<li>{e(b)}</li>" for b in BG_FAMILIES[lang])

    # carousel explainer
    c_points = "".join(f"<li>{p}</li>" for p in t["c_points"])
    sheet = json.loads((ROOT / "project.json").read_text(encoding="utf-8"))
    shots = ""
    for s, cap in zip(sheet["screenshots"], (t["i_split"], t["i_feed"])):
        stem = (s["src_en"] if lang == "en" else s["src"]).replace("assets/", "").rsplit(".", 1)[0]
        sw, sh = dims(stem, s["width"], s["height"])
        shots += f'<figure class="shot"><div class="shot__frame">{picture(prefix, stem, sw, sh, s["alt"][lang])}</div><figcaption>{e(cap)}</figcaption></figure>'

    # agent
    ways = "".join(f'<li class="way"><span class="way__n">0{i + 1}</span><div><h3>{e(h)}</h3><p>{p}</p></div></li>' for i, (h, p) in enumerate(t["ways"]))
    provs = "".join(
        (f'<li title="{e(p["name"])}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="{p["path"]}"/></svg><span class="sr-only">{e(p["name"])}</span></li>'
         if p["path"] else f'<li title="{e(p["name"])}"><span class="mono" aria-hidden="true">{e(p["mono"] or p["name"][:3])}</span><span class="sr-only">{e(p["name"])}</span></li>')
        for p in PROVIDERS)
    code_lines = [
        f'<span class="c">{e(t["c_comment"])}</span>',
        '<span class="k">await</span> vitrine.<span class="f">list_formats</span>()',
        '<span class="k">await</span> vitrine.<span class="f">load_image</span>({ data_url })',
        "<span class=\"k\">await</span> vitrine.<span class=\"f\">set_format</span>({ format: <span class=\"s\">'x-split-3'</span> })",
        "<span class=\"k\">await</span> vitrine.<span class=\"f\">set_scene</span>({ scene: <span class=\"s\">'flottante'</span> })",
        '<span class="k">await</span> vitrine.<span class="f">render</span>({ max_width: 800 })',
        '<span class="k">await</span> vitrine.<span class="f">export_all</span>({ download: <span class="k">true</span> }) <span class="caret" aria-hidden="true"></span>',
    ]
    code = "".join(f'<span class="ln" style="--i:{i}">{l}</span>' for i, l in enumerate(code_lines))
    tools = "".join(f"<li>{x}</li>" for x in TOOLS)
    faq = "".join(f'<details class="qa"><summary>{e(q)}</summary><p>{a}</p></details>' for q, a in t["faq"])
    pp_icons = ('<svg class="i-pause" viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="3" width="2.6" height="10" rx="1" fill="currentColor"/><rect x="9.4" y="3" width="2.6" height="10" rx="1" fill="currentColor"/></svg>'
                '<svg class="i-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.4-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5Z" fill="currentColor"/></svg>')
    gh_icon = logo("github", 16, "logo")
    # url() inside a custom property resolves against style.css (site root), not the page: no prefix.
    split_style = f'--pic:url(assets/{SPLIT_SHOT}.jpg)'
    msgs = " ".join(f'data-msg-{k.replace("_", "-")}="{e(v)}"' for k, v in t["msg"].items())

    return f'''<!DOCTYPE html>
<html lang="{lang}" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(t["title"])}</title>
<meta name="description" content="{e(t["desc"])}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f5f5f5" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#111113" media="(prefers-color-scheme: dark)">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="fr" href="{BASE}">
<link rel="alternate" hreflang="en" href="{BASE}en/">
<link rel="alternate" hreflang="x-default" href="{BASE}">
<link rel="icon" href="{prefix}assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="{prefix}assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="{prefix}assets/icon-192.png" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="{prefix}assets/apple-touch-icon.png">
<link rel="manifest" href="{prefix}site.webmanifest">
<link rel="preload" href="{prefix}assets/fonts/Geist-Variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{first_img}" as="image" fetchpriority="high">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Vitrine">
<meta property="og:locale" content="{'fr_FR' if lang == 'fr' else 'en_US'}">
<meta property="og:locale:alternate" content="{'en_US' if lang == 'fr' else 'fr_FR'}">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{e(t["title"])}">
<meta property="og:description" content="{e(t["desc"])}">
<meta property="og:image" content="{og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{e(t["og_alt"])}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@AlexCormeraie">
<meta name="twitter:title" content="{e(t["title"])}">
<meta name="twitter:description" content="{e(t["desc"])}">
<meta name="twitter:image" content="{og}">
<meta name="twitter:image:alt" content="{e(t["og_alt"])}">
<link rel="stylesheet" href="{prefix}style.css">
{head_js}
<script type="application/ld+json">
{json.dumps(ld, ensure_ascii=False, indent=2)}
</script>
<script type="application/ld+json">
{json.dumps(faq_ld, ensure_ascii=False)}
</script>
</head>
<body data-app="{app}">
{sprite()}
<a class="skip" href="#content">{t["skip"]}</a>
<header class="top" data-top>
  <div class="wrap top__in">
    <a class="mark" href="./" aria-label="Vitrine, {t["home"]}"><img src="{prefix}assets/icon-192.png" alt="" width="28" height="28"><span>Vitrine</span></a>
    <nav class="top__links" aria-label="{t["quicknav"]}">{nav}</nav>
    <div class="top__end">
      <nav class="langs" aria-label="{t["lang_nav"]}">
        {'<span aria-current="true">FR</span><a href="en/" data-lang="en" data-lang-key="vitrine-lang" hreflang="en" lang="en" aria-label="English version">EN</a>' if lang == "fr" else '<a href="../" data-lang="fr" data-lang-key="vitrine-lang" hreflang="fr" lang="fr" aria-label="Version française">FR</a><span aria-current="true">EN</span>'}
      </nav>
      <a class="btn btn--go btn--sm pill" href="{app}" data-app-link>{t["open_pill"]} {arrow}</a>
    </div>
  </div>
</header>
<main id="content">
<section class="hero" aria-labelledby="title">
  <div class="wrap hero__copy">
    <p class="badge"><span class="badge__dot" aria-hidden="true"></span>{t["badge"]}</p>
    <h1 class="display" id="title">{t["h1"]}</h1>
    <p class="lede">{t["lede"]}</p>
    <div class="cta"><a class="btn btn--go btn--lg" href="{app}" data-app-link>{t["open"]} {arrow}</a><a class="btn btn--ghost btn--lg" href="{REPO}" rel="noopener">{gh_icon}{t["github"]}</a></div>
    <p class="fine"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>{t["fine"]}</p>
  </div>
  <div class="wrap hero__stage">
    <div class="glow" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="studio" data-studio data-yours-label="{e(t["yours"])}" data-cycle="{e(json.dumps(cycle_data, ensure_ascii=False))}" {msgs}>
      <div class="studio__side studio__side--drop">
        <button type="button" class="drop" data-drop aria-label="{e(t["drop_label"])}" aria-describedby="drop-status">
          <span class="drop__ring" aria-hidden="true"><svg><rect x=".75" y=".75" rx="16" ry="16"/></svg></span>
          <span class="drop__ghost" aria-hidden="true" style="--ghost:url({first_img[len(prefix):] if prefix and first_img.startswith(prefix) else first_img})"><i></i></span>
          <span class="drop__icon" aria-hidden="true">{icon("upload", 26)}</span>
          <span class="drop__title" data-drop-title data-idle="{e(t["drop_title"])}" data-over="{e(t["drop_over"])}">{t["drop_title"]}</span>
          <span class="drop__sub drop__sub--mouse">{t["drop_sub_mouse"]}</span>
          <span class="drop__sub drop__sub--touch">{t["drop_sub_touch"]}</span>
        </button>
        <input type="file" accept="image/*" multiple hidden data-drop-input tabindex="-1" aria-hidden="true">
        <p class="drop__meta">{t["drop_meta"]}</p>
        <p class="drop__status" id="drop-status" role="status" aria-live="polite" data-drop-status></p>
      </div>
      <div class="studio__canvas">
        <div class="morph" data-morph role="img" aria-label="{e(t["demo_label"])}">
          <div class="morph__frame" data-frame>
            {"".join(layers)}
            <div class="morph__yours" data-yours aria-hidden="true"></div>
          </div>
        </div>
        <p class="morph__label" aria-hidden="true" data-morph-label>{logo(f0["net"], 13)}<span>{e(f0["label"])}</span><code>{e(f0["size"])}</code></p>
        <button type="button" class="playpause" data-morph-toggle hidden aria-pressed="false" aria-label="{e(t["pause"])}" data-label-pause="{e(t["pause"])}" data-label-play="{e(t["play"])}">{pp_icons}</button>
      </div>
      <div class="studio__side studio__side--rail">
        <p class="rail__title" id="rail-title">{t["demo_formats"]}</p>
        <ul class="rail" role="list" aria-labelledby="rail-title">{rail}</ul>
      </div>
    </div>
  </div>
</section>

<section class="wrap section" id="{sid}" aria-labelledby="steps-title">
  <div data-reveal>
    <p class="eyebrow">{t["st_eyebrow"]}</p>
    <h2 class="h2" id="steps-title">{t["st_title"]}</h2>
  </div>
  <ol class="steps" role="list" data-stagger data-steps>{steps}</ol>
</section>

<section class="wrap section" id="formats" aria-labelledby="formats-title">
  <div data-reveal>
    <p class="eyebrow">{t["f_eyebrow"]}</p>
    <h2 class="h2" id="formats-title">{t["f_title"]}</h2>
    <p class="section__lede">{t["f_lede"]}</p>
  </div>
  <ul class="nets" role="list" data-stagger>{formats}</ul>
  <p class="note">{t["f_note"]}</p>
</section>

<section class="wrap section" id="scenes" aria-labelledby="scenes-title">
  <div data-reveal>
    <p class="eyebrow">{t["s_eyebrow"]}</p>
    <h2 class="h2" id="scenes-title">{t["s_title"]}</h2>
    <p class="section__lede">{t["s_lede"]}</p>
  </div>
  <ul class="scenes" role="list" data-stagger>{scenes}</ul>
  <div class="bgs" data-reveal><p>{t["s_bg"]}</p><ul role="list">{bgs}</ul></div>
</section>

<section class="wrap section" id="carrousel" aria-labelledby="split-title">
  <div class="split">
    <div data-reveal>
      <p class="eyebrow">{t["c_eyebrow"]}</p>
      <h2 class="h2" id="split-title">{t["c_title"]}</h2>
      <ol class="split__points" role="list">{c_points}</ol>
    </div>
    <div class="seam" data-reveal data-seam>
      <div class="seam__strip" role="img" aria-label="{e(t["c_demo"])}" style="{split_style}" data-seam-strip>
        <span><b>1</b></span><span><b>2</b></span><span><b>3</b></span>
      </div>
    </div>
  </div>
  <div class="shots" data-stagger>{shots}</div>
</section>

<section class="wrap section" id="agent" aria-labelledby="agent-title">
  <div data-reveal>
    <p class="eyebrow">{t["a_eyebrow"]}</p>
    <h2 class="h2" id="agent-title">{t["a_title"]}</h2>
    <p class="section__lede">{t["a_lede"]}</p>
  </div>
  <div class="agent" data-reveal>
    <div>
      <ol class="agent__ways" role="list">{ways}</ol>
      <div class="agent__with"><span>{t["works_with"]}</span><ul class="provs" role="list">{provs}</ul><span>{t["any_agent"]}</span></div>
      <div class="agent__actions">
        <button type="button" class="btn btn--go copy-btn" data-copy="{e(PROMPT[lang])}" data-copied="{e(t["copied"])}" data-copy-failed="{e(t["copy_failed"])}"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5" y="5" width="8.5" height="8.5" rx="2"/><path d="M11 5V4a1.5 1.5 0 0 0-1.5-1.5h-5A1.5 1.5 0 0 0 3 4v5A1.5 1.5 0 0 0 4.5 10.5H5"/></svg><span data-copy-label>{t["copy"]}</span></button>
        <a class="link" href="{AGENTS_MD}">{t["guide"]}</a>
        <a class="link" href="{LLMS}">{t["llms"]}</a>
      </div>
    </div>
    <figure class="console" aria-label="{e(t["console"])}">
      <div class="console__bar" aria-hidden="true"><i></i><i></i><i></i><span>window.vitrine</span></div>
      <pre><code>{code}</code></pre>
      <ul class="tools" role="list" aria-label="{"Outils" if lang == "fr" else "Tools"}">{tools}</ul>
    </figure>
  </div>
</section>

{video_block(lang, t, prefix)}

<section class="wrap section" aria-label="{t["os_title"]} · {t["cf_title"]}">
  <div class="duo" data-stagger>
    <div class="card" id="source">
      <span class="card__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/></svg></span>
      <h2 class="h2">{t["os_title"]}</h2>
      <p>{t["os_text"]}</p>
      <a class="btn btn--ghost" href="{REPO}" rel="noopener">{t["os_btn"]} {arrow}</a>
    </div>
    <div class="card card--coffee" id="coffee">
      <span class="card__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h12v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-4Z"/><path d="M16 11.5h1.5a2.5 2.5 0 0 1 0 5H16"/><g class="steam"><path d="M8.5 3.5c0 1.5 1 1.5 1 3"/><path d="M12 3.5c0 1.5 1 1.5 1 3"/></g></svg></span>
      <h2 class="h2">{t["cf_title"]}</h2>
      <p>{t["cf_text"]}</p>
      <a class="btn btn--go" href="{COFFEE}" rel="noopener" data-coffee>{t["cf_btn"]} {arrow}</a>
    </div>
  </div>
</section>

<section class="wrap section" id="faq" aria-labelledby="faq-title">
  <h2 class="h2" id="faq-title" data-reveal>{t["faq_title"]}</h2>
  <div class="faq" data-reveal>{faq}</div>
</section>
</main>
<footer class="wrap foot">
  <a class="mark" href="./"><img src="{prefix}assets/icon-192.png" alt="" width="28" height="28" loading="lazy"><span>Vitrine</span></a>
  <nav aria-label="{t["links"]}"><a href="{app}" data-app-link>{t["open"]}</a><a href="{REPO}/issues">{t["issues"]}</a><a href="{REPO}" rel="noopener">{t["source"]}</a><a href="{AGENTS_MD}">agents.md</a><a href="{COFFEE}" rel="noopener">{t["cf_btn"]}</a><a href="https://x.com/AlexCormeraie" rel="noopener">{t["x"]}</a><a href="{t["legal_url"]}">{t["legal"]}</a><a href="{other_href}" data-lang="{other}" data-lang-key="vitrine-lang" hreflang="{other}" lang="{other}">{t["other"]}</a></nav>
  <p>{t["foot_note"]}</p>
</footer>
<div class="dropveil" aria-hidden="true"><div class="dropveil__box"><span>{t["drop_over"]}</span></div></div>
<script src="{prefix}site.js" defer></script>
</body>
</html>
'''


def fr_typo(doc):
    """French spacing: a no-break space before : ; ? ! » and after «, in text only (not inside tags)."""
    def fix(m):
        t = m.group(0)
        t = re.sub(r" ([:;?!»])", "\u00a0\\1", t)
        return t.replace("« ", "«\u00a0")
    body_start = doc.index("<body")
    return doc[:body_start] + re.sub(r">[^<]+<", fix, doc[body_start:])


(DOCS / "index.html").write_text(fr_typo(page("fr")), encoding="utf-8")
(DOCS / "en").mkdir(exist_ok=True)
(DOCS / "en" / "index.html").write_text(page("en"), encoding="utf-8")
print(f"ok: {len(FORMATS)} formats, {len(LOGOS)} logos, {len(SCENES)} scenes, {len(PROVIDERS)} providers")
