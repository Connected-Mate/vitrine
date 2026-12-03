#!/usr/bin/env python3
"""Writes site/docs/index.html (FR) and site/docs/en/index.html (EN) for Vitrine.

RETIRED (2026-12-03): the presentation now lives on cormeraie.fr
(https://cormeraie.fr/fr/x/vitrine/ and /en/x/vitrine/), and site/docs/index.html
and site/docs/en/index.html are hand-written redirects to it. Running this
script would overwrite them, so it stops unless called with --force.

Re-run once site/video/transcript.json exists, to fill the video transcript:
    python3 site/tools/build-pages.py
style.css and site.js in site/docs are hand-edited, not generated.
"""
import html, json
from pathlib import Path
import sys

if "--force" not in sys.argv:
    sys.exit("build-pages.py is retired: the presentation lives on cormeraie.fr (see the docstring). Use --force to regenerate anyway.")

ROOT = Path(__file__).resolve().parent.parent  # site/
DOCS = ROOT / "docs"
BASE = "https://connected-mate.github.io/vitrine/decouvrir/"
APP_ABS = "https://connected-mate.github.io/vitrine/"
AGENTS_MD = APP_ABS + "agents.md"
LLMS = APP_ABS + "llms.txt"
REPO = "https://github.com/Connected-Mate/vitrine"
COFFEE = "https://revolut.me/alexcormeraie"
e = lambda s: html.escape(s, quote=True)

FORMATS = [  # real sizes, from src/core/formats.ts
    ("X", "16:9", 1600, 900), ("Instagram", "Story", 1080, 1920), ("LinkedIn", {"fr": "Lien", "en": "Link"}, 1200, 627),
    ("X", {"fr": "Carrousel ×3", "en": "Carousel ×3"}, 1080, 1440), ("Instagram", {"fr": "Carré", "en": "Square"}, 1080, 1080),
    ("Threads", "4:5", 1080, 1350), ("Bluesky", "16:9", 1200, 675), ("Product Hunt", {"fr": "Galerie", "en": "Gallery"}, 1270, 760),
    ("YouTube", {"fr": "Miniature", "en": "Thumbnail"}, 1280, 720), ("Open Graph", "", 1200, 630),
    ("LinkedIn", {"fr": "Carré", "en": "Square"}, 1200, 1200),
    ("Dribbble", "4:3", 1600, 1200), ("GitHub", {"fr": "Aperçu social", "en": "Social preview"}, 1280, 640),
    ("App Store", "iPhone 6,9″", 1320, 2868), ("Google Play", {"fr": "Bannière", "en": "Feature graphic"}, 1024, 500),
]
SCENES = [  # real renders exported from the app's stage canvas (labels as in the app)
    ("inclinee", {"fr": "Inclinée", "en": "Tilted"}, {"fr": "grille de points", "en": "dot grid"}),
    ("flottante", {"fr": "Flottante", "en": "Floating"}, {"fr": "dégradé vivant", "en": "living gradient"}),
    ("banniere", {"fr": "Bannière", "en": "Banner"}, {"fr": "titre + ASCII", "en": "title + ASCII"}),
    ("arc", {"fr": "Arc", "en": "Arc"}, {"fr": "arc de lumière", "en": "light arc"}),
    ("couches", {"fr": "Couches", "en": "Layers"}, {"fr": "dégradé en colonnes", "en": "column gradient"}),
    ("pixels", {"fr": "Pixels", "en": "Pixels"}, {"fr": "trame", "en": "dither"}),
    ("gros-plan", {"fr": "Loupe", "en": "Magnifier"}, {"fr": "gros plan", "en": "close-up"}),
    ("avant-apres", {"fr": "Duo", "en": "Duo"}, {"fr": "avant / après", "en": "before / after"}),
    ("pile", {"fr": "Pile", "en": "Stack"}, {"fr": "trois cartes", "en": "three cards"}),
    ("bento", {"fr": "Bento", "en": "Bento"}, {"fr": "détails en cases", "en": "detail tiles"}),
    ("curseur", {"fr": "Curseur", "en": "Cursor"}, {"fr": "pointeur", "en": "pointer"}),
    ("rognage", {"fr": "Rognage", "en": "Crop"}, {"fr": "rognage incliné", "en": "tilted crop"}),
]
TOOLS = ["list_formats", "list_scenes", "load_image", "set_format", "set_scene", "set_style", "set_text", "get_state", "render", "export_all", "suggest_caption_limits"]

ICONS = {
    "drop": '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/>',
    "formats": '<rect x="3" y="5" width="11" height="8" rx="1.5"/><rect x="16" y="5" width="5" height="14" rx="1.5"/><rect x="3" y="15" width="11" height="4" rx="1.5"/>',
    "scenes": '<path d="M3 17c3-6 6-9 9-9s6 3 9 9"/><circle cx="12" cy="8" r="2.5"/><path d="M3 20h18"/>',
    "split": '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M9 6v12M15 6v12" stroke-dasharray="2 2"/>',
    "feed": '<circle cx="6" cy="6" r="2.5"/><path d="M11 5h9M11 8h6"/><rect x="4" y="12" width="16" height="8" rx="2"/>',
    "agent": '<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4"/><circle cx="9" cy="13" r="1" fill="currentColor"/><circle cx="15" cy="13" r="1" fill="currentColor"/><path d="M2 12v3M22 12v3"/>',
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
  "title": "Vitrine — mets ta capture d'écran en scène",
  "desc": "Vitrine met ta capture d'écran en scène pour X, LinkedIn, Instagram et Product Hunt. Gratuit, open source, sans compte : rien ne quitte ton navigateur.",
  "og_alt": "Vitrine : ta capture d'écran, prête pour chaque réseau. Deux visuels réalisés avec l'app.",
  "skip": "Aller au contenu", "home": "accueil", "lang_nav": "Langue",
  "nav": [("#fonctions", "Fonctions"), ("#scenes", "Scènes"), ("#agent", "Agents"), ("#faq", "Questions")],
  "open": "Ouvrir Vitrine", "open_short": "Ouvrir",
  "badge": "Gratuit · open source · sans compte",
  "h1": 'Ta capture d’écran, prête pour <span class="shine">chaque réseau</span>.',
  "lede": "Dépose une capture : Vitrine la met en scène aux bons formats pour X, LinkedIn, Instagram, Product Hunt ou l’Open Graph, te montre le post dans le fil, puis exporte. Tout reste dans ton navigateur.",
  "how": "Voir ce qu’elle fait",
  "fine": "Dans ton navigateur, rien à installer. Pensée pour l’ordinateur.",
  "hero_label": "Enregistrement réel de Vitrine : on choisit les scènes Flottante, Arc lumineux et Bannière, on passe au format 4:5, puis on regarde le post dans le fil X avant de revenir au départ.",
  "pause": "Mettre l’animation en pause", "play": "Lancer l’animation",
  "stage_note": "Enregistrement réel de l’app, sans montage.",
  "ticker": "Quelques formats et leur taille exacte en pixels",
  "f_eyebrow": "Ce qu’elle fait", "f_title": "Du simple PNG au post prêt à partir.",
  "f_lede": "Six choses qui t’évitent d’ouvrir un logiciel de design pour une capture.",
  "features": [
   ("drop", "Glisse, colle, c’est prêt", "Dépose ta capture ou colle-la avec <kbd>⌘V</kbd>. Un exemple est déjà en place à l’ouverture : tu vois tout de suite le résultat."),
   ("formats", "Chaque format, au pixel près", "29 formats : X, Instagram, LinkedIn, Threads, Facebook, Bluesky, Mast&shy;odon, miniature YouTube, Product Hunt, Dribbble, aperçu GitHub, App Store, Google Play, Open Graph. Chaque image sort à la taille attendue."),
   ("scenes", "Des scènes qui bougent", "Inclinée, flottante, bannière, arc de lumière, loupe, duo avant/après, pile, bento, curseur… Choisis un décor, glisse plusieurs captures dedans, puis règle-le ligne par ligne."),
   ("split", "Un post découpé, d’un seul tenant", "Coupe ton visuel en 2, 3 ou 4 images pour un carrousel X, un panorama Instagram ou un document LinkedIn. Un réglage compense même l’écart du fil X."),
   ("feed", "Le rendu dans le fil, avant de publier", "Écris ta légende : Vitrine compte les caractères pour X et LinkedIn et te montre le post tel qu’il apparaîtra, en clair ou en sombre."),
   ("agent", "Utilisable par ton agent", 'Ton assistant IA peut piloter Vitrine de bout en bout. <a href="#agent">Voir comment</a>.'),
  ],
  "s_eyebrow": "Scènes", "s_title": "Un décor pour chaque annonce.",
  "s_lede": "Chaque vignette est sortie telle quelle de Vitrine, avec l’exemple fourni. Les fonds bougent en boucle dans l’aperçu ; l’export donne une image fixe nette.",
  "scene_alt": "Rendu de la scène {name} dans Vitrine : {detail}.",
  "i_eyebrow": "En images", "i_title": "Coupé au bon endroit, vu dans le fil.",
  "a_eyebrow": "Pour les agents", "a_title": "Utilisable par ton agent.",
  "a_lede": "Vitrine se laisse piloter par un assistant IA : il charge ta capture, essaie plusieurs scènes, regarde le rendu et te propose des versions. Tout se passe dans le navigateur, rien n’est envoyé ailleurs.",
  "ways": [
   ("WebMCP", "Si le navigateur de ton agent gère WebMCP, Vitrine lui présente ses outils toute seule, avec leurs paramètres."),
   ("window.vitrine", "Sinon, les mêmes outils existent en fonctions JavaScript : <code>window.vitrine.help()</code> les liste."),
   ("Prompt", "Dans l’app, le bouton « Pour les agents » de la barre d’outils copie un prompt prêt à coller dans ton assistant. Tu peux aussi le copier ici."),
  ],
  "console": "Console du navigateur, sur la page de Vitrine",
  "c_comment": "// les mêmes outils qu’en WebMCP",
  "copy": "Copier le prompt pour ton agent", "copied": "Prompt copié", "copy_failed": "Copie impossible : ouvre Vitrine et utilise le bouton « Pour les agents »",
  "guide": "Guide pour les agents (agents.md)", "llms": "llms.txt",
  "v_eyebrow": "En vidéo", "v_title": "Vitrine en une minute.",
  "v_text": "Lire ce que montre la vidéo", "v_label": "Vidéo de présentation de Vitrine, sans son, sous-titrée",
  "st_eyebrow": "Comment ça marche", "st_title": "Trois gestes, et c’est publié.",
  "steps": ["Ouvre Vitrine dans ton navigateur.", "Dépose ta capture, ou colle-la avec <kbd>⌘V</kbd>.", "Choisis formats et scène, puis exporte en PNG, JPG ou ZIP."],
  "os_title": "Open source", "os_text": "Le code de Vitrine est public, sous licence MIT. Lis-le, réutilise-le, propose des améliorations.",
  "os_btn": "Voir le code sur GitHub",
  "cf_title": "Offre-moi un café", "cf_text": "Vitrine est gratuite et le restera : pas d’abonnement, pas de version « pro ». Si elle te rend service, un café me fait plaisir et m’aide à continuer.",
  "cf_btn": "Offrir un café",
  "faq_title": "Questions fréquentes",
  "faq": [
   ("C’est vraiment gratuit ?", "Oui. Pas de compte, pas d’abonnement, pas de version payante. Le code est open source, sous licence MIT."),
   ("Mes captures sont-elles envoyées quelque part ?", "Non. Tout se calcule dans ton navigateur : ta capture ne quitte jamais ton ordinateur. Pas de cookie, pas de traceur."),
   ("Faut-il installer quelque chose ?", "Non, Vitrine s’ouvre dans le navigateur. Elle est pensée pour un ordinateur et s’ouvre aussi sur téléphone."),
   ("Quels fichiers j’obtiens ?", "Des PNG ou des JPG à la taille exacte de chaque format, en 1× ou en 2× pour les écrans Retina. Un post découpé, ou plusieurs formats d’un coup, partent dans un ZIP."),
   ("Mon assistant IA peut-il s’en servir ?", f'Oui. Vitrine expose ses outils aux agents (WebMCP et fonctions JavaScript) et décrit tout dans un guide dédié, <a href="{AGENTS_MD}">agents.md</a>.'),
   ("L’interface est en anglais ?", "Non, l’app est en français pour l’instant. Les noms des outils pour les agents sont en anglais."),
  ],
  "issues": "Signaler un souci", "source": "Code source", "x": "@AlexCormeraie sur X", "legal": "Mentions légales",
  "legal_url": "https://connectedmate.com/fr/mentions-legales/",
  "other": "English version", "other_short": "EN", "foot_note": "© 2026 Connected Mate. Fait à Paris.",
  "quicknav": "Navigation rapide", "links": "Liens utiles",
  "platform": "Navigateur web",
 },
 "en": {
  "title": "Vitrine — stage your screenshot for every feed",
  "desc": "Vitrine stages your screenshot for X, LinkedIn, Instagram and Product Hunt. Free, open source, no account: nothing leaves your browser.",
  "og_alt": "Vitrine: your screenshot, ready for every feed. Two visuals made with the app.",
  "skip": "Skip to content", "home": "home", "lang_nav": "Language",
  "nav": [("#features", "Features"), ("#scenes", "Scenes"), ("#agent", "Agents"), ("#faq", "FAQ")],
  "open": "Open Vitrine", "open_short": "Open",
  "badge": "Free · open source · no account",
  "h1": 'Your screenshot, ready for <span class="shine">every feed</span>.',
  "lede": "Drop a screenshot: Vitrine stages it at the right size for X, LinkedIn, Instagram, Product Hunt or Open Graph, shows you the post in the feed, then exports. It all stays in your browser.",
  "how": "See what it does",
  "fine": "Runs in your browser, nothing to install. Built for a computer.",
  "hero_label": "Real recording of Vitrine: picking the Floating, Light arc and Banner scenes, switching to the 4:5 format, then checking the post in the X feed before going back to the start.",
  "pause": "Pause the animation", "play": "Play the animation",
  "stage_note": "A real recording of the app, no editing. The interface is in French.",
  "ticker": "A few formats and their exact size in pixels",
  "f_eyebrow": "What it does", "f_title": "From a plain PNG to a post that's ready to go.",
  "f_lede": "Six things that spare you opening a design tool for a screenshot.",
  "features": [
   ("drop", "Drop, paste, done", "Drop your screenshot or paste it with <kbd>⌘V</kbd>. An example is already loaded when you open it, so you see the result right away."),
   ("formats", "Every format, pixel-exact", "29 formats: X, Instagram, LinkedIn, Threads, Facebook, Bluesky, Mast&shy;odon, YouTube thumbnail, Product Hunt, Dribbble, GitHub social preview, App Store, Google Play, Open Graph. Each image comes out at the expected size."),
   ("scenes", "Scenes that move", "Tilted, floating, banner, light arc, magnifier, before/after duo, stack, bento, cursor… Pick a backdrop, drop several screenshots into it, then tune it row by row."),
   ("split", "Split posts that read as one", "Cut your visual into 2, 3 or 4 images for an X carousel, an Instagram panorama or a LinkedIn document. One switch even makes up for the gap in the X feed."),
   ("feed", "See it in the feed before you post", "Write your caption: Vitrine counts characters for X and LinkedIn and shows the post as it will appear, in light or dark."),
   ("agent", "Usable by your agent", 'Your AI assistant can drive Vitrine end to end. <a href="#agent">See how</a>.'),
  ],
  "s_eyebrow": "Scenes", "s_title": "A backdrop for every launch.",
  "s_lede": "Each thumbnail came straight out of Vitrine, using the built-in example. Backdrops loop in the preview; the export is a sharp still image.",
  "scene_alt": "The {name} scene rendered in Vitrine: {detail}.",
  "i_eyebrow": "Screenshots", "i_title": "Cut in the right places, checked in the feed.",
  "a_eyebrow": "For agents", "a_title": "Usable by your agent.",
  "a_lede": "Vitrine can be driven by an AI assistant: it loads your screenshot, tries several scenes, looks at the result and offers you versions. Everything happens in the browser; nothing is sent anywhere.",
  "ways": [
   ("WebMCP", "If your agent's browser supports WebMCP, Vitrine hands it its tools and their parameters on its own."),
   ("window.vitrine", "Otherwise the same tools exist as JavaScript functions: <code>window.vitrine.help()</code> lists them."),
   ("Prompt", "In the app, the “Pour les agents” button in the toolbar copies a prompt ready to paste into your assistant. You can also copy it here."),
  ],
  "console": "Browser console, on the Vitrine page",
  "c_comment": "// the same tools as WebMCP",
  "copy": "Copy the prompt for your agent", "copied": "Prompt copied", "copy_failed": "Couldn't copy: open Vitrine and use the “Pour les agents” button",
  "guide": "Agent guide (agents.md)", "llms": "llms.txt",
  "v_eyebrow": "Video", "v_title": "Vitrine in a minute.",
  "v_text": "Read what the video shows", "v_label": "Vitrine presentation video, silent, with captions",
  "st_eyebrow": "How it works", "st_title": "Three moves, and it's posted.",
  "steps": ["Open Vitrine in your browser.", "Drop your screenshot, or paste it with <kbd>⌘V</kbd>.", "Pick formats and a scene, then export as PNG, JPG or ZIP."],
  "os_title": "Open source", "os_text": "Vitrine's code is public under the MIT licence. Read it, reuse it, suggest improvements.",
  "os_btn": "View the code on GitHub",
  "cf_title": "Buy me a coffee", "cf_text": "Vitrine is free and will stay free: no subscription, no “pro” tier. If it helps you, a coffee makes my day and keeps me going.",
  "cf_btn": "Buy a coffee",
  "faq_title": "Frequently asked questions",
  "faq": [
   ("Is it really free?", "Yes. No account, no subscription, no paid tier. The code is open source under the MIT licence."),
   ("Are my screenshots sent anywhere?", "No. Everything is computed in your browser: your screenshot never leaves your computer. No cookie, no tracker."),
   ("Do I need to install anything?", "No, Vitrine opens in your browser. It's designed for a computer and also opens on a phone."),
   ("What files do I get?", "PNG or JPG files at the exact size of each format, at 1× or 2× for Retina screens. A split post, or several formats at once, come as a ZIP."),
   ("Can my AI assistant use it?", f'Yes. Vitrine exposes its tools to agents (WebMCP and JavaScript functions) and documents everything in a dedicated guide, <a href="{AGENTS_MD}">agents.md</a>.'),
   ("Is the interface in English?", "Not yet: the app is in French for now. Tool names for agents are in English, and the agent guide is in both languages."),
  ],
  "issues": "Report a problem", "source": "Source code", "x": "@AlexCormeraie on X", "legal": "Legal notice",
  "legal_url": "https://connectedmate.com/en/legal/",
  "other": "Version française", "other_short": "FR", "foot_note": "© 2026 Connected Mate. Made in Paris.",
  "quicknav": "Quick navigation", "links": "Useful links",
  "platform": "Web browser",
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
    other = "en" if lang == "fr" else "fr"
    return f'''<section class="wrap section" id="video" data-reveal aria-labelledby="video-title">
  <p class="eyebrow">{t["v_eyebrow"]}</p>
  <h2 class="h2" id="video-title">{t["v_title"]}</h2>
  <div class="video__frame"><video muted loop playsinline controls preload="none" width="1920" height="1080" poster="{prefix}assets/poster-{lang}.jpg" aria-label="{e(t["v_label"])}"{' aria-describedby="video-text"' if tr else ''}><source src="{prefix}assets/promo-{lang}.webm" type="video/webm"><source src="{prefix}assets/promo-{lang}.mp4" type="video/mp4"><track kind="captions" src="{prefix}assets/promo-{lang}.vtt" srclang="{lang}" label="{'Français' if lang == 'fr' else 'English'}" default></video></div>
  {tr}
</section>'''

def ratio(w, h):
    s = 20 / max(w, h)
    return f'<span class="fmt__ratio" aria-hidden="true"><span style="width:{max(4, round(w * s))}px;height:{max(4, round(h * s))}px"></span></span>'

def page(lang):
    t = T[lang]
    other = "en" if lang == "fr" else "fr"
    prefix = "" if lang == "fr" else "../"
    app = APP_ABS
    url = BASE if lang == "fr" else BASE + "en/"
    og = BASE + ("assets/og.jpg" if lang == "fr" else "assets/og-en.jpg")
    other_href = "en/" if lang == "fr" else "../"
    fid = "fonctions" if lang == "fr" else "features"
    pick = lambda v: v[lang] if isinstance(v, dict) else v

    redirect = ("""<script>
document.documentElement.classList.replace('no-js', 'js');
try {
  var pick = localStorage.getItem('vitrine-lang');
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
    ldsrc = {"@context": "https://schema.org", "@type": "SoftwareSourceCode", "name": "Vitrine", "codeRepository": REPO,
             "license": "https://spdx.org/licenses/MIT.html", "programmingLanguage": ["TypeScript", "React"],
             "author": {"@type": "Person", "name": "Alexandre Cormeraie", "url": "https://cormeraie.fr"}}
    faq_ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": html.unescape(__import__("re").sub("<[^>]+>", "", a))}} for q, a in t["faq"]]}

    nav = "".join(f'<a href="{h}">{e(l)}</a>' for h, l in t["nav"])
    nav = nav.replace('href="#fonctions"', f'href="#{fid}"').replace('href="#features"', f'href="#{fid}"')
    fmt_items = "".join(
        f'<li class="fmt">{ratio(w, h)}<b>{e(net)}</b>{(" " + e(pick(name))) if pick(name) else ""}<code>{w}×{h}</code></li>'
        for net, name, w, h in FORMATS)
    fmt_dupe = fmt_items.replace('<li class="fmt">', '<li class="fmt" aria-hidden="true">')
    features = "".join(
        f'<li class="feature{" feature--agent" if ic == "agent" else ""}"><span class="feature__icon">{icon(ic)}</span><h3>{h}</h3><p>{p}</p></li>'
        for ic, h, p in t["features"])
    scenes = "".join(
        f'<li><figure class="scene"><picture><source srcset="{prefix}assets/scene-{sid}.webp" type="image/webp">'
        f'<img src="{prefix}assets/scene-{sid}.jpg" width="800" height="450" alt="{e(t["scene_alt"].format(name=n[lang], detail=d[lang]))}" loading="lazy" decoding="async"></picture>'
        f'<figcaption>{e(n[lang])}<span>{e(d[lang])}</span></figcaption></figure></li>'
        for sid, n, d in SCENES)
    sheet = json.loads((ROOT / "project.json").read_text(encoding="utf-8"))
    shots = ""
    for s in sheet["screenshots"]:
        src = s["src_en"] if lang == "en" else s["src"]
        webp = src.rsplit(".", 1)[0] + ".webp"
        shots += (f'<figure class="shot"><div class="shot__frame"><picture><source srcset="{prefix}{webp}" type="image/webp">'
                  f'<img src="{prefix}{src}" width="{s["width"]}" height="{s["height"]}" alt="{e(s["alt"][lang])}" loading="lazy" decoding="async"></picture></div>'
                  f'<figcaption>{e(s["caption"][lang])}</figcaption></figure>')
    ways = "".join(f'<li class="way"><span class="way__n">0{i+1}</span><div><h3>{e(h)}</h3><p>{p}</p></div></li>' for i, (h, p) in enumerate(t["ways"]))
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
    steps = "".join(f"<li>{s}</li>" for s in t["steps"])
    faq = "".join(f'<details class="qa"><summary>{e(q)}</summary><p>{a}</p></details>' for q, a in t["faq"])
    arrow = '<span class="btn__arrow" aria-hidden="true">→</span>'
    pp_icons = ('<svg class="i-pause" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/><rect x="9.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/></svg>'
                '<svg class="i-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.8v10.4a.6.6 0 0 0 .9.5l8.2-5.2a.6.6 0 0 0 0-1L5.4 2.3a.6.6 0 0 0-.9.5Z" fill="currentColor"/></svg>')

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
{redirect}
<script type="application/ld+json">
{json.dumps(ld, ensure_ascii=False, indent=2)}
</script>
<script type="application/ld+json">
{json.dumps(ldsrc, ensure_ascii=False)}
</script>
<script type="application/ld+json">
{json.dumps(faq_ld, ensure_ascii=False)}
</script>
</head>
<body>
<a class="skip" href="#content">{t["skip"]}</a>
<header class="wrap top">
  <a class="mark" href="./" aria-label="Vitrine, {t["home"]}"><img src="{prefix}assets/icon-192.png" alt="" width="28" height="28"><span>Vitrine</span></a>
  <div class="top__end">
    <nav class="top__links" aria-label="{t["quicknav"]}">{nav}</nav>
    <nav class="langs" aria-label="{t["lang_nav"]}">
      {'<span aria-current="true">FR</span><a href="en/" data-lang="en" data-lang-key="vitrine-lang" hreflang="en" lang="en" aria-label="English version">EN</a>' if lang == "fr" else '<a href="../" data-lang="fr" data-lang-key="vitrine-lang" hreflang="fr" lang="fr" aria-label="Version française">FR</a><span aria-current="true">EN</span>'}
    </nav>
    <a class="btn btn--go btn--sm" href="{app}">{t["open_short"]} {arrow}</a>
  </div>
</header>
<main id="content">
<section class="wrap hero" aria-labelledby="title">
  <p class="badge"><span class="badge__dot" aria-hidden="true"></span>{t["badge"]}</p>
  <h1 class="display" id="title">{t["h1"]}</h1>
  <p class="lede">{t["lede"]}</p>
  <div class="cta"><a class="btn btn--go btn--lg" href="{app}">{t["open"]} {arrow}</a><a class="btn btn--ghost btn--lg" href="#{fid}">{t["how"]}</a></div>
  <p class="fine"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>{t["fine"]}</p>
  <div class="stage">
    <div class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="window">
      <video data-hero-video autoplay muted loop playsinline preload="auto" width="1920" height="1200" poster="{prefix}assets/hero-{lang}.jpg" data-poster-small="{prefix}assets/hero-{lang}-m.jpg" aria-label="{e(t["hero_label"])}">
        <source src="{prefix}assets/hero-{lang}-m.mp4" type="video/mp4" media="(max-width: 640px)">
        <source src="{prefix}assets/hero-{lang}.mp4" type="video/mp4">
      </video>
      <button type="button" class="playpause" data-hero-toggle hidden aria-pressed="false" aria-label="{e(t["pause"])}" data-label-pause="{e(t["pause"])}" data-label-play="{e(t["play"])}">{pp_icons}</button>
    </div>
    <p class="stage__note">{t["stage_note"]}</p>
  </div>
  <div class="ticker" role="region" aria-label="{e(t["ticker"])}">
    <ul class="ticker__track" role="list">{fmt_items}{fmt_dupe}</ul>
  </div>
</section>

<section class="wrap section" id="{fid}" aria-labelledby="features-title">
  <div data-reveal>
    <p class="eyebrow">{t["f_eyebrow"]}</p>
    <h2 class="h2" id="features-title">{t["f_title"]}</h2>
    <p class="section__lede">{t["f_lede"]}</p>
  </div>
  <ul class="features" role="list" data-stagger>{features}</ul>
</section>

<section class="wrap section" id="scenes" aria-labelledby="scenes-title">
  <div data-reveal>
    <p class="eyebrow">{t["s_eyebrow"]}</p>
    <h2 class="h2" id="scenes-title">{t["s_title"]}</h2>
    <p class="section__lede">{t["s_lede"]}</p>
  </div>
  <ul class="scenes" role="list" data-stagger>{scenes}</ul>
</section>

<section class="wrap section" id="shots" data-reveal aria-labelledby="shots-title">
  <p class="eyebrow">{t["i_eyebrow"]}</p>
  <h2 class="h2" id="shots-title">{t["i_title"]}</h2>
  <div class="shots">{shots}</div>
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
      <div class="agent__actions">
        <button type="button" class="btn btn--go copy-btn" data-copy="{e(PROMPT[lang])}" data-copied="{e(t["copied"])}" data-copy-failed="{e(t["copy_failed"])}"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5" y="5" width="8.5" height="8.5" rx="2"/><path d="M11 5V4a1.5 1.5 0 0 0-1.5-1.5h-5A1.5 1.5 0 0 0 3 4v5A1.5 1.5 0 0 0 4.5 10.5H5"/></svg><span data-copy-label>{t["copy"]}</span></button>
        <a class="link" href="{AGENTS_MD}">{t["guide"]}</a>
        <a class="link" href="{LLMS}">{t["llms"]}</a>
      </div>
    </div>
    <figure class="console" aria-label="{e(t["console"])}" style="margin:0">
      <div class="console__bar" aria-hidden="true"><i></i><i></i><i></i><span>window.vitrine</span></div>
      <pre><code>{code}</code></pre>
      <ul class="tools" role="list" aria-label="{"Outils" if lang == "fr" else "Tools"}">{tools}</ul>
    </figure>
  </div>
</section>

{video_block(lang, t, prefix)}

<section class="wrap section" id="steps" aria-labelledby="steps-title">
  <div data-reveal>
    <p class="eyebrow">{t["st_eyebrow"]}</p>
    <h2 class="h2" id="steps-title">{t["st_title"]}</h2>
  </div>
  <ol class="steps" data-stagger>{steps}</ol>
</section>

<section class="wrap section" aria-label="{t["os_title"]} · {t["cf_title"]}">
  <div class="duo" data-stagger>
    <div class="card" id="source">
      <span class="card__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/></svg></span>
      <h2 class="h2">{t["os_title"]}</h2>
      <p>{t["os_text"]}</p>
      <a class="btn btn--ghost" href="{REPO}" rel="noopener">{t["os_btn"]} {arrow}</a>
    </div>
    <div class="card" id="coffee">
      <span class="card__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h12v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-4Z"/><path d="M16 11.5h1.5a2.5 2.5 0 0 1 0 5H16"/><g class="steam"><path d="M8.5 3.5c0 1.5 1 1.5 1 3"/><path d="M12 3.5c0 1.5 1 1.5 1 3"/></g></svg></span>
      <h2 class="h2">{t["cf_title"]}</h2>
      <p>{t["cf_text"]}</p>
      <a class="btn btn--go" href="{COFFEE}" rel="noopener" data-coffee>{t["cf_btn"]} {arrow}</a>
    </div>
  </div>
</section>

<section class="wrap section" id="faq" data-reveal aria-labelledby="faq-title">
  <h2 class="h2" id="faq-title">{t["faq_title"]}</h2>
  <div class="faq">{faq}</div>
</section>
</main>
<footer class="wrap foot">
  <a class="mark" href="./"><img src="{prefix}assets/icon-192.png" alt="" width="28" height="28" loading="lazy"><span>Vitrine</span></a>
  <nav aria-label="{t["links"]}"><a href="{app}">{t["open"]}</a><a href="{REPO}/issues">{t["issues"]}</a><a href="{REPO}" rel="noopener">{t["source"]}</a><a href="{AGENTS_MD}">agents.md</a><a href="{COFFEE}" rel="noopener">{t["cf_btn"]}</a><a href="https://x.com/AlexCormeraie" rel="noopener">{t["x"]}</a><a href="{t["legal_url"]}">{t["legal"]}</a><a href="{other_href}" data-lang="{other}" data-lang-key="vitrine-lang" hreflang="{other}" lang="{other}">{t["other"]}</a></nav>
  <p>{t["foot_note"]}</p>
</footer>
<nav class="capsule" aria-label="{t["quicknav"]}">
  <a href="#{fid}">{t["nav"][0][1]}</a>
  <a href="#agent">{t["nav"][2][1]}</a>
  <a href="#faq">{t["nav"][3][1]}</a>
  <a class="btn btn--go btn--sm" href="{app}">{t["open_short"]} {arrow}</a>
</nav>
<script src="{prefix}site.js" defer></script>
</body>
</html>
'''

(DOCS / "index.html").write_text(page("fr"), encoding="utf-8")
(DOCS / "en" / "index.html").write_text(page("en"), encoding="utf-8")
print("ok")
