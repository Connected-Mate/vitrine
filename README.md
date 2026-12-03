# Vitrine — mets ta capture en scène

**[Ouvrir Vitrine](https://connected-mate.github.io/vitrine/)** · dans le navigateur, rien à installer · sans compte, sans envoi, sans traceur

Dépose (ou colle) une capture d'écran : Vitrine la met en scène aux bons formats pour X, LinkedIn, Instagram, Product Hunt ou l'Open Graph, te montre le rendu dans le fil, puis exporte en PNG, JPG ou ZIP. Tout se passe dans ton navigateur : ta capture ne quitte jamais ton ordinateur.

Présentation : https://connected-mate.github.io/vitrine/decouvrir/ · English: https://connected-mate.github.io/vitrine/decouvrir/en/

Un souci ? [Ouvre une issue](https://github.com/Connected-Mate/vitrine/issues).

Open source, licence MIT.

## Développer

```sh
npm ci
npm run dev     # http://127.0.0.1:4871
npm test        # tests unitaires
npm run build   # dist/ (VITRINE_BASE=/vitrine/ pour GitHub Pages)
```

Le site est publié par `.github/workflows/pages.yml` : l'app à la racine de `/vitrine/`, les pages de présentation (`site/docs/`) sous `/vitrine/decouvrir/`.

## Crédits

- Police [Geist](https://github.com/vercel/geist-font) (SIL Open Font License 1.1), auto-hébergée.
- [fflate](https://github.com/101arrowz/fflate) (MIT) pour les ZIP.
- React (MIT), Vite (MIT).

© 2026 Connected Mate. Fait à Paris.
