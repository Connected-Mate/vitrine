import { useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/*
 * The shell's building blocks. Sizes, radii, colours and states follow the
 * gradient composer Vitrine is modelled on (measured, then re-implemented).
 */

/* ───────── panel ───────── */

export function Panel({ side, title, label, onCollapse, children }: { side: 'left' | 'right'; title: string; label: string; onCollapse: () => void; children: ReactNode }) {
  return (
    <aside className={`panel panel-${side}`} aria-label={label}>
      <div className="panel-surface">
        <header className="panel-header">
          <h1 className="panel-title">{title}</h1>
          <button type="button" className="icon-button panel-collapse" aria-label={`Masquer le panneau ${title}`} data-tip={`Masquer ${title}`} onClick={onCollapse}>
            {side === 'left' ? <Icon.sidebarLeft /> : <Icon.sidebarRight />}
          </button>
        </header>
        <div className="panel-scroll">{children}</div>
      </div>
    </aside>
  );
}

/* ───────── section: title (click to fold), optional + action on the right ───────── */

export function Section({ title, children, action, edge }: { title: string; children?: ReactNode; action?: ReactNode; edge?: boolean }) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <section className="section" data-state={open ? 'open' : 'closed'}>
      <div className="section-header">
        <h2 className="section-heading">
          <button type="button" className="section-trigger" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
            <span>{title}</span>
            <Icon.chevron />
          </button>
        </h2>
        {action}
      </div>
      {open && children && (
        <div className={`section-content${edge ? ' is-edge' : ''}`} id={id}>
          {children}
        </div>
      )}
    </section>
  );
}

export function SectionAction({ label, onClick, pressed, testId }: { label: string; onClick: () => void; pressed?: boolean; testId?: string }) {
  return (
    <button type="button" className="icon-button section-action" aria-label={label} data-tip={label} aria-pressed={pressed} onClick={onClick} data-testid={testId}>
      <Icon.plus />
    </button>
  );
}

/* ───────── tile: swatch on top, name below; selected = dark 2px border ───────── */

export function Tile({ name, swatch, pressed, onClick, title, data, tall }: { name: string; swatch: ReactNode; pressed: boolean; onClick: () => void; title?: string; data?: Record<string, string>; tall?: boolean }) {
  return (
    <button type="button" className="tile" aria-pressed={pressed} title={title} onClick={onClick} {...data}>
      <span className={`tile-swatch${tall ? ' is-tall' : ''}`} aria-hidden="true">
        {swatch}
      </span>
      <span className="tile-name">{name}</span>
    </button>
  );
}

/* ───────── list row: small swatch + name, actions on hover ───────── */

export function ListRow({ swatch, name, selected, onSelect, selectLabel, actions, testId }: { swatch: ReactNode; name: string; selected: boolean; onSelect: () => void; selectLabel: string; actions?: ReactNode; testId?: string }) {
  return (
    <li className="list-row" data-selected={selected} data-testid={testId}>
      <button type="button" className="list-row-select" aria-pressed={selected} aria-label={selectLabel} onClick={onSelect}>
        <span className="list-row-swatch" aria-hidden="true">
          {swatch}
        </span>
        <span className="list-row-name">{name}</span>
      </button>
      {actions}
    </li>
  );
}

/* ───────── scrubbable row: the row is the slider, filled track from the left ───────── */

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** How the value is shown on the right. */
  format?: (v: number) => string;
  unit?: string;
  /** Value restored on double-click. */
  reset?: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}

export function SliderRow({ label, value, min, max, step = 1, unit = '', format, reset, disabled, onChange }: SliderRowProps) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const shown = format ? format(value) : `${Number.isInteger(step) ? Math.round(value) : value.toFixed(1)}${unit}`;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  return (
    <div className="scrub" data-disabled={disabled || undefined} style={{ '--progress': `${pct}%` } as CSSProperties} title={reset !== undefined ? 'Double-clic : valeur d’origine' : undefined}>
      <span className="scrub-surface" aria-hidden="true" />
      <span className="scrub-marker" aria-hidden="true" />
      <span className="scrub-label">{label}</span>
      <input
        className="scrub-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={shown}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => reset !== undefined && onChange(reset)}
      />
      <span className="scrub-value-zone">
        <input
          className="scrub-value"
          type="text"
          inputMode="decimal"
          aria-label={`${label} : valeur`}
          disabled={disabled}
          value={editing ? draft : shown}
          onFocus={(e) => {
            setEditing(true);
            // same text as shown (no jump under the cursor); the number is read on blur
            setDraft(shown);
            e.target.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            const n = parseFloat(draft.replace(',', '.'));
            if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') {
              setDraft(String(value));
              setEditing(false);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <span className="scrub-formatted" aria-hidden="true">
          {shown}
        </span>
      </span>
    </div>
  );
}

/* ───────── toggle card: title + description, switch on the right ───────── */

export function ToggleCard({ label, description, checked, onChange, testId }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void; testId?: string }) {
  const id = useId();
  return (
    <div className="toggle-card">
      <div className="toggle-card-copy">
        <label className="toggle-card-label" htmlFor={id}>
          {label}
        </label>
        {description && <p className="toggle-card-desc">{description}</p>}
      </div>
      <button id={id} type="button" role="switch" aria-checked={checked} aria-label={label} className="toggle" data-state={checked ? 'checked' : 'unchecked'} onClick={() => onChange(!checked)} data-testid={testId}>
        <span className="toggle-thumb" />
      </button>
    </div>
  );
}

/* ───────── colour field: swatch, name (opens a list), percentage with a drag scrubber ───────── */

export function ColorField({
  swatch,
  name,
  percent,
  onPercent,
  options,
  value,
  onPick,
  label,
}: {
  swatch: string;
  name: string;
  percent: number;
  onPercent: (v: number) => void;
  options: { name: string; swatch: string }[];
  value: string;
  onPick: (name: string) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const drag = useRef<{ x: number; v: number } | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = parseFloat(draft);
    if (Number.isFinite(n)) onPercent(Math.min(100, Math.max(0, Math.round(n))));
    setDraft(null);
  };
  return (
    <div className="color-field">
      <div className="color-field-surface">
        <span className="color-field-well" aria-hidden="true">
          <i style={{ background: swatch }} />
        </span>
        <button type="button" className="color-field-name" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label} : ${name}`} onClick={() => setOpen((o) => !o)} data-testid="palette-button">
          {name}
        </button>
        <label className="color-field-opacity">
          <input
            className="color-field-opacity-input"
            aria-label="Intensité"
            inputMode="numeric"
            value={draft ?? String(Math.round(percent))}
            onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                onPercent(Math.min(100, Math.max(0, percent + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1))));
              }
            }}
            data-testid="intensity"
          />
          <span
            className="color-field-scrubber"
            aria-hidden="true"
            title="Glisse pour régler"
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, v: percent };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              onPercent(Math.round(Math.min(100, Math.max(0, drag.current.v + (e.clientX - drag.current.x) / 2))));
            }}
            onPointerUp={() => (drag.current = null)}
          >
            %
          </span>
        </label>
      </div>
      {open && (
        <ul className="color-field-list" role="listbox" aria-label={label}>
          {options.map((o) => (
            <li key={o.name}>
              <button
                type="button"
                role="option"
                aria-selected={o.name === value}
                className="color-field-option"
                data-palette={o.name}
                onClick={() => {
                  onPick(o.name);
                  setOpen(false);
                }}
              >
                <i style={{ background: o.swatch }} aria-hidden="true" />
                <span>{o.name}</span>
                {o.name === value && <Icon.check />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ───────── choice row: same surface as a slider row, the options sit on the right ───────── */

interface ChoiceRowProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
}

export function ChoiceRow<T extends string>({ label, value, options, onChange }: ChoiceRowProps<T>) {
  const name = useId();
  return (
    <div className="choice" role="radiogroup" aria-label={label}>
      <span className="choice-label" aria-hidden="true">
        {label}
      </span>
      <span className="choice-options">
        {options.map((o) => (
          <label key={o.value} className="choice-option" data-on={o.value === value || undefined} title={o.title}>
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </span>
    </div>
  );
}

/* ───────── text row: label on the left, the field fills the rest ───────── */

export function TextRow({ label, value, onChange, placeholder, maxLength }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number }) {
  return (
    <label className="text-row">
      <span className="text-row-label">{label}</span>
      <input type="text" value={value} placeholder={placeholder} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/* ───────── action button: icon, label, shortcut badge ───────── */

export function ActionButton({ icon, children, shortcut, onClick, disabled, busy, testId, primary }: { icon: ReactNode; children: ReactNode; shortcut?: string; onClick: () => void; disabled?: boolean; busy?: boolean; testId?: string; primary?: boolean }) {
  return (
    <button type="button" className={`action${primary ? ' is-primary' : ''}`} onClick={onClick} disabled={disabled} aria-busy={busy || undefined} data-testid={testId}>
      <span className="action-icon">{icon}</span>
      <span className="action-text">{children}</span>
      {shortcut && <kbd className="shortcut">{shortcut}</kbd>}
    </button>
  );
}

/* ───────── icons drawn for Vitrine ───────── */

const I = ({ children, size = 20, vb = 20, sw = 1.5 }: { children: ReactNode; size?: number; vb?: number; sw?: number }) => (
  <svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
export const Icon = {
  sidebarLeft: () => (
    <I>
      <rect x="2.75" y="4.25" width="14.5" height="11.5" rx="3" />
      <path d="M6.25 7.5v5" />
    </I>
  ),
  sidebarRight: () => (
    <I>
      <rect x="2.75" y="4.25" width="14.5" height="11.5" rx="3" />
      <path d="M13.75 7.5v5" />
    </I>
  ),
  chevron: () => (
    <I size={14} vb={18}>
      <path d="m5.5 7.5 3.5 3.5 3.5-3.5" />
    </I>
  ),
  plus: () => (
    <I size={14} vb={18}>
      <path d="M9 3.75v10.5M3.75 9h10.5" />
    </I>
  ),
  play: () => (
    <I size={18} sw={1.75}>
      <path d="M6.25 4.6c0-.8.86-1.3 1.55-.9l8.1 4.75c.68.4.68 1.4 0 1.8l-8.1 4.75c-.69.4-1.55-.1-1.55-.9z" />
    </I>
  ),
  pointer: () => (
    <I size={18} sw={1.75}>
      <path d="M4.2 3.6 16 7.9c.5.2.5.9 0 1.1l-4.7 1.7a1 1 0 0 0-.6.6L9 16c-.2.5-.9.5-1.1 0L3.6 4.2c-.2-.4.2-.8.6-.6z" />
    </I>
  ),
  square: () => (
    <I size={18} sw={1.75}>
      <rect x="4.25" y="4.25" width="11.5" height="11.5" rx="2.5" />
    </I>
  ),
  feed: () => (
    <I size={18} sw={1.6}>
      <rect x="4" y="2.75" width="12" height="14.5" rx="2.5" />
      <path d="M7 6.25h6M7 9.25h6M7 12.25h3.5" />
    </I>
  ),
  copy: () => (
    <I size={18} sw={1.6}>
      <rect x="7.25" y="7.25" width="9.5" height="9.5" rx="2.5" />
      <path d="M12.75 7.25v-1.5a2.5 2.5 0 0 0-2.5-2.5h-4.5a2.5 2.5 0 0 0-2.5 2.5v4.5a2.5 2.5 0 0 0 2.5 2.5h1.5" />
    </I>
  ),
  sun: () => (
    <I size={18} sw={1.6}>
      <circle cx="10" cy="10" r="3.25" />
      <path d="M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1.06 1.06M14.24 14.24l1.06 1.06M4.7 15.3l1.06-1.06M14.24 5.76l1.06-1.06" />
    </I>
  ),
  moon: () => (
    <I size={18} sw={1.6}>
      <path d="M16.5 11.9A6.75 6.75 0 0 1 8.1 3.5a6.75 6.75 0 1 0 8.4 8.4z" />
    </I>
  ),
  download: () => (
    <I size={16} sw={1.6}>
      <path d="M10 3.5v9M6.25 9 10 12.75 13.75 9M4 16.25h12" />
    </I>
  ),
  archive: () => (
    <I size={16} sw={1.6}>
      <rect x="3" y="3.75" width="14" height="4" rx="1.25" />
      <path d="M4.25 7.75v6.5a2 2 0 0 0 2 2h7.5a2 2 0 0 0 2-2v-6.5M8.25 11h3.5" />
    </I>
  ),
  text: () => (
    <I size={16} sw={1.6}>
      <rect x="7.25" y="7.25" width="9.5" height="9.5" rx="2.5" />
      <path d="M12.75 7.25v-1.5a2.5 2.5 0 0 0-2.5-2.5h-4.5a2.5 2.5 0 0 0-2.5 2.5v4.5a2.5 2.5 0 0 0 2.5 2.5h1.5" />
    </I>
  ),
  check: () => (
    <I size={14} vb={18} sw={1.75}>
      <path d="m4 9.5 3.25 3.25L14 5.75" />
    </I>
  ),
  close: () => (
    <I size={16} vb={18} sw={1.6}>
      <path d="m5 5 8 8M13 5l-8 8" />
    </I>
  ),
  paste: () => (
    <I size={14} vb={20} sw={1.7}>
      <rect x="4.25" y="4" width="11.5" height="13.25" rx="2.5" />
      <path d="M7.5 2.75h5a.75.75 0 0 1 .75.75v1a.75.75 0 0 1-.75.75h-5a.75.75 0 0 1-.75-.75v-1a.75.75 0 0 1 .75-.75zM7.5 10h5M7.5 13h3" />
    </I>
  ),
  undo: () => (
    <I size={18} sw={1.6}>
      <path d="M7.25 5.25 4 8.5l3.25 3.25" />
      <path d="M4.5 8.5h7.25a4.25 4.25 0 0 1 0 8.5H9.5" />
    </I>
  ),
  redo: () => (
    <I size={18} sw={1.6}>
      <path d="M12.75 5.25 16 8.5l-3.25 3.25" />
      <path d="M15.5 8.5H8.25a4.25 4.25 0 0 0 0 8.5h2.25" />
    </I>
  ),
  balance: () => (
    <I size={16} sw={1.6}>
      <rect x="6.25" y="6.25" width="7.5" height="7.5" rx="1.75" />
      <path d="M3 6V4.25C3 3.56 3.56 3 4.25 3H6M14 3h1.75c.69 0 1.25.56 1.25 1.25V6M17 14v1.75c0 .69-.56 1.25-1.25 1.25H14M6 17H4.25C3.56 17 3 16.44 3 15.75V14" />
    </I>
  ),
};
