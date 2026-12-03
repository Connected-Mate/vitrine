import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { composition, exportFileNames, FORMAT_BY_ID, FORMATS, NETWORK_LABEL, proposeFormats, sizeLabel, type Format } from './core/formats';
import { applyScene, loadPersisted, patchStyle, savePersisted, setLinked, styleFor, type Persisted, type Style } from './core/state';
import { download, renderFormat, zipFiles, type ExportedFile } from './core/export';
import { firstFile, InputError, loadImageFile } from './core/input';
import { sourceFromDrawable, type SourceImage } from './render/card';
import { Renderer, renderOptsFor } from './render/renderer';
import { bumpFontEpoch } from './render/backgrounds';
import { drawSample } from './render/sample';
import { makeCanvas } from './render/util';
import { LeftPanel, shortName, type ImageItem } from './ui/LeftPanel';
import { RightPanel, type BusyKind } from './ui/RightPanel';
import { Stage, type Clock } from './ui/Stage';
import { FeedView } from './ui/FeedView';
import { Icon } from './ui/controls';
import { AgentButton } from './agent/AgentButton';

interface Toast {
  id: number;
  kind: 'info' | 'error' | 'ok';
  text: string;
}

const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function App() {
  const [{ state: initial, firstUse }] = useState(loadPersisted);
  const [p, setP] = useState<Persisted>(() => (firstUse && prefersReducedMotion() ? { ...initial, animate: false } : initial));
  const sample = useMemo(() => {
    const c = drawSample();
    return sourceFromDrawable(c, c.width, c.height, 'exemple');
  }, []);
  const SAMPLE: ImageItem = useMemo(() => ({ key: 'exemple', src: sample, name: 'Exemple' }), [sample]);
  const [images, setImages] = useState<ImageItem[]>(() => [SAMPLE]);
  const [selectedKey, setSelectedKey] = useState('exemple');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState<BusyKind>(null);
  const [dragging, setDragging] = useState(false);
  const [moveTool, setMoveTool] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [fontEpoch, setFontEpoch] = useState(0);
  const busyRef = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const captureCount = useRef(0);
  const clock = useRef<Clock>({ t: 2.4, playing: p.animate });
  const proposedOnce = useRef(!firstUse);

  // one renderer per job, so their caches do not fight each other
  const stageRenderer = useMemo(() => new Renderer(), []);
  const thumbRenderer = useMemo(() => new Renderer(), []);
  const exportRenderer = useMemo(() => new Renderer(), []);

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

  const current = images.find((i) => i.key === selectedKey) ?? images[0] ?? SAMPLE;
  const src: SourceImage = current.src;
  const format: Format = FORMAT_BY_ID[p.active] ?? FORMATS[0];
  const comp = useMemo(() => composition(format, p.compensate), [format, p.compensate]);
  const style = styleFor(p, p.active);
  const tall = src.h / src.w > 1.35;

  const setStyle = useCallback((patch: Partial<Style>) => setP((s) => patchStyle(s, patch)), []);

  /** Name shown in the Images list: the file name, or "Capture 01" for a pasted, unnamed one. */
  const nameFor = useCallback((file: File) => {
    const n = file.name && !/^image\.(png|jpe?g|webp|gif)$/i.test(file.name) ? file.name : '';
    if (n) return n;
    captureCount.current += 1;
    return `Capture ${String(captureCount.current).padStart(2, '0')}`;
  }, []);

  const adoptSource = useCallback(
    (items: ImageItem[], mode: 'replace' | 'add', notes: string[] = []) => {
      if (!items.length) return;
      const next = items[items.length - 1].src;
      setImages((list) => {
        if (mode === 'add') return [...list.filter((i) => i.key !== 'exemple'), ...items];
        const at = list.findIndex((i) => i.key === selectedKey);
        if (at < 0) return [...list, ...items];
        return [...list.slice(0, at), ...items, ...list.slice(at + 1)];
      });
      setSelectedKey(items[items.length - 1].key);
      const isTall = next.h / next.w > 1.35;
      const propose = !proposedOnce.current;
      setP((s) => {
        let out = s;
        if (propose) {
          const prop = proposeFormats(next.w, next.h);
          out = { ...out, active: prop.active, selected: prop.selected };
        }
        const st = styleFor(out, out.active);
        if (isTall && st.frame !== 'none' && st.frame !== 'iphone') out = patchStyle(out, { frame: 'iphone' });
        return out;
      });
      proposedOnce.current = true;
      notes.forEach((n) => toast('info', n, 5200));
    },
    [toast, selectedKey],
  );

  const openFiles = useCallback(
    async (files: File[], mode: 'replace' | 'add') => {
      const items: ImageItem[] = [];
      const notes: string[] = [];
      for (const file of mode === 'replace' ? files.slice(0, 1) : files) {
        try {
          const r = await loadImageFile(file);
          items.push({ key: `img-${r.src.id}`, src: r.src, name: nameFor(file) });
          notes.push(...r.notes);
        } catch (e) {
          toast('error', e instanceof InputError ? e.message : 'Impossible de lire ce fichier. Essaie une capture en PNG ou en JPG.', 5200);
        }
      }
      adoptSource(items, mode, notes);
    },
    [toast, adoptSource, nameFor],
  );

  const removeImage = useCallback(
    (key: string) => {
      setImages((list) => {
        const rest = list.filter((i) => i.key !== key);
        const out = rest.length ? rest : [SAMPLE];
        if (key === selectedKey) setSelectedKey(out[Math.max(0, list.findIndex((i) => i.key === key) - 1)]?.key ?? out[0].key);
        return out;
      });
    },
    [SAMPLE, selectedKey],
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
      void openFiles([file], 'replace');
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [openFiles, toast]);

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
      const f = firstFile(e.dataTransfer?.files);
      if (f) void openFiles([f], 'replace');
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
  }, [openFiles]);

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
      // let the button show its busy state before the heavy work
      await new Promise((r) => setTimeout(r, 16));
      return renderFormat(exportRenderer, f, styleFor(p, f.id), src, clock.current.t, p.compensate, p.exportType);
    },
    [exportRenderer, src, p],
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

  // ⌘⇧E: export the visual; ⌘⇧S: export every chosen format as a ZIP
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || !e.shiftKey) return;
      const k = e.key.toLowerCase();
      if (k === 'e') {
        e.preventDefault();
        void exportOne();
      } else if (k === 's') {
        e.preventDefault();
        if (p.selected.length) void exportZip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exportOne, exportZip, p.selected.length]);

  const network = format.network === 'web' ? 'x' : format.network;
  const label = `${NETWORK_LABEL[format.network]} · ${format.name}`;
  const anySplit = format.split || p.selected.some((id) => FORMAT_BY_ID[id]?.split);
  const mode: 'play' | 'move' | 'static' = p.animate ? 'play' : moveTool ? 'move' : 'static';
  const setMode = (m: typeof mode) => {
    setMoveTool(m === 'move');
    setP((s) => ({ ...s, animate: m === 'play' }));
  };
  const MODES: { value: typeof mode; label: string; icon: ReactNode }[] = [
    { value: 'play', label: 'Animer le fond', icon: <Icon.play /> },
    { value: 'move', label: 'Déplacer la capture à la souris', icon: <Icon.pointer /> },
    { value: 'static', label: 'Image fixe', icon: <Icon.square /> },
  ];

  return (
    <div className={`app${dragging ? ' is-dragging' : ''}`} data-left={leftOpen} data-right={rightOpen}>
      {leftOpen && (
        <LeftPanel
          active={p.active}
          style={style}
          images={images}
          selectedImage={current.key}
          thumbSrc={sample}
          renderer={thumbRenderer}
          fontEpoch={fontEpoch}
          onActivate={(id) => setP((s) => ({ ...s, active: id }))}
          onScene={(id) => setP((s) => patchStyle(s, (st) => applyScene(st, id, tall)))}
          onSelectImage={setSelectedKey}
          onRemoveImage={removeImage}
          onAddImage={() => fileInput.current?.click()}
          onCollapse={() => setLeftOpen(false)}
        />
      )}

      <main className="canvas" aria-label="Aperçu">
        <div className="canvas-toolbar">
          <div className="toolbar-start">
            {!leftOpen && (
              <button type="button" className="panel-restore" onClick={() => setLeftOpen(true)} aria-label="Afficher le panneau Mise en page">
                <span className="panel-restore-content">
                  <span>Mise en page</span>
                  <Icon.sidebarLeft />
                </span>
              </button>
            )}
            <div className="pill" role="radiogroup" aria-label="Mode de l’aperçu">
              {MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={mode === m.value}
                  aria-label={m.label}
                  data-tip={m.label}
                  className="pill-option"
                  onClick={() => setMode(m.value)}
                  data-testid={`mode-${m.value}`}
                >
                  {m.icon}
                </button>
              ))}
            </div>
          </div>
          <div className="toolbar-end">
            <AgentButton state={p} setState={setP} image={current} openFiles={openFiles} />
            <div className="pill">
              <button
                type="button"
                className="pill-action"
                aria-pressed={p.view === 'feed'}
                aria-label="Aperçu dans le fil"
                data-tip={p.view === 'feed' ? 'Revenir au visuel' : 'Aperçu dans le fil'}
                onClick={() => setP((s) => ({ ...s, view: s.view === 'feed' ? 'visual' : 'feed' }))}
                data-testid="view-feed"
              >
                <Icon.feed />
              </button>
              {p.view === 'feed' && (
                <button
                  type="button"
                  className="pill-action"
                  aria-label={p.feedTheme === 'dark' ? 'Passer le fil en clair' : 'Passer le fil en sombre'}
                  data-tip={p.feedTheme === 'dark' ? 'Fil clair' : 'Fil sombre'}
                  onClick={() => setP((s) => ({ ...s, feedTheme: s.feedTheme === 'dark' ? 'light' : 'dark' }))}
                  data-testid="feed-theme"
                >
                  {p.feedTheme === 'dark' ? <Icon.sun /> : <Icon.moon />}
                </button>
              )}
              <button type="button" className="pill-action" aria-label="Copier l’image" data-tip="Copier l’image" onClick={copyImage} disabled={!!busy} data-testid="copy-image">
                <Icon.copy />
              </button>
            </div>
            {!rightOpen && (
              <button type="button" className="panel-restore" onClick={() => setRightOpen(true)} aria-label="Afficher le panneau Style">
                <span className="panel-restore-content">
                  <span>Style</span>
                  <Icon.sidebarRight />
                </span>
              </button>
            )}
          </div>
        </div>

        <div className={`canvas-frame view-${p.view}`}>
          {p.view === 'visual' ? (
            <Stage
              comp={comp}
              style={style}
              src={src}
              renderer={stageRenderer}
              clock={clock}
              playing={p.animate}
              speed={p.speed}
              fontEpoch={fontEpoch}
              inset={[74, 24, 52, 24]}
              label={`Aperçu du visuel ${label}, ${sizeLabel(format)} pixels`}
              onDrag={
                mode === 'move'
                  ? (dx, dy) => setP((s) => patchStyle(s, (st) => ({ ...st, posX: Math.max(-60, Math.min(60, st.posX + dx)), posY: Math.max(-60, Math.min(60, st.posY + dy)) })))
                  : undefined
              }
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

          {dragging && (
            <div className="drop-veil" aria-hidden="true">
              <span>Lâche pour remplacer la capture</span>
            </div>
          )}

          {p.view === 'visual' && (
            <div className="center-foot">
              <span>
                {shortName(format)} · {sizeLabel(format)}
              </span>
              <span>
                {current.name} · {src.origW}×{src.origH}
                {src.hasAlpha ? ' · transparente' : ''}
                {tall ? ' · format téléphone' : ''}
              </span>
              <span className="center-foot-files">{exportFileNames(format, p.exportType).join(', ')}</span>
            </div>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          data-testid="file-input"
          onChange={(e) => {
            void openFiles(Array.from(e.target.files ?? []), 'add');
            e.target.value = '';
          }}
        />
      </main>

      {rightOpen && (
        <RightPanel
          style={style}
          onStyle={setStyle}
          linked={p.linked}
          onLinked={(v) => setP((s) => setLinked(s, v))}
          speed={p.speed}
          onSpeed={(v) => setP((s) => ({ ...s, speed: Math.max(25, Math.min(300, v)) }))}
          caption={p.caption}
          onCaption={(v) => setP((s) => ({ ...s, caption: v }))}
          exportType={p.exportType}
          onExportType={(v) => setP((s) => ({ ...s, exportType: v }))}
          compensate={p.compensate}
          onCompensate={(v) => setP((s) => ({ ...s, compensate: v }))}
          showCompensate={!!anySplit}
          selected={p.selected}
          onToggleFormat={(id) => setP((s) => ({ ...s, selected: s.selected.includes(id) ? s.selected.filter((x) => x !== id) : [...s.selected, id] }))}
          activeIsSplit={comp.tiles.length > 1}
          busy={busy}
          onExportOne={exportOne}
          onExportZip={exportZip}
          onCopyCaption={copyCaption}
          onCollapse={() => setRightOpen(false)}
        />
      )}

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
