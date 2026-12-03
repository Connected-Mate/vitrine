import { useState } from 'react';
import { Icon } from './controls';
import './ImagesSection.css';

const KEY = 'vitrine:hint-multi';

/** Scenes that show several images at once, offered by the hint. */
const MULTI_SCENES = [
  { id: 'avant-apres', name: 'Duo' },
  { id: 'pile', name: 'Pile' },
  { id: 'bento', name: 'Bento' },
];

/**
 * Small hint shown when the user has several images but the scene shows only one:
 * one click on a multi-image scene, or close it for good.
 */
export function MultiImageHint({ count, onScene }: { count: number; onScene: (id: string) => void }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });
  if (hidden) return null;
  const close = () => {
    setHidden(true);
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* not remembered */
    }
  };
  return (
    <div className="multi-hint" role="note" data-testid="multi-hint">
      <span className="multi-hint-text">
        {count} images — choisis une scène à plusieurs images ou un carrousel pour les montrer ensemble
      </span>
      <span className="multi-hint-scenes">
        {MULTI_SCENES.map((s) => (
          <button key={s.id} type="button" onClick={() => onScene(s.id)} data-testid={`multi-hint-${s.id}`}>
            {s.name}
          </button>
        ))}
      </span>
      <button type="button" className="multi-hint-close" aria-label="Masquer ce conseil" onClick={close} data-testid="multi-hint-close">
        <Icon.close />
      </button>
    </div>
  );
}
