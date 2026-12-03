import { useEffect, useRef, type KeyboardEvent as RKeyboardEvent } from 'react';
import type { ImageItem } from './LeftPanel';
import { Icon } from './controls';

interface SlotMenuProps {
  /** 0-based slot index. */
  index: number;
  /** Number of slots of the visual (the title says "Image 2 sur 3" only when > 1). */
  count: number;
  /** Number shown for this slot (reading order, 1-based). */
  number: number;
  /** Where the click happened, in CSS pixels of the displayed visual. */
  at: { x: number; y: number };
  box: { w: number; h: number };
  images: ImageItem[];
  /** Image currently shown in this slot. */
  currentKey: string;
  onPickFile: () => void;
  onPaste: () => void;
  /** Copy the exported image under the click (one slide of a split post, or the whole visual). */
  onCopy?: () => void;
  onChoose: (key: string) => void;
  onClose: () => void;
}

const MENU_W = 228;

/** Small menu opened by a click on a screenshot of the canvas: change the image of that slot. */
export function SlotMenu({ index, count, number, at, box, images, currentKey, onPickFile, onPaste, onCopy, onChoose, onClose }: SlotMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const onClose = () => close.current();
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    // next tick: the click that opened the menu must not close it
    const t = setTimeout(() => window.addEventListener('pointerdown', onDown, true), 0);
    window.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);

  const onKeyNav = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

  const left = Math.max(8, Math.min(box.w - MENU_W - 8, at.x + 10));
  const top = Math.max(8, Math.min(box.h - 60, at.y + 10));
  const title = count > 1 ? `Image ${number} sur ${count}` : 'Capture';

  return (
    <div
      ref={ref}
      className="slot-menu"
      role="menu"
      aria-label={`${title} : changer d’image`}
      data-slot-menu={index}
      data-testid="slot-menu"
      style={{ left, top, width: MENU_W, maxHeight: Math.max(140, box.h - top - 8) }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={onKeyNav}
    >
      <p className="slot-menu-title">{title}</p>
      <button type="button" role="menuitem" className="slot-menu-item" onClick={onPickFile} data-testid="slot-pick-file">
        <Icon.plus />
        Choisir un fichier…
      </button>
      <button type="button" role="menuitem" className="slot-menu-item" onClick={onPaste} data-testid="slot-paste">
        <Icon.paste />
        Coller
      </button>
      {onCopy && (
        <button type="button" role="menuitem" className="slot-menu-item slot-menu-copy" onClick={onCopy} data-testid="slot-copy">
          <Icon.copy />
          Copier cette image
        </button>
      )}
      {images.length > 0 && (
        <>
          <p className="slot-menu-sub">Mes images</p>
          {images.map((it) => (
            <button
              key={it.key}
              type="button"
              role="menuitemradio"
              aria-checked={it.key === currentKey}
              className="slot-menu-item slot-menu-image"
              onClick={() => onChoose(it.key)}
              data-slot-choice={it.key}
            >
              <SlotThumb item={it} />
              <span className="slot-menu-name">{it.name}</span>
              {it.key === currentKey && <Icon.check />}
            </button>
          ))}
        </>
      )}
    </div>
  );
}

function SlotThumb({ item }: { item: ImageItem }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const s = Math.max(22 / item.src.w, 22 / item.src.h);
    ctx.clearRect(0, 0, 22, 22);
    ctx.drawImage(item.src.canvas, (22 - item.src.w * s) / 2, (22 - item.src.h * s) / 2, item.src.w * s, item.src.h * s);
  }, [item]);
  return <canvas ref={ref} width={22} height={22} className="slot-menu-thumb" aria-hidden="true" />;
}
