import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Persisted } from '../core/state';
import type { SourceImage } from '../render/card';
import { installBridge, type WebMcpStatus } from './bridge';
import { createHost, type AppLink } from './host';
import { PROVIDERS } from './logos';
import { buildPrompt } from './prompt';
import css from './AgentButton.module.css';

export interface AgentButtonProps {
  state: Persisted;
  setState: (fn: (p: Persisted) => Persisted) => void;
  image: { key: string; name: string; src: SourceImage };
  openFiles: (files: File[], mode: 'replace' | 'add') => Promise<void>;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // older or locked-down browsers: hidden textarea + execCommand
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

const AgentIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.75" y="6.25" width="12.5" height="9.5" rx="3" />
    <path d="M10 6.25V3.75M7.5 10.5v.5M12.5 10.5v.5M1.75 10v2M18.25 10v2" />
  </svg>
);

/**
 * "Pour les agents": a toolbar button whose popover copies the prompt for any assistant.
 * Mounting it also installs window.vitrine and the WebMCP tools.
 */
export function AgentButton(props: AgentButtonProps) {
  const latest = useRef<AppLink>(props);
  latest.current = props;
  const host = useMemo(() => createHost(() => latest.current), []);
  host.sync(props.state);

  const [status, setStatus] = useState<WebMcpStatus>('pending');
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const copyBtn = useRef<HTMLButtonElement>(null);
  const popId = useId();
  const titleId = useId();

  useEffect(() => installBridge(() => host, setStatus), [host]);

  useEffect(() => {
    if (!open) return;
    copyBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  useEffect(() => {
    if (copied === 'idle') return;
    const id = setTimeout(() => setCopied('idle'), 2200);
    return () => clearTimeout(id);
  }, [copied]);

  const onCopy = async () => {
    setCopied((await copyText(buildPrompt())) ? 'ok' : 'fail');
  };

  const active = status === 'active';

  return (
    <div className={`pill ${css.wrap}`} ref={wrap}>
      <button
        ref={trigger}
        type="button"
        className="pill-action"
        aria-label="Pour les agents"
        data-tip={open ? undefined : 'Pour les agents'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        aria-pressed={open}
        onClick={() => setOpen((o) => !o)}
        data-testid="agent-button"
      >
        <AgentIcon />
      </button>
      {open && (
        <div id={popId} className={css.pop} role="dialog" aria-labelledby={titleId} data-testid="agent-popover">
          <p id={titleId} className={css.title}>
            Pilotable par un agent
          </p>
          <p className={css.lead}>Colle ce prompt dans ton assistant : il saura ouvrir Vitrine et créer tes visuels.</p>
          <ul className={css.logos} aria-label="Assistants compatibles">
            {PROVIDERS.map((p) => (
              <li key={p.id} className={css.logo} title={p.name} aria-label={p.name}>
                {p.path ? (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                    <path d={p.path} />
                  </svg>
                ) : (
                  <span className={css.mono} aria-hidden="true">
                    {p.monogram}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <button ref={copyBtn} type="button" className={css.copy} onClick={onCopy} data-state={copied} data-testid="agent-copy">
            {copied === 'ok' ? 'Copié ✓' : copied === 'fail' ? 'Copie impossible' : 'Copier le prompt'}
          </button>
          <span className={css.sr} role="status" aria-live="polite">
            {copied === 'ok' ? 'Prompt copié dans le presse-papiers.' : copied === 'fail' ? 'La copie a échoué.' : ''}
          </span>
          <p className={css.status} data-active={active} data-testid="agent-status">
            <i aria-hidden="true" />
            {active ? 'WebMCP actif' : status === 'pending' ? 'Recherche de WebMCP…' : 'WebMCP non disponible dans ce navigateur — l’agent passera par la page'}
          </p>
        </div>
      )}
    </div>
  );
}

export default AgentButton;
