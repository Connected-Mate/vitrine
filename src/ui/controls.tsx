import { useId, type CSSProperties, type ReactNode } from 'react';

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  /** Value restored on double-click. */
  reset?: number;
  /** The fill grows from the middle (for values that go both ways). */
  centered?: boolean;
  disabled?: boolean;
  onChange: (v: number) => void;
}

/** One compact row: label on the left, value on the right, the row itself is the slider track. */
export function SliderRow({ label, value, min, max, step = 1, unit = '', reset, centered, disabled, onChange }: SliderRowProps) {
  const pct = ((value - min) / (max - min)) * 100;
  const style = (centered
    ? { '--from': `${Math.min(50, pct)}%`, '--size': `${Math.abs(pct - 50)}%` }
    : { '--from': '0%', '--size': `${pct}%` }) as CSSProperties;
  const shown = `${Number.isInteger(step) ? Math.round(value) : value.toFixed(1)}${unit}`;
  return (
    <label className={`row slider${disabled ? ' is-disabled' : ''}`} style={style} title={reset !== undefined ? 'Double-clic : valeur d’origine' : undefined}>
      <span className="row-label">{label}</span>
      <span className="row-value">{shown}</span>
      <input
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
    </label>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
  className?: string;
}

/** A small set of exclusive choices; real radio buttons, so arrows and Tab work as expected. */
export function Segmented<T extends string>({ label, value, options, onChange, className }: SegmentedProps<T>) {
  const name = useId();
  return (
    <div className={`seg ${className ?? ''}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value} className={`seg-item${o.value === value ? ' is-on' : ''}`} title={o.title}>
          <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

export function Switch({ label, checked, onChange, hint, compact }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string; compact?: boolean }) {
  const button = (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)}>
      <i />
    </button>
  );
  if (compact) return button;
  return (
    <div className="row switch-row">
      <span className="row-label">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      {button}
    </div>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function TextRow({ label, value, onChange, placeholder, maxLength }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number }) {
  return (
    <label className="row text-row">
      <span className="row-label">{label}</span>
      <input type="text" value={value} placeholder={placeholder} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/* Small line icons drawn for Vitrine. */
const I = ({ children, size = 16 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
export const Icon = {
  play: () => <I><path d="M7 5.5v13l11-6.5z" /></I>,
  pause: () => <I><path d="M8 5v14M16 5v14" /></I>,
  image: () => <I><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="m4 16 4.5-4.5 4 4 2.5-2.5 5 5" /><circle cx="15.5" cy="9.5" r="1.4" /></I>,
  moon: () => <I><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.500 10.500z" /></I>,
  sun: () => <I><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400" /></I>,
  download: () => <I><path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 19.500h14" /></I>,
  copy: () => <I><rect x="8.500" y="8.500" width="11" height="11" rx="2.500" /><path d="M15.500 8.500v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" /></I>,
  archive: () => <I><rect x="3.500" y="4.500" width="17" height="4.500" rx="1.500" /><path d="M5 9v8.500a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" /></I>,
  check: () => <I><path d="m5 12.500 4.500 4.500L19 7.500" /></I>,
  reset: () => <I><path d="M4.500 12a7.500 7.500 0 1 0 2.300-5.400M4.500 5v4h4" /></I>,
  close: () => <I><path d="M6 6l12 12M18 6 6 18" /></I>,
};
