# Vitrine — mets ta capture en scène

**[Ouvrir Vitrine](https://connected-mate.github.io/vitrine/app/)** · dans le navigateur, rien à installer · sans compte, sans envoi, sans traceur

Dépose (ou colle) une capture d'écran : Vitrine la met en scène aux bons formats pour X, LinkedIn, Instagram, Product Hunt ou l'Open Graph, te montre le rendu dans le fil, puis exporte en PNG, JPG ou ZIP. Tout se passe dans ton navigateur : ta capture ne quitte jamais ton ordinateur.

Site : https://connected-mate.github.io/vitrine/ · English: https://connected-mate.github.io/vitrine/en/

Un souci ? [Ouvre une issue](https://github.com/Connected-Mate/vitrine/issues).

Open source, licence MIT.

## Développer

```sh
npm ci
npm run dev     # http://127.0.0.1:4871
npm test        # tests unitaires
npm run build   # dist/ (VITRINE_BASE=/vitrine/app/ pour GitHub Pages)
sh site/tools/assemble.sh  # pages/ : le site + l'app sous app/, comme en ligne
```

Tout est publié par `.github/workflows/pages.yml` (qui lance `site/tools/assemble.sh`) : le site vitrine (`site/docs/`) à la racine de `/vitrine/` (FR) et `/vitrine/en/` (EN), l'app sous `/vitrine/app/`. Les anciennes adresses `/vitrine/decouvrir/` renvoient vers le site. Une capture déposée sur le site est transmise à l'app par IndexedDB (même origine, rien n'est envoyé) : voir `src/core/handoff.ts`.

## Crédits

- Police [Geist](https://github.com/vercel/geist-font) (SIL Open Font License 1.1), auto-hébergée.
- [fflate](https://github.com/101arrowz/fflate) (MIT) pour les ZIP.
- React (MIT), Vite (MIT).

© 2026 Connected Mate. Fait à Paris.

## Marques

Les noms et logos des réseaux (X, Instagram, LinkedIn, Threads, Facebook, Bluesky, Mastodon, YouTube, Product Hunt, Dribbble, GitHub, App Store, Google Play) sont des marques de leurs propriétaires. Vitrine les affiche seulement pour nommer les formats dans son interface, sans modification, en une couleur, et jamais sur les visuels exportés. Aucun lien ni partenariat avec ces marques.

Logos : [Simple Icons](https://simpleicons.org) v16.39.0 (CC0 1.0), copiés dans `src/ui/logos/paths.ts`. LinkedIn, absent de Simple Icons : son « in » d'après ses ressources de marque.
