import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { composition, exportFileNames, FORMAT_BY_ID, FORMATS, NETWORK_LABEL, proposeFormats, sizeLabel, type Format, hasSeam } from './core/formats';
import { applyScene, loadPersisted, patchStyle, savePersisted, setLinked, styleFor, type Persisted, type Style } from './core/state';
import { download, renderFormat, renderSlidesPng, scaleComposition, zipFiles, type ExportedFile } from './core/export';
import { emptyHistory, record, redo, undo, type History } from './core/history';
import { describeChange, restoreInto, type Snapshot } from './core/changes';
import { dragOut } from './core/dragOut';
import { SlideStrip, type StripSlide } from './ui/SlideStrip';
import { balance, fitInside, resetGeometry, type Placement } from './core/manipulate';
import { cropGuideFor, guideOnByDefault } from './core/cropGuide';
import { CLIPBOARD_MSG, ClipboardError, clipboardReadGranted, fingerprint, imageFromItems, imageSize, readClipboardImage } from './core/clipboard';
import { firstFile, InputError, loadImageFile } from './core/input';
import { sourceFromDrawable, type SourceImage } from './render/card';
import { Renderer, renderOptsFor, type RenderOpts } from './render/renderer';
import { ASSET_EVENT, bumpFontEpoch } from './render/backgrounds';
import { drawSample } from './render/sample';
import { LeftPanel, shortName, type ImageItem } from './ui/LeftPanel';
import { RightPanel, type BusyKind } from './ui/RightPanel';
import { Stage, type Clock } from './ui/Stage';
import { FeedView } from './ui/FeedView';
import { SceneHandles } from './ui/SceneHandles';
import { randomizeStyle } from './core/random';
import { BG_SLOT, MAX_SLOTS, pruneSlots, resolveSlots, setSlot, slotNumber, slotsByImage } from './core/slots';
import { SlotMenu } from './ui/SlotMenu';
import { EXAMPLE_KEY, planAdd } from './core/addImages';
import { MultiImageHint } from './ui/MultiImageHint';
import './ui/Canvas.css';
import { Icon } from './ui/controls';
import { AgentButton } from './agent/AgentButton';
import { takeHandoff } from './core/handoff';

interface Toast {
  id: number;
  kind: 'info' | 'error' | 'ok';
  text: string;
  action?: { label: string; run: () => void };
}

/** Clipboard images already offered in this tab, kept across reloads so one image is offered once. */
function seenClipboard(): Set<string> {
  const KEY = 'vitrine:clip-seen';
  let initial: string[] = [];
  try {
    initial = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
  } catch {
    /* blocked storage: remember for this page only */
  }
  const set = new Set<string>(Array.isArray(initial) ? initial.filter((x) => typeof x === 'string') : []);
  const add = set.add.bind(set);
  set.add = (v: string) => {
    add(v);
    try {
      sessionStorage.setItem(KEY, JSON.stringify([...set].slice(-20)));
    } catch {
      /* ignore */
    }
    return set;
  };
  return set;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** A field where the browser's own text undo applies (not sliders, checkboxes, buttons). */
function isTextField(el: EventTarget | null): boolean {
  const t = el as HTMLElement | null;
  if (!t || !t.tagName) return false;
  if (t.isContentEditable || t.tagName === 'TEXTAREA') return true;
  if (t.tagName !== 'INPUT') return false;
  return ['text', 'search', 'url', 'email', 'number', 'password', 'tel', ''].includes((t as HTMLInputElement).type);
}

/** Index of the image (tile) of a split post under a point, in pixels of the visual. */
function tileAt(tiles: readonly { x: number; y: number; w: number; h: number }[], x: number, y: number): number {
  let best = 0;
  let bestD = Infinity;
  tiles.forEach((t, i) => {
    const dx = Math.max(t.x - x, 0, x - (t.x + t.w));
    const dy = Math.max(t.y - y, 0, y - (t.y + t.h));
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function App() {
  const [{ state: initial, firstUse }] = useState(loadPersisted);
  // image slots name images of this session only: they start empty
  const [p, setP] = useState<Persisted>(() => ({ ...(firstUse && prefersReducedMotion() ? { ...initial, animate: false } : initial), slots: [] }));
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
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [fontEpoch, setFontEpoch] = useState(0);
  // redraws caused by a background picture loading (for the panels' thumbnails too)
  const assetBumps = useRef(0);
  const busyRef = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const captureCount = useRef(0);
  const clock = useRef<Clock>({ t: 2.4, playing: p.animate });
  const proposedOnce = useRef(!firstUse);
  const placementRef = useRef<Placement | null>(null);
  /** Slot indices in reading order; their count is the number of slots of the visual. */
  const [slotOrder, setSlotOrder] = useState<number[]>([0]);
  const slotCount = slotOrder.length;
  const slotOrderRef = useRef(slotOrder);
  slotOrderRef.current = slotOrder;
  const [slotMenu, setSlotMenu] = useState<{ index: number; at: { x: number; y: number } } | null>(null);
  const slotInput = useRef<HTMLInputElement>(null);
  const slotTarget = useRef(0);
  /** Clipboard images already offered (or copied from here), so each is suggested once. */
  const seenClip = useRef(seenClipboard());
  const ownCopy = useRef<{ w: number; h: number } | null>(null);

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
    // a background picture finished loading: redraw the views
    const onAsset = () => {
      assetBumps.current++;
      setFontEpoch((n) => n + 1);
    };
    window.addEventListener(ASSET_EVENT, onAsset);
    return () => {
      alive = false;
      window.removeEventListener(ASSET_EVENT, onAsset);
    };
  }, []);

  const toast = useCallback((kind: Toast['kind'], text: string, ms = 3800, action?: Toast['action']) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, kind, text, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
    return id;
  }, []);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  // ───── undo / redo: in memory, every output-changing action, bursts merged into one step ─────
  const histRef = useRef<History<Snapshot<ImageItem>>>(emptyHistory());
  const [, setHistTick] = useState(0);
  const setHistory = useCallback((h: History<Snapshot<ImageItem>>) => {
    histRef.current = h;
    setHistTick((n) => n + 1);
  }, []);
  const committed = useRef<Snapshot<ImageItem>>({ p, images, selectedKey });
  const restoring = useRef(false);
  /** Name given by the action itself ("tirage au hasard"…), used for the next recorded change. */
  const labelHint = useRef<string | null>(null);
  /** Pointer gesture in progress: a whole drag (slider, handle, capture) is one step. */
  const gesture = useRef({ id: 0, down: false });
  useEffect(() => {
    const down = () => {
      gesture.current = { id: gesture.current.id + 1, down: true };
    };
    const up = () => {
      gesture.current = { ...gesture.current, down: false };
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);
  useEffect(() => {
    const now: Snapshot<ImageItem> = { p, images, selectedKey };
    const before = committed.current;
    committed.current = now;
    const hint = labelHint.current;
    labelHint.current = null;
    if (restoring.current) {
      restoring.current = false;
      return;
    }
    const ch = describeChange(before, now);
    if (!ch) return;
    // only continuous changes (sliders, drags, typing) merge; a click is always its own step
    const continuous = !hint && (ch.text || (ch.group.startsWith('style:') && ch.group !== 'style:scene'));
    const group = continuous ? ch.group : `${ch.group}#${performance.now()}`;
    setHistory(
      record(histRef.current, before, hint ?? ch.label, {
        group,
        now: performance.now(),
        gesture: gesture.current.down ? gesture.current.id : 0,
        windowMs: ch.text ? 1000 : 400,
        close: ch.close,
      }),
    );
  }, [p, images, selectedKey, setHistory]);

  const travel = useCallback(
    (dir: 'undo' | 'redo') => {
      const r = (dir === 'undo' ? undo : redo)(histRef.current, committed.current);
      if (!r) return;
      restoring.current = true;
      setSlotMenu(null);
      setP((cur) => restoreInto(cur, r.state.p));
      setImages(r.state.images);
      setSelectedKey(r.state.selectedKey);
      setHistory(r.history);
      toast('info', `${dir === 'undo' ? 'Annulé' : 'Rétabli'} : ${r.label}`, 2200);
    },
    [setHistory, toast],
  );
  const travelRef = useRef(travel);
  travelRef.current = travel;
  const canUndo = histRef.current.past.length > 0;
  const canRedo = histRef.current.future.length > 0;

  const current = images.find((i) => i.key === selectedKey) ?? images[0] ?? SAMPLE;
  const src: SourceImage = current.src;
  const format: Format = FORMAT_BY_ID[p.active] ?? FORMATS[0];
  const comp = useMemo(() => composition(format, p.compensate), [format, p.compensate]);
  const style = styleFor(p, p.active);
  /** Image of each slot (Avant / Après, Pile, one capture per slide…): slot 1 is the selected image. */
  const slotKeys = useMemo(() => resolveSlots(images.map((i) => i.key), current.key, p.slots, MAX_SLOTS), [images, current.key, p.slots]);
  const extraOpts = useMemo((): RenderOpts => {
    const byKey = new Map(images.map((i) => [i.key, i.src]));
    const slots = slotKeys.map((k) => byKey.get(k) ?? current.src);
    // named slots ("Fond", "Icône") only show an image put there by hand
    const manual = slotKeys.map((_, i) => !!p.slots[i] && byKey.has(p.slots[i]));
    return { slots, manual };
  }, [images, slotKeys, current.src, p.slots]);
  const tall = src.h / src.w > 1.35;

  const setStyle = useCallback((patch: Partial<Style>) => setP((s) => patchStyle(s, patch)), []);

  /** Name shown in the Images list: the file name, or "Capture 01" for a pasted, unnamed one. */
  const nameFor = useCallback((file: File) => {
    const n = file.name && !/^image\.(png|jpe?g|webp|gif)$/i.test(file.name) ? file.name : '';
    if (n) return n;
    captureCount.current += 1;
    return `Capture ${String(captureCount.current).padStart(2, '0')}`;
  }, []);

  /**
   * Add images: they join the Images list, then fill an empty slot of the visual
   * (one showing the example or a repeat); only when every slot shows its own image
   * does the new one take slot 1 — the old one stays in the list. `target` = the
   * slot the file was dropped on (or picked / pasted from its menu): that slot only.
   */
  const addItems = useCallback(
    (items: ImageItem[], notes: string[] = [], target?: number) => {
      if (!items.length) return;
      const now = committed.current;
      const order = slotOrderRef.current;
      const plan = planAdd({ listKeys: now.images.map((i) => i.key), selectedKey: now.selectedKey, chosen: now.p.slots, order, newKeys: items.map((i) => i.key), target });
      const byKey = new Map([...now.images, ...items].map((i) => [i.key, i]));
      const multi = order.length > 1;
      const num = (index: number) => slotNumber(order, index);
      labelHint.current = items.length > 1 ? 'images ajoutées' : target !== undefined && plan.replaced !== null ? `image ${num(plan.replaced)} remplacée` : 'image ajoutée';
      setImages(plan.listKeys.map((k) => byKey.get(k)!).filter(Boolean));
      setSelectedKey(plan.selectedKey);
      const main = byKey.get(plan.selectedKey)?.src;
      const newMain = plan.selectedKey !== now.selectedKey && !!main;
      const propose = !proposedOnce.current && !!main;
      setP((s) => {
        let out: Persisted = { ...s, slots: plan.chosen };
        if (propose && main) {
          const prop = proposeFormats(main.w, main.h);
          out = { ...out, active: prop.active, selected: prop.selected };
        }
        const st = styleFor(out, out.active);
        if (newMain && main && main.h / main.w > 1.35 && st.frame !== 'none' && st.frame !== 'iphone') out = patchStyle(out, { frame: 'iphone' });
        return out;
      });
      proposedOnce.current = true;
      const undoAction = { label: isMac ? 'Annuler ⌘Z' : 'Annuler', run: () => travelRef.current('undo') };
      if (plan.replaced !== null && target !== undefined) toast('ok', `Image ${num(plan.replaced)} remplacée — l’ancienne reste dans Images.`, 6000, undoAction);
      else if (plan.replaced !== null) toast('ok', `Image ajoutée — elle remplace l’image ${num(plan.replaced)} ici.`, 6500, undoAction);
      else if (items.length > 1) toast('ok', `${items.length} images ajoutées.`, 3200);
      else if (multi && now.images.some((i) => i.key !== EXAMPLE_KEY) && plan.placed[0]?.index != null && plan.placed[0].index !== 0) toast('ok', `Image ajoutée dans l’image ${num(plan.placed[0].index)}.`, 3200);
      notes.forEach((n) => toast('info', n, 5200));
    },
    [toast],
  );

  /** Read files into Images list items; unreadable files get a French error. */
  const loadItems = useCallback(
    async (files: File[]) => {
      const items: ImageItem[] = [];
      const notes: string[] = [];
      for (const file of files) {
        try {
          const r = await loadImageFile(file);
          items.push({ key: `img-${r.src.id}`, src: r.src, name: nameFor(file) });
          notes.push(...r.notes);
        } catch (e) {
          toast('error', e instanceof InputError ? e.message : 'Impossible de lire ce fichier. Essaie une capture en PNG ou en JPG.', 5200);
        }
      }
      return { items, notes };
    },
    [toast, nameFor],
  );

  const openFiles = useCallback(
    // pasted, picked or dropped beside the slots: always added, never a silent replace
    async (files: File[], _mode?: 'replace' | 'add') => {
      const { items, notes } = await loadItems(files);
      addItems(items, notes);
    },
    [loadItems, addItems],
  );

  /** Put files in one slot of the visual (and the following slots when there are several files). */
  const placeFiles = useCallback(
    async (index: number, files: File[]) => {
      setSlotMenu(null);
      if (!files.length) return;
      const { items, notes } = await loadItems(files.slice(0, MAX_SLOTS));
      addItems(items, notes, Math.max(0, index));
    },
    [loadItems, addItems],
  );

  const chooseForSlot = useCallback((index: number, key: string) => {
    setSlotMenu(null);
    if (index <= 0) setSelectedKey(key);
    else setP((s) => ({ ...s, slots: setSlot(s.slots, index, key) }));
  }, []);

  /** "Remplacer" on a row of the Images list: the picked file takes that image's place everywhere. */
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef('');
  const replaceImage = useCallback(
    async (key: string, files: File[]) => {
      const { items, notes } = await loadItems(files.slice(0, 1));
      const it = items[0];
      if (!it) return;
      const old = committed.current.images.find((i) => i.key === key);
      labelHint.current = 'image remplacée';
      setImages((list) => list.map((i) => (i.key === key ? it : i)));
      setSelectedKey((k) => (k === key ? it.key : k));
      setP((s) => ({ ...s, slots: s.slots.map((k) => (k === key ? it.key : k)) }));
      toast('ok', `${old?.name ?? 'Image'} remplacée par ${it.name}.`, 5200, { label: isMac ? 'Annuler ⌘Z' : 'Annuler', run: () => travelRef.current('undo') });
      notes.forEach((n) => toast('info', n, 5200));
    },
    [loadItems, toast],
  );

  const removeImage = useCallback(
    (key: string) => {
      setImages((list) => {
        const rest = list.filter((i) => i.key !== key);
        const out = rest.length ? rest : [SAMPLE];
        if (key === selectedKey) setSelectedKey(out[Math.max(0, list.findIndex((i) => i.key === key) - 1)]?.key ?? out[0].key);
        setP((s) => ({ ...s, slots: pruneSlots(s.slots, out.map((i) => i.key)) }));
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
      void openFiles([file], 'add');
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [openFiles, toast]);

  // Opened from the showcase site's drop zone (?from=site): load the capture dropped there.
  const openFilesRef = useRef(openFiles);
  openFilesRef.current = openFiles;
  useEffect(() => {
    void takeHandoff().then((files) => {
      if (files.length) void openFilesRef.current(files, 'add');
    });
  }, []);

  // "Coller" button: read the clipboard on a click (works in Chrome and Safari with the click as permission)
  const pasteFromClipboard = useCallback(async () => {
    try {
      const file = await readClipboardImage();
      seenClip.current.add(await fingerprint(file));
      await openFiles([file], 'add');
    } catch (e) {
      toast('error', e instanceof ClipboardError ? e.message : CLIPBOARD_MSG.denied, 5200);
    }
  }, [openFiles, toast]);

  const pasteInSlot = useCallback(
    async (index: number) => {
      setSlotMenu(null);
      try {
        const file = await readClipboardImage();
        seenClip.current.add(await fingerprint(file));
        await placeFiles(index, [file]);
      } catch (e) {
        toast('error', e instanceof ClipboardError ? e.message : CLIPBOARD_MSG.denied, 5200);
      }
    },
    [placeFiles, toast],
  );

  // On load and each time the page comes back: if reading the clipboard is already allowed
  // and it holds a new image, offer it (never read silently, never more than once per image).
  useEffect(() => {
    let alive = true;
    let running = false;
    const check = async () => {
      if (running || document.visibilityState !== 'visible' || !document.hasFocus()) return;
      running = true;
      try {
        if (!(await clipboardReadGranted())) return;
        const file = await imageFromItems(await navigator.clipboard.read());
        if (!file || !alive) return;
        const fp = await fingerprint(file);
        if (seenClip.current.has(fp)) return;
        seenClip.current.add(fp);
        const own = ownCopy.current;
        if (own) {
          const sz = await imageSize(file);
          if (sz && sz.w === own.w && sz.h === own.h) return; // the visual copied from here
        }
        const id = toast('info', 'Une image est dans ton presse-papier. L’utiliser ?', 9000, {
          label: 'Utiliser',
          run: () => {
            dismiss(id);
            void openFiles([file], 'add');
          },
        });
      } catch {
        /* nothing readable: stay quiet */
      } finally {
        running = false;
      }
    };
    const t = setTimeout(check, 400);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      alive = false;
      clearTimeout(t);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [openFiles, toast, dismiss]);

  // drag and drop anywhere on the page
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !dragOut.active && !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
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
      // dropped on one screenshot of the visual: the stage already gave it to that slot
      if ((e as DragEvent & { vitrineSlot?: boolean }).vitrineSlot) return;
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) void openFiles(files, 'add');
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

  /**
   * The active format's images come from ONE frozen render: every copy, drag-out
   * and export of it uses the same moment of the animated background (the frame
   * on screen when the first one is asked), so the slides of a split post line
   * up. Any change of the visual makes a new one.
   */
  // a picture loading for a thumbnail does not change a visual that has no picture background
  const visualEpoch = fontEpoch - (style.bg === 'picture' ? 0 : assetBumps.current);
  const slideVersion = useMemo(() => ({}), [format, style, src, p.compensate, p.exportScale, extraOpts, visualEpoch]);
  const slideCache = useRef<{ v: object; t: number; files: Promise<(ExportedFile & { w: number; h: number })[]> } | null>(null);
  const frozenSlides = useCallback(() => {
    const c = slideCache.current;
    if (c && c.v === slideVersion) return c;
    const t = clock.current.t;
    const entry = { v: slideVersion, t, files: renderSlidesPng(exportRenderer, format, style, src, t, p.compensate, p.exportScale, extraOpts) };
    slideCache.current = entry;
    entry.files.catch(() => {
      if (slideCache.current === entry) slideCache.current = null;
    });
    return entry;
  }, [slideVersion, exportRenderer, format, style, src, p.compensate, p.exportScale, extraOpts]);

  const renderFiles = useCallback(
    async (f: Format): Promise<ExportedFile[]> => {
      // let the button show its busy state before the heavy work
      await new Promise((r) => setTimeout(r, 16));
      // the active format: the very images copied and dragged out (same frozen moment)
      if (f.id === format.id) {
        const frozen = frozenSlides();
        if (p.exportType === 'png') return (await frozen.files).map(({ name, blob }) => ({ name, blob }));
        return renderFormat(exportRenderer, f, styleFor(p, f.id), src, frozen.t, p.compensate, p.exportType, p.exportScale, extraOpts);
      }
      return renderFormat(exportRenderer, f, styleFor(p, f.id), src, frozenSlides().t, p.compensate, p.exportType, p.exportScale, extraOpts);
    },
    [exportRenderer, src, p, extraOpts, format.id, frozenSlides],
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

  /**
   * Split posts: the clipboard holds one image at a time, so copy goes image 1, 2, 3… in turn,
   * shown as steps (copied ✓, next one highlighted). Any change of the visual starts over.
   */
  const [copyNext, setCopyNext] = useState(0);
  const [copied, setCopied] = useState<boolean[]>([]);
  const slideCount = comp.tiles.length;
  useEffect(() => {
    setCopyNext(0);
    setCopied([]);
  }, [slideVersion]);
  const nextSlide = slideCount > 1 ? copyNext % slideCount : 0;
  const allCopied = slideCount > 1 && Array.from({ length: slideCount }, (_, i) => !!copied[i]).every(Boolean);

  /** Copy one exported image (the next one of a split post by default): the same pixels as the downloaded PNG. */
  const copyImage = useCallback(
    (index?: number) =>
      guarded('copy', async () => {
        if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
          toast('error', 'Ce navigateur ne sait pas copier une image. Utilise « Exporter ».');
          return;
        }
        const n = comp.tiles.length;
        const i = n > 1 ? Math.max(0, Math.min(n - 1, index ?? nextSlide)) : 0;
        const big = scaleComposition(comp, p.exportScale);
        const tile = n > 1 ? big.tiles[i] : { w: big.W, h: big.H };
        // the write starts at once, inside the click (Safari needs that); the PNG follows as a promise
        const blob = frozenSlides().files.then((files) => files[i].blob);
        ownCopy.current = { w: tile.w, h: tile.h };
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        } catch {
          toast('error', 'Copie refusée par le navigateur. Utilise « Exporter ».');
          return;
        }
        if (n > 1) {
          const done = Array.from({ length: n }, (_, j) => j === i || !!copied[j]);
          setCopied(done);
          // next: the first one not copied yet after this one, else simply the following one
          const after = Array.from({ length: n }, (_, j) => (i + 1 + j) % n).find((j) => !done[j]);
          setCopyNext(after ?? (i + 1) % n);
          if (done.every(Boolean)) toast('ok', 'Toutes les images sont copiées ✓ — colle-les dans l’ordre.', 5200);
          else toast('ok', `Image ${i + 1} sur ${n} copiée — colle-la dans ton post, puis copie l’image ${(after ?? (i + 1) % n) + 1}.`, 5200);
        } else toast('ok', 'Image copiée : colle-la où tu veux.');
      }),
    [guarded, comp, toast, p.exportScale, nextSlide, frozenSlides, copied],
  );

  // Split posts: each image exported on its own, as thumbnails to drag out of the page
  const [strip, setStrip] = useState<StripSlide[]>([]);
  const showStrip = p.view === 'visual' && slideCount > 1;
  useEffect(() => {
    if (!showStrip) {
      setStrip([]);
      return;
    }
    let alive = true;
    let made: StripSlide[] = [];
    const id = setTimeout(async () => {
      try {
        const files = await frozenSlides().files;
        if (!alive) return;
        made = files.map((f) => ({ name: f.name, w: f.w, h: f.h, url: URL.createObjectURL(f.blob), file: new File([f.blob], f.name, { type: 'image/png' }) }));
        setStrip(made);
      } catch (e) {
        console.error(e);
      }
    }, 350);
    return () => {
      alive = false;
      clearTimeout(id);
      // the thumbnails stay on screen until the next ones are ready; free them a bit later
      const old = made;
      if (old.length) setTimeout(() => old.forEach((sl) => URL.revokeObjectURL(sl.url)), 4000);
    };
  }, [showStrip, frozenSlides]);

  const copyCaption = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(p.caption);
      return true;
    } catch {
      toast('error', 'Copie impossible : sélectionne le texte et fais ⌘C.');
      return false;
    }
  }, [p.caption, toast]);

  // ⌘⇧E: export the visual; ⌘⇧S: export every chosen format as a ZIP; ⌘C (nothing selected): copy the image
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      // ⌘Z / ⇧⌘Z (Ctrl elsewhere; Ctrl+Y too): undo / redo, except in text fields where the browser undoes the typing
      if (!e.altKey && (k === 'z' || (k === 'y' && e.ctrlKey && !e.metaKey))) {
        if (isTextField(e.target)) return;
        e.preventDefault();
        travel(k === 'y' || e.shiftKey ? 'redo' : 'undo');
        return;
      }
      if (!e.shiftKey && !e.altKey && k === 'c') {
        const t = e.target as HTMLElement | null;
        const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
        if (typing || (window.getSelection()?.toString() ?? '') !== '') return;
        e.preventDefault();
        void copyImage();
        return;
      }
      if (!e.shiftKey) return;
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
  }, [exportOne, exportZip, copyImage, travel, p.selected.length]);

  const network = format.network === 'web' ? 'x' : format.network;
  const label = `${NETWORK_LABEL[format.network]} · ${format.name}`;
  const anySplit = hasSeam(format) || p.selected.some((id) => FORMAT_BY_ID[id] && hasSeam(FORMAT_BY_ID[id]));
  const mode: 'play' | 'static' = p.animate ? 'play' : 'static';
  const setMode = (m: typeof mode) => setP((s) => ({ ...s, animate: m === 'play' }));
  const MODES: { value: typeof mode; label: string; icon: ReactNode }[] = [
    { value: 'play', label: 'Animer le fond', icon: <Icon.play /> },
    { value: 'static', label: 'Image fixe', icon: <Icon.square /> },
  ];
  const resetPlacement = useCallback(() => {
    labelHint.current = 'placement par défaut';
    setP((s) => patchStyle(s, (st) => ({ ...st, ...resetGeometry(st) })));
  }, []);
  const autoBalance = useCallback(() => {
    const pl = placementRef.current;
    if (!pl) return;
    labelHint.current = 'équilibrer les marges';
    setP((s) => patchStyle(s, (st) => ({ ...st, ...balance(pl, st) })));
  }, []);

  // ───── crop guide: the part of the visual the network really shows (X crops its previews) ─────
  const cropGuide = useMemo(() => cropGuideFor(format, comp), [format, comp]);
  const [guidePrefs, setGuidePrefs] = useState<Record<string, boolean>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('vitrine:crop-guide') ?? '{}');
      return v && typeof v === 'object' ? v : {};
    } catch {
      return {};
    }
  });
  const guideOn = !!cropGuide && (guidePrefs[format.network] ?? guideOnByDefault(format));
  const activeGuide = guideOn ? cropGuide : null;
  const toggleGuide = useCallback(() => {
    setGuidePrefs((g) => {
      const next = { ...g, [format.network]: !(g[format.network] ?? guideOnByDefault(format)) };
      try {
        localStorage.setItem('vitrine:crop-guide', JSON.stringify(next));
      } catch {
        /* not remembered */
      }
      return next;
    });
  }, [format]);
  // Auto-fit: when the format, scene or image changes (or the guide is turned on), keep the capture
  // inside the shown part. Its own undo step, so ⌘Z gives the old placement back; dragging stays free.
  useEffect(() => {
    if (!activeGuide || p.view !== 'visual') return;
    const env = activeGuide.envelope;
    const id = setTimeout(() => {
      const pl = placementRef.current;
      if (!pl) return;
      const fit = fitInside(pl, style, env, Math.min(env.w, env.h) * 0.03);
      if (!fit) return;
      labelHint.current = `ajusté à la ${activeGuide.label.toLowerCase()}`;
      setP((s) => patchStyle(s, fit));
    }, 140);
    return () => clearTimeout(id);
    // style is read when the timer fires; only these changes start a fit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGuide, format.id, style.scene, style.layout, current.key, p.view]);

  return (
    <div className={`app${dragging ? ' is-dragging' : ''}`} data-left={leftOpen} data-right={rightOpen} data-strip={showStrip}>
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
          onReplaceImage={(key) => {
            replaceTarget.current = key;
            replaceInput.current?.click();
          }}
          onPasteImage={pasteFromClipboard}
          slotOf={slotCount > 1 ? slotsByImage(slotOrder.map((i) => slotKeys[i] ?? current.key)) : undefined}
          onRandom={() => {
            labelHint.current = 'tirage au hasard';
            setP((s) => patchStyle(s, (st) => randomizeStyle(st, tall)));
          }}
          onCollapse={() => setLeftOpen(false)}
        />
      )}

      <main
        className="canvas"
        aria-label="Aperçu"
        // narrow screens: the canvas is as tall as the visual needs (see Canvas.css)
        style={{ '--visual-ratio': comp.H / comp.W, '--canvas-extra': showStrip ? '126px' : '0px' } as CSSProperties}
      >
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
            <div className="pill" role="group" aria-label="Historique">
              <button
                type="button"
                className="pill-action history-action"
                aria-label="Annuler"
                aria-keyshortcuts={isMac ? 'Meta+Z' : 'Control+Z'}
                data-tip={isMac ? 'Annuler ⌘Z' : 'Annuler Ctrl+Z'}
                onClick={() => travel('undo')}
                disabled={!canUndo}
                data-testid="undo"
              >
                <Icon.undo />
              </button>
              <button
                type="button"
                className="pill-action history-action"
                aria-label="Rétablir"
                aria-keyshortcuts={isMac ? 'Shift+Meta+Z' : 'Shift+Control+Z'}
                data-tip={isMac ? 'Rétablir ⇧⌘Z' : 'Rétablir Ctrl+Maj+Z'}
                onClick={() => travel('redo')}
                disabled={!canRedo}
                data-testid="redo"
              >
                <Icon.redo />
              </button>
            </div>
            {cropGuide && p.view === 'visual' && (
              <div className="pill">
                <button
                  type="button"
                  className="pill-action crop-guide-toggle"
                  aria-pressed={guideOn}
                  aria-label={cropGuide.label}
                  data-tip={guideOn ? `${cropGuide.network} recadre l’aperçu : la capture reste dans la zone claire` : 'Montrer ce que ' + cropGuide.network + ' recadre'}
                  onClick={toggleGuide}
                  data-testid="crop-guide-toggle"
                >
                  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5.5 2.5v11a1 1 0 0 0 1 1h11" />
                    <path d="M2.5 5.5h11a1 1 0 0 1 1 1v11" />
                  </svg>
                  <span className="crop-guide-text">{cropGuide.label}</span>
                </button>
              </div>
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
              <button
                type="button"
                className="pill-action"
                aria-label={slideCount > 1 ? `Copier l’image ${nextSlide + 1} sur ${slideCount}` : 'Copier l’image'}
                data-tip={slideCount > 1 ? (allCopied ? 'Toutes copiées ✓' : `Copier l’image ${nextSlide + 1}`) : 'Copier l’image'}
                onClick={() => void copyImage()}
                disabled={!!busy}
                data-testid="copy-image"
                data-next={slideCount > 1 ? nextSlide + 1 : undefined}
              >
                <Icon.copy />
                {slideCount > 1 && (
                  <span className={`pill-count${allCopied ? ' is-done' : ''}`} aria-hidden="true">
                    {allCopied ? '✓' : nextSlide + 1}
                  </span>
                )}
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
              inset={[74, 24, showStrip ? 178 : 52, 24]}
              label={`Aperçu du visuel ${label}, ${sizeLabel(format)} pixels`}
              renderOpts={extraOpts}
              onStyle={setStyle}
              onReset={resetPlacement}
              placementRef={placementRef}
              onSlotFiles={(i, files) => void placeFiles(i, files)}
              onSlotClick={(index, at) => setSlotMenu({ index, at })}
              onSlotOrder={(o) => setSlotOrder((prev) => (prev.join() === o.join() ? prev : o))}
              onSlideCopy={slideCount > 1 ? (i) => void copyImage(i) : undefined}
              copiedSlides={slideCount > 1 ? copied : undefined}
              overlay={(g) => (
                <>
                  <SceneHandles {...g} style={style} src={src} onStyle={setStyle} opts={{ ...renderOptsFor(comp), ...extraOpts }} />
                  {slotMenu && (
                    <SlotMenu
                      index={slotMenu.index}
                      count={slotCount}
                      number={slotNumber(slotOrder, slotMenu.index)}
                      at={slotMenu.at}
                      box={{ w: g.dispW, h: g.dispH }}
                      images={images}
                      currentKey={slotKeys[slotMenu.index] ?? current.key}
                      onPickFile={() => {
                        slotTarget.current = slotMenu.index;
                        setSlotMenu(null);
                        slotInput.current?.click();
                      }}
                      onPaste={() => void pasteInSlot(slotMenu.index)}
                      onCopy={() => {
                        const i = tileAt(comp.tiles, (slotMenu.at.x * g.visualW) / g.dispW, (slotMenu.at.y * g.visualH) / g.dispH);
                        setSlotMenu(null);
                        void copyImage(i);
                      }}
                      onChoose={(key) => chooseForSlot(slotMenu.index, key)}
                      onClose={() => setSlotMenu(null)}
                    />
                  )}
                </>
              )}
              safe={activeGuide ? undefined : (format as Format & { safe?: { top: number; bottom: number } }).safe}
              cropGuide={activeGuide}
            />
          ) : (
            <FeedView
              opts={extraOpts}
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

          {showStrip && <SlideStrip slides={strip} network={NETWORK_LABEL[format.network]} onCopy={(i) => void copyImage(i)} copied={copied} next={nextSlide} busy={busy === 'copy'} />}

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
          ref={slotInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          data-testid="slot-file-input"
          onChange={(e) => {
            void placeFiles(slotTarget.current, Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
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
        <input
          ref={replaceInput}
          type="file"
          accept="image/*"
          hidden
          data-testid="replace-file-input"
          onChange={(e) => {
            void replaceImage(replaceTarget.current, Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
        {p.view === 'visual' && slotCount === 1 && images.filter((i) => i.key !== EXAMPLE_KEY).length >= 2 && (
          <MultiImageHint
            count={images.filter((i) => i.key !== EXAMPLE_KEY).length}
            onScene={(id) => setP((s) => patchStyle(s, (st) => applyScene(st, id, tall)))}
          />
        )}
        <a className="about-link" href="../" data-testid="about-link">
          À propos
        </a>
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
          exportScale={p.exportScale}
          onExportScale={(v) => setP((s) => ({ ...s, exportScale: v }))}
          onBalance={autoBalance}
          hasOwnBackdrop={!!p.slots[BG_SLOT] && images.some((i) => i.key === p.slots[BG_SLOT])}
          onClearBackdrop={() => setP((s) => ({ ...s, slots: setSlot(s.slots, BG_SLOT, '') }))}
          onPickBackdrop={() => {
            slotTarget.current = BG_SLOT;
            slotInput.current?.click();
          }}
          thumbSrc={src}
          fontEpoch={fontEpoch}
          slides={comp.tiles.length}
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

      {dragging && (
        <div className="drop-veil" aria-hidden="true">
          <span>Lâche ton image ici</span>
        </div>
      )}

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}${t.action ? ' has-action' : ''}`} data-testid={`toast-${t.kind}`}>
            <span>{t.text}</span>
            {t.action && (
              <>
                <button type="button" className="toast-action" onClick={t.action.run} data-testid="toast-action">
                  {t.action.label}
                </button>
                <button type="button" className="toast-close" aria-label="Ignorer" onClick={() => dismiss(t.id)}>
                  <Icon.close />
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
