import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { composition, exportFileNames, FORMAT_BY_ID, FORMATS, NETWORK_LABEL, proposeFormats, sizeLabel, type Format } from './core/formats';
import { applyScene, loadPersisted, savePersisted, type Persisted, type Style } from './core/state';
import { download, renderFormat, zipFiles, type ExportedFile } from './core/export';
import { firstFile, InputError, loadImageFile } from './core/input';
import { sourceFromDrawable, type SourceImage } from './render/card';
import { Renderer, renderOptsFor } from './render/renderer';
import { bumpFontEpoch } from './render/backgrounds';
import { drawSample } from './render/sample';
import { makeCanvas } from './render/util';
import { LeftPanel } from './ui/LeftPanel';
import { RightPanel, type BusyKind } from './ui/RightPanel';
import { Stage, type Clock } from './ui/Stage';
import { FeedView } from './ui/FeedView';
import { Icon, Segmented } from './ui/controls';

interface Toast {
  id: number;
  kind: 'info' | 'error' | 'ok';
  text: string;
}

const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function App() {
  const [{ state: initial, firstUse }] = useState(loadPersisted);
  const [p, setP] = useState<Persisted>(() => (firstUse && prefersReducedMotion() ? { ...initial, animate: false } : initial));
  const [src, setSrc] = useState<SourceImage | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState<BusyKind>(null);
  const [dragging, setDragging] = useState(false);
  const [fontEpoch, setFontEpoch] = useState(0);
  const busyRef = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const clock = useRef<Clock>({ t: 2.4, playing: p.animate });
  const proposedOnce = useRef(!firstUse);

  // one renderer per job, so their caches do not fight each other
  const stageRenderer = useMemo(() => new Renderer(), []);
  const thumbRenderer = useMemo(() => new Renderer(), []);
  const exportRenderer = useMemo(() => new Renderer(), []);
  const sample = useMemo(() => {
    const c = drawSample();
    return sourceFromDrawable(c, c.width, c.height, 'exemple');
  }, []);

  useEffect(() => {
    const id = setTimeout(() => savePersisted(p), 200);
    return () => clearTimeout(id);
  }, [p]);

  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => {
      if (!alive) return;
      bumpFontEpoch();
      setFontEpoch((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, []);

  const toast = useCallback((kind: Toast['kind'], text: string, ms = 3800) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);

  const format: Format = FORMAT_BY_ID[p.active] ?? FORMATS[0];
  const comp = useMemo(() => composition(format, p.compensate), [format, p.compensate]);
  const style = p.style;
  const tall = !!src && src.h / src.w > 1.35;

  const setStyle = useCallback((patch: Partial<Style>) => setP((s) => ({ ...s, style: { ...s.style, ...patch } })), []);

  const adoptSource = useCallback(
    (next: SourceImage, notes: string[] = []) => {
      setSrc(next);
      const isTall = next.h / next.w > 1.35;
      const propose = !proposedOnce.current;
      setP((s) => {
        let out = s;
        if (propose) {
          const prop = proposeFormats(next.w, next.h);
          out = { ...out, active: prop.active, selected: prop.selected };
        }
        if (isTall && out.style.frame !== 'none' && out.style.frame !== 'iphone') out = { ...out, style: { ...out.style, frame: 'iphone' } };
        return out;
      });
      proposedOnce.current = true;
      notes.forEach((n) => toast('info', n, 5200));
    },
    [toast],
  );

  const openFile = useCallback(
    async (file: File | null) => {
      if (!file) return;
      try {
        const { src: next, notes } = await loadImageFile(file);
        adoptSource(next, notes);
      } catch (e) {
        toast('error', e instanceof InputError ? e.message : 'Impossible de lire ce fichier. Essaie une capture en PNG ou en JPG.', 5200);
      }
    },
    [toast, adoptSource],
  );

  // ⌘V anywhere (except while typing in a text field without an image in the clipboard)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = firstFile(e.clipboardData?.files?.length ? e.clipboardData.files : e.clipboardData?.items);
      if (!file) {
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
        toast('error', 'Rien à coller : copie d’abord une capture (⌘⇧4 puis Contrôle pour la copier).');
        return;
      }
      e.preventDefault();
      void openFile(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [openFile, toast]);

  // drag and drop anywhere on the page
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      void openFile(firstFile(e.dataTransfer?.files));
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [openFile]);

  /** Run one export job at a time: a second click while busy does nothing. */
  const guarded = useCallback(
    async (kind: Exclude<BusyKind, null>, job: () => Promise<void>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(kind);
      try {
        await job();
      } catch (e) {
        console.error(e);
        toast('error', 'L’export a échoué. Réessaie, ou choisis un format plus petit.');
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [toast],
  );

  const renderFiles = useCallback(
    async (f: Format): Promise<ExportedFile[]> => {
      if (!src) return [];
      // let the button show its busy state before the heavy work
      await new Promise((r) => setTimeout(r, 16));
      return renderFormat(exportRenderer, f, style, src, clock.current.t, p.compensate, p.exportType);
    },
    [exportRenderer, src, style, p.compensate, p.exportType],
  );

  const exportOne = useCallback(
    () =>
      guarded('one', async () => {
        const files = await renderFiles(format);
        if (!files.length) return;
        if (files.length === 1) download(files[0].blob, files[0].name);
        else download(await zipFiles(files), `${format.id}.zip`);
        toast('ok', files.length === 1 ? `${files[0].name} exporté.` : `${files.length} images exportées dans ${format.id}.zip.`);
      }),
    [guarded, renderFiles, format, toast],
  );

  const exportZip = useCallback(
    () =>
      guarded('zip', async () => {
        const ids = FORMATS.filter((f) => p.selected.includes(f.id));
        const all: ExportedFile[] = [];
        for (const f of ids) all.push(...(await renderFiles(f)));
        if (!all.length) return;
        const text = p.caption.trim() ? { name: 'legende.txt', text: p.caption } : undefined;
        download(await zipFiles(all, text), 'vitrine-export.zip');
        toast('ok', `${all.length} image${all.length > 1 ? 's' : ''} exportée${all.length > 1 ? 's' : ''} dans vitrine-export.zip.`);
      }),
    [guarded, renderFiles, p.selected, p.caption, toast],
  );

  const copyImage = useCallback(
    () =>
      guarded('copy', async () => {
        if (!src) return;
        if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
          toast('error', 'Ce navigateur ne sait pas copier une image. Utilise « Exporter ».');
          return;
        }
        const blob = new Promise<Blob>((resolve, reject) => {
          const c = makeCanvas(comp.W, comp.H);
          exportRenderer.render(c, style, src, clock.current.t, renderOptsFor(comp));
          c.toBlob((b) => (b ? resolve(b) : reject(new Error('copy'))), 'image/png');
        });
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast('ok', comp.tiles.length > 1 ? 'Visuel complet copié (avant découpe).' : 'Image copiée : colle-la où tu veux.');
      }),
    [guarded, src, comp, style, exportRenderer, toast],
  );

  const copyCaption = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(p.caption);
      return true;
    } catch {
      toast('error', 'Copie impossible : sélectionne le texte et fais ⌘C.');
      return false;
    }
  }, [p.caption, toast]);

  const network = format.network === 'web' ? 'x' : format.network;
  const label = `${NETWORK_LABEL[format.network]} · ${format.name}`;
  const anySplit = format.split || p.selected.some((id) => FORMAT_BY_ID[id]?.split);

  return (
    <div className={`app${dragging ? ' is-dragging' : ''}`}>
      <LeftPanel
        active={p.active}
        selected={p.selected}
        style={style}
        src={src}
        thumbSrc={sample}
        renderer={thumbRenderer}
        fontEpoch={fontEpoch}
        onActivate={(id) => setP((s) => ({ ...s, active: id }))}
        onToggle={(id) => setP((s) => ({ ...s, selected: s.selected.includes(id) ? s.selected.filter((x) => x !== id) : [...s.selected, id] }))}
        onScene={(id) => setP((s) => ({ ...s, style: applyScene(s.style, id, tall) }))}
      />

      <main className="center" aria-label="Aperçu">
        <div className="toolbar">
          <div className="toolbar-group">
            <span className="toolbar-title">
              <b>{label}</b>
              <small>{sizeLabel(format)}</small>
            </span>
          </div>
          <Segmented
            label="Mode d’aperçu"
            value={p.view}
            className="seg-view"
            options={[
              { value: 'visual', label: 'Visuel' },
              { value: 'feed', label: 'Aperçu dans le fil' },
            ]}
            onChange={(v) => setP((s) => ({ ...s, view: v }))}
          />
          <div className="toolbar-group toolbar-end">
            {p.view === 'feed' && (
              <button
                type="button"
                className="icon-btn"
                aria-label={p.feedTheme === 'dark' ? 'Passer le fil en clair' : 'Passer le fil en sombre'}
                title={p.feedTheme === 'dark' ? 'Fil clair' : 'Fil sombre'}
                onClick={() => setP((s) => ({ ...s, feedTheme: s.feedTheme === 'dark' ? 'light' : 'dark' }))}
                data-testid="feed-theme"
              >
                {p.feedTheme === 'dark' ? <Icon.sun /> : <Icon.moon />}
              </button>
            )}
            {p.view === 'visual' && (
              <button
                type="button"
                className="icon-btn"
                aria-label={p.animate ? 'Mettre l’animation du fond en pause' : 'Animer le fond'}
                title={p.animate ? 'Pause' : 'Animer'}
                aria-pressed={p.animate}
                onClick={() => setP((s) => ({ ...s, animate: !s.animate }))}
              >
                {p.animate ? <Icon.pause /> : <Icon.play />}
              </button>
            )}
            {src && (
              <>
                <button type="button" className="icon-btn" aria-label="Changer de capture" title="Changer de capture" onClick={() => fileInput.current?.click()}>
                  <Icon.image />
                </button>
                <button type="button" className="icon-btn" aria-label="Retirer la capture" title="Retirer la capture" onClick={() => setSrc(null)} data-testid="remove-image">
                  <Icon.close />
                </button>
              </>
            )}
          </div>
        </div>

        <div className={`canvas-area view-${p.view}`}>
          {p.view === 'visual' || !src ? (
            <Stage
              comp={comp}
              style={style}
              src={src}
              renderer={stageRenderer}
              clock={clock}
              playing={p.animate}
              fontEpoch={fontEpoch}
              label={src ? `Aperçu du visuel ${label}, ${sizeLabel(format)} pixels` : 'Aperçu du fond, en attente d’une capture'}
            />
          ) : (
            <FeedView
              format={format}
              network={network}
              comp={comp}
              style={style}
              src={src}
              renderer={exportRenderer}
              clock={clock}
              caption={p.caption}
              theme={p.feedTheme}
              fontEpoch={fontEpoch}
            />
          )}

          {!src && (
            <div className="empty">
              <div className="dropzone" data-testid="dropzone">
                <span className="dropzone-icon" aria-hidden="true">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
                    <path d="M12 9v7M8.8 12.2 12 9l3.2 3.2" />
                  </svg>
                </span>
                <p className="dropzone-title">
                  Dépose ta capture, ou colle-la avec <kbd>⌘V</kbd>
                </p>
                <p className="dropzone-sub">PNG, JPG ou WebP. Elle ne quitte jamais ton ordinateur.</p>
                <div className="dropzone-actions">
                  <button type="button" className="btn btn-primary" onClick={() => fileInput.current?.click()} data-testid="pick-file">
                    Choisir un fichier
                  </button>
                  <button type="button" className="btn" onClick={() => adoptSource(sample)} data-testid="try-sample">
                    Essayer avec un exemple
                  </button>
                </div>
              </div>
            </div>
          )}
          {dragging && (
            <div className="drop-veil" aria-hidden="true">
              <span>Lâche pour ajouter ta capture</span>
            </div>
          )}
        </div>

        <div className="center-foot" aria-hidden={!src}>
          {src && (
            <span>
              {src.name === 'exemple' ? 'Exemple' : src.name} · {src.origW}×{src.origH}
              {src.hasAlpha ? ' · transparente' : ''}
              {tall ? ' · format téléphone' : ''}
            </span>
          )}
          {src && <span>{exportFileNames(format, p.exportType).join(', ')}</span>}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          data-testid="file-input"
          onChange={(e) => {
            void openFile(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />
      </main>

      <RightPanel
        style={style}
        onStyle={setStyle}
        caption={p.caption}
        onCaption={(v) => setP((s) => ({ ...s, caption: v }))}
        exportType={p.exportType}
        onExportType={(v) => setP((s) => ({ ...s, exportType: v }))}
        compensate={p.compensate}
        onCompensate={(v) => setP((s) => ({ ...s, compensate: v }))}
        showCompensate={!!anySplit}
        hasImage={!!src}
        selectedCount={p.selected.length}
        activeName={format.id}
        activeIsSplit={comp.tiles.length > 1}
        busy={busy}
        onExportOne={exportOne}
        onExportZip={exportZip}
        onCopyImage={copyImage}
        onCopyCaption={copyCaption}
      />

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`} data-testid={`toast-${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
