import { createRoot } from 'react-dom/client';
import { FeedPreview, type FeedPreviewProps } from '../FeedPreview';
import { sampleImages } from './sampleImages';

const SHORT = 'Nouvelle version de l’app 🚀 Le tableau de bord se charge 2× plus vite. Essayez-la sur https://exemple.fr/nouveautes #buildinpublic';
const LONG = `On a passé trois mois à reconstruire l’écran d’accueil de zéro.

Ce qui change pour vous :
• tout se charge deux fois plus vite, même hors connexion
• les réglages tiennent sur une seule page
• le mode sombre suit enfin votre téléphone 🌙

Merci à @equipe_produit et à tous ceux qui ont testé la bêta — vos retours ont tout changé. Le détail complet est ici : https://exemple.fr/journal/2026/refonte-ecran-accueil-version-longue

#produit #design #buildinpublic Unmotextrêmementlongsansaucuneespacepourvérifierquelemotsecoupebienàlafindelaligne`;

function Lab() {
  const imgs = sampleImages();
  const pick = (n: number) => imgs.slice(0, n);
  const cell = (key: string, label: string, p: FeedPreviewProps) => (
    <figure key={key} className={`w-${p.device}`} data-case={key}>
      <figcaption>{label}</figcaption>
      <FeedPreview {...p} />
    </figure>
  );
  const xSection = (theme: 'dark' | 'light') => (
    <section className={theme} data-section={`x-${theme}`}>
      <h2>X · {theme === 'dark' ? 'sombre' : 'clair'}</h2>
      {(['mobile', 'desktop'] as const).map((device) => (
        <div className="row" key={device} style={{ marginBottom: 24 }}>
          {[1, 2, 3, 4].map((n) => cell(`x-${theme}-${device}-${n}`, `${device} · ${n} image${n > 1 ? 's' : ''}`, { network: 'x', theme, device, caption: n === 1 ? SHORT : 'Avant → après. Lequel préférez-vous ?', images: pick(n) }))}
        </div>
      ))}
    </section>
  );
  return (
    <>
      <h1>Labo — aperçu dans le fil</h1>
      {xSection('dark')}
      {xSection('light')}
      <section className="dark" data-section="x-edge">
        <h2>X · cas limites</h2>
        <div className="row">
          {cell('x-long', 'texte long · mobile', { network: 'x', theme: 'dark', device: 'mobile', caption: LONG, images: pick(2) })}
          {cell('x-tall', 'capture très haute (recadrée)', { network: 'x', theme: 'dark', device: 'mobile', caption: 'Capture verticale', images: [imgs[4]] })}
          {cell('x-pano', 'panorama', { network: 'x', theme: 'dark', device: 'mobile', caption: '', images: [imgs[5]], author: { name: 'Un nom vraiment très très long pour tester', handle: 'pseudo_tres_long_2026' } })}
        </div>
      </section>
      {(['light', 'dark'] as const).map((theme) => (
        <section className={`li-${theme}`} data-section={`li-${theme}`} key={theme}>
          <h2>LinkedIn · {theme === 'dark' ? 'sombre' : 'clair'}</h2>
          <div className="row">
            {[1, 2, 3, 4].map((n) => cell(`li-${theme}-${n}`, `desktop · ${n} image${n > 1 ? 's' : ''}`, { network: 'linkedin', theme, device: 'desktop', caption: n === 1 ? LONG : SHORT, images: n === 3 ? [imgs[1], imgs[0], imgs[2]] : pick(n) }))}
            {cell(`li-${theme}-mobile`, 'mobile · 3 images (paysage) · texte long', { network: 'linkedin', theme, device: 'mobile', caption: LONG, images: pick(3) })}
          </div>
        </section>
      ))}
    </>
  );
}

createRoot(document.getElementById('lab')!).render(<Lab />);
