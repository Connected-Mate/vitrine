/**
 * Vitrine's agent tools: one definition per tool (English name, French description,
 * JSON schema, handler). The same list feeds WebMCP (document.modelContext) and the
 * plain `window.vitrine` API, so both always behave the same way.
 *
 * Handlers never touch React: they talk to an `AgentHost`, which the app provides.
 */
import { composition, FORMAT_BY_ID, isGrid, FORMATS, NETWORK_LABEL, sizeLabel, type Format } from '../core/formats';
import { applyScene, BG_IDS, SCENES, styleFor, patchStyle, type ExportType, type Persisted, type Style } from '../core/state';
import { CAPTION_LIMITS, captionStatus, type CaptionNetwork } from '../core/caption';
import { truncateLinkedIn, truncateX } from '../feed/caption';
import { backgrounds, getBackground } from '../scenes';
import { BG_FAMILIES, findVariant, variantPatch } from '../core/bgFamilies';
import { ToolError, validate, type JsonSchema } from './validate';

export interface RenderedFile {
  name: string;
  blob: Blob;
  width: number;
  height: number;
}

export interface ImageInfo {
  name: string;
  width: number;
  height: number;
  /** True while the built-in example is shown (no screenshot loaded yet). */
  isSample: boolean;
}

/** What the tools need from the app. */
export interface AgentHost {
  /** Latest state, including changes made by tools a moment ago. */
  getState(): Persisted;
  setState(fn: (p: Persisted) => Persisted): void;
  getImage(): ImageInfo;
  /** Load a picture as the current screenshot (same path as a drop or paste). */
  loadImage(file: File): Promise<{ width: number; height: number; notes: string[] }>;
  /** Render one format at its exact size (one file per image for splits). maxWidth scales down a preview copy. */
  renderFormat(format: Format, style: Style, compensate: boolean, type: ExportType, maxWidth?: number): Promise<RenderedFile[]>;
  download(blob: Blob, name: string): void;
  zip(files: RenderedFile[], extraText?: { name: string; text: string }): Promise<Blob>;
  /** Network access for load_image({url}); injectable for tests. */
  fetch?: typeof fetch;
}

export interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema & { type: 'object' };
  readOnly?: boolean;
  run(host: AgentHost, input: Record<string, unknown>): Promise<unknown>;
}

const MAX_IMAGE_BYTES = 80 * 1024 * 1024;
const FORMAT_IDS = FORMATS.map((f) => f.id);
const SCENE_IDS = SCENES.map((s) => s.id);
/** Networks that have at least one format (follows formats.ts as it grows). */
const NETWORKS = Array.from(new Set(FORMATS.map((f) => f.network as string)));
const FRAMES = ['none', 'macos', 'browser', 'iphone'] as const;
const TEXT_POS = ['auto', 'left', 'top', 'bottom'] as const;

/* ───────── helpers ───────── */

function formatInfo(f: Format) {
  const comp = composition(f, true);
  // optional fields some formats carry (carousel kind, interface safe zones)
  const extra = f as Format & { splitKind?: string; safe?: { top: number; bottom: number } };
  return {
    id: f.id,
    network: f.network,
    network_label: NETWORK_LABEL[f.network],
    name: f.name,
    width: f.w,
    height: f.h,
    images: comp.tiles.length,
    size_label: sizeLabel(f),
    // each exported image in post order: its size, and where it sits in the whole visual
    ...(comp.tiles.length > 1
      ? {
          visual: { width: comp.W, height: comp.H },
          image_boxes: comp.tiles.map((t) => ({ x: t.x, y: t.y, width: t.w, height: t.h })),
          ...(isGrid(f) ? { layout: f.split === 3 ? 'grid: 1 tall image left, 2 stacked right (as X shows 3 images)' : 'grid: 2×2, row by row (as X shows 4 images)' } : {}),
        }
      : {}),
    caption_limit: (CAPTION_LIMITS as Record<string, number>)[f.network] ?? null,
    ...(extra.splitKind ? { split_kind: extra.splitKind } : {}),
    ...(extra.safe ? { safe_zone: extra.safe } : {}),
  };
}

/** Style with English, self-explanatory keys (what get_state returns and set_style takes). */
function publicStyle(s: Style) {
  return {
    scene: s.scene,
    tilt_x: s.rotX,
    tilt_y: s.rotY,
    tilt_z: s.rotZ,
    zoom: s.zoom,
    position_x: s.posX,
    position_y: s.posY,
    fit: s.fit,
    shadow: s.shadow,
    radius: s.radius,
    frame: s.frame,
    background: s.bg,
    palette: s.palette,
    intensity: s.intensity,
    grain: s.grain,
    text_visible: s.textOn,
    text_position: s.textPos,
    headline: s.headline,
    subline: s.subline,
    badge: s.badge,
  };
}

const STYLE_KEYS: Record<string, keyof Style> = {
  tilt_x: 'rotX',
  tilt_y: 'rotY',
  tilt_z: 'rotZ',
  zoom: 'zoom',
  position_x: 'posX',
  position_y: 'posY',
  fit: 'fit',
  shadow: 'shadow',
  radius: 'radius',
  frame: 'frame',
  background: 'bg',
  palette: 'palette',
  intensity: 'intensity',
  grain: 'grain',
  text_visible: 'textOn',
  text_position: 'textPos',
};

function snapshot(host: AgentHost) {
  const p = host.getState();
  const f = FORMAT_BY_ID[p.active] ?? FORMATS[0];
  const img = host.getImage();
  return {
    format: formatInfo(f),
    selected_formats: p.selected,
    style: publicStyle(styleFor(p, f.id)),
    styles_linked: p.linked,
    caption: p.caption,
    export_type: p.exportType,
    split_gap_compensation: p.compensate,
    image: { ...img, tall: img.height / img.width > 1.35 },
  };
}

function getFormat(id: unknown): Format {
  const f = typeof id === 'string' ? FORMAT_BY_ID[id] : undefined;
  if (!f) throw new ToolError(`format « ${String(id)} » inconnu (voir list_formats)`, `unknown format "${String(id)}" (see list_formats)`, 'unknown_format');
  return f;
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(bin)}`;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(clean)) throw new ToolError('base64 invalide', 'invalid base64');
  let bin: string;
  try {
    bin = atob(clean.replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    throw new ToolError('base64 invalide', 'invalid base64');
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const IMAGE_MIME = /^image\/(png|jpe?g|webp|gif|avif|bmp)$/i;

/** Turn the load_image input (data URL, base64 or https URL) into a File. */
export async function fileFromInput(host: AgentHost, input: { data_url?: string; base64?: string; mime_type?: string; url?: string; name?: string }): Promise<File> {
  const given = ['data_url', 'base64', 'url'].filter((k) => input[k as keyof typeof input] !== undefined);
  if (given.length !== 1)
    throw new ToolError('donne exactement une source : data_url, base64 ou url', 'give exactly one source: data_url, base64 or url');
  const name = input.name?.trim() || 'capture-agent';
  let bytes: Uint8Array;
  let type: string;
  if (input.data_url !== undefined) {
    const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(input.data_url);
    if (!m) throw new ToolError('data_url invalide (attendu : data:image/png;base64,…)', 'invalid data_url (expected data:image/png;base64,…)');
    type = m[1];
    bytes = m[2] ? base64ToBytes(m[3]) : new TextEncoder().encode(decodeURIComponent(m[3]));
  } else if (input.base64 !== undefined) {
    type = input.mime_type ?? 'image/png';
    bytes = base64ToBytes(input.base64);
  } else {
    let url: URL;
    try {
      url = new URL(input.url!);
    } catch {
      throw new ToolError('url invalide', 'invalid url');
    }
    if (url.protocol !== 'https:') throw new ToolError('seules les adresses https:// sont acceptées', 'only https:// URLs are accepted');
    const doFetch = host.fetch ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
    if (!doFetch) throw new ToolError('téléchargement impossible ici', 'fetch is not available here');
    let res: Response;
    try {
      res = await doFetch(url.href, { mode: 'cors', credentials: 'omit' });
    } catch {
      throw new ToolError(
        'image injoignable : le site ne l’autorise sans doute pas (CORS). Envoie plutôt l’image en data_url ou base64',
        'image unreachable, probably blocked by CORS. Send it as data_url or base64 instead',
        'fetch_failed',
      );
    }
    if (!res.ok) throw new ToolError(`le serveur a répondu ${res.status}`, `server answered ${res.status}`, 'fetch_failed');
    const blob = await res.blob();
    type = blob.type || 'image/png';
    bytes = new Uint8Array(await blob.arrayBuffer());
  }
  if (type === 'image/svg+xml') throw new ToolError('les SVG ne sont pas acceptés : envoie un PNG, JPG ou WebP', 'SVG is not accepted: send PNG, JPG or WebP');
  if (!IMAGE_MIME.test(type)) throw new ToolError(`type « ${type} » non pris en charge : PNG, JPG ou WebP`, `type "${type}" not supported: PNG, JPG or WebP`);
  if (!bytes.length) throw new ToolError('image vide', 'empty image');
  if (bytes.length > MAX_IMAGE_BYTES) throw new ToolError('image trop lourde (plus de 80 Mo)', 'image too large (over 80 MB)');
  const ext = type.split('/')[1].replace('jpeg', 'jpg');
  const fileName = /\.[a-z0-9]{2,5}$/i.test(name) ? name : `${name}.${ext}`;
  return new File([bytes as BlobPart], fileName, { type });
}

function captionReport(text: string) {
  const nets: CaptionNetwork[] = ['x', 'linkedin', 'instagram'];
  const out: Record<string, unknown> = {};
  for (const n of nets) {
    const st = captionStatus(text, n);
    const visible =
      n === 'x' ? truncateX(text).visible : n === 'linkedin' ? truncateLinkedIn(text, 'mobile').visible : Array.from(text).slice(0, 125).join('');
    out[n] = {
      limit: st.limit,
      count: st.count,
      remaining: st.remaining,
      over: st.over,
      counting: n === 'x' ? 'liens = 23, emoji et CJK = 2 / links = 23, emoji and CJK = 2' : 'caractères / characters',
      shown_before_more: n === 'x' ? null : visible.length < text.length ? visible : null,
      advice:
        n === 'x'
          ? 'Vise ≤ 240 pour laisser de la place aux citations. / Aim for <= 240 to leave room for quotes.'
          : n === 'linkedin'
            ? 'Les ~120 premiers caractères (mobile) sont visibles avant « voir plus » : mets l’accroche au début. / About the first 120 characters show before "see more" on mobile: hook first.'
            : 'Environ 125 caractères visibles avant « plus ». / About 125 characters show before "more".',
    };
  }
  return out;
}

/* ───────── schemas ───────── */

const pct = (description: string): JsonSchema => ({ type: 'number', minimum: 0, maximum: 100, description });
const STYLE_SCHEMA: Record<string, JsonSchema> = {
  tilt_x: { type: 'number', minimum: -60, maximum: 60, description: 'Inclinaison avant/arrière en degrés (-60…60).' },
  tilt_y: { type: 'number', minimum: -60, maximum: 60, description: 'Inclinaison gauche/droite en degrés (-60…60).' },
  tilt_z: { type: 'number', minimum: -45, maximum: 45, description: 'Rotation dans le plan en degrés (-45…45).' },
  zoom: { type: 'number', minimum: 30, maximum: 400, description: 'Taille de la capture en % (30…400, 100 = cadrée).' },
  position_x: { type: 'number', minimum: -100, maximum: 100, description: 'Décalage horizontal (-100 gauche … 100 droite).' },
  position_y: { type: 'number', minimum: -100, maximum: 100, description: 'Décalage vertical (-100 haut … 100 bas).' },
  fit: { type: 'string', enum: ['fit', 'fill'], description: 'fit = capture entière, fill = remplit le cadre.' },
  shadow: pct('Ombre portée, 0…100.'),
  radius: { type: 'number', minimum: 0, maximum: 80, description: 'Arrondi des coins en px (0…80).' },
  frame: { type: 'string', enum: FRAMES, description: 'Cadre autour de la capture : none, macos (fenêtre), browser (navigateur), iphone.' },
  background: { type: 'string', enum: BG_IDS, description: 'Fond animé (voir list_scenes.backgrounds).' },
  palette: { type: 'string', maxLength: 60, description: 'Nom d’une palette du fond ("" = palette par défaut ; voir list_scenes).' },
  intensity: pct('Force de l’effet de fond, 0…100.'),
  grain: pct('Grain photo, 0…100.'),
  text_visible: { type: 'boolean', description: 'Afficher le titre et le sous-titre dans le visuel.' },
  text_position: { type: 'string', enum: TEXT_POS, description: 'Place du texte : auto, left, top, bottom.' },
};

const obj = (properties: Record<string, JsonSchema>, required: string[] = []): JsonSchema & { type: 'object' } => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

/* ───────── tools ───────── */

export const TOOLS: ToolDef[] = [
  {
    name: 'list_formats',
    title: 'Lister les formats',
    description:
      'Liste les formats de Vitrine (X, LinkedIn, Instagram, etc.) : id, réseau, taille en pixels, nombre d’images (les « découpes » X donnent plusieurs images qui forment un seul visuel dans le fil). À appeler en premier.',
    inputSchema: obj({ network: { type: 'string', enum: NETWORKS, description: 'Filtrer par réseau (facultatif).' } }),
    readOnly: true,
    async run(_host, input) {
      const { network } = validate<{ network?: string }>(input, this.inputSchema);
      return { formats: FORMATS.filter((f) => !network || f.network === network).map(formatInfo) };
    },
  },
  {
    name: 'list_scenes',
    title: 'Lister les scènes',
    description:
      'Liste les scènes (préréglages complets : inclinaison, cadre, fond, ombre) et les fonds avec leurs palettes. Une scène est le moyen le plus rapide d’obtenir un beau rendu ; set_style affine ensuite.',
    inputSchema: obj({}),
    readOnly: true,
    async run(_host, input) {
      validate(input, this.inputSchema);
      return {
        scenes: SCENES.map((s) => ({ id: s.id, name: s.name, description: s.title, background: s.preset.bg, frame: s.preset.frame, shows_text: !!s.preset.textOn })),
        backgrounds: backgrounds.map((b) => ({ id: b.id, name: b.name, animated: b.animated, palettes: b.palettes.map((p) => p.name) })),
        frames: FRAMES,
      };
    },
  },
  {
    name: 'load_image',
    title: 'Charger une capture',
    description:
      'Charge la capture d’écran à mettre en valeur. Une seule source : data_url (data:image/png;base64,…), base64 (+ mime_type) ou url https (le site doit autoriser CORS). PNG, JPG ou WebP, 80 Mo max. Au premier chargement, Vitrine propose des formats adaptés à la forme de l’image.',
    inputSchema: obj({
      data_url: { type: 'string', description: 'Image en data URL.' },
      base64: { type: 'string', description: 'Image en base64 brut.' },
      mime_type: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp'], description: 'Type de l’image base64 (défaut image/png).' },
      url: { type: 'string', maxLength: 2048, description: 'Adresse https de l’image (CORS requis).' },
      name: { type: 'string', maxLength: 120, description: 'Nom affiché dans la liste des images.' },
    }),
    async run(host, input) {
      const v = validate<{ data_url?: string; base64?: string; mime_type?: string; url?: string; name?: string }>(input, this.inputSchema);
      const file = await fileFromInput(host, v);
      const r = await host.loadImage(file);
      return { ok: true, image: { name: file.name, width: r.width, height: r.height }, notes: r.notes, state: snapshot(host) };
    },
  },
  {
    name: 'set_format',
    title: 'Choisir le format',
    description: 'Rend un format actif (celui que l’aperçu montre et que render produit) et l’ajoute aux formats à exporter.',
    inputSchema: obj(
      {
        format: { type: 'string', enum: FORMAT_IDS, description: 'Id du format (voir list_formats).' },
        select_only: { type: 'boolean', description: 'true = ce format devient le seul à exporter.' },
      },
      ['format'],
    ),
    async run(host, input) {
      const v = validate<{ format: string; select_only?: boolean }>(input, this.inputSchema);
      const f = getFormat(v.format);
      host.setState((p) => ({ ...p, active: f.id, selected: v.select_only ? [f.id] : p.selected.includes(f.id) ? p.selected : [...p.selected, f.id] }));
      return { ok: true, state: snapshot(host) };
    },
  },
  {
    name: 'set_scene',
    title: 'Appliquer une scène',
    description: 'Applique une scène (préréglage complet) en gardant les textes. Une capture haute garde un cadre iPhone.',
    inputSchema: obj({ scene: { type: 'string', enum: SCENE_IDS, description: 'Id de la scène (voir list_scenes).' } }, ['scene']),
    async run(host, input) {
      const v = validate<{ scene: string }>(input, this.inputSchema);
      const img = host.getImage();
      const tall = img.height / img.width > 1.35;
      host.setState((p) => patchStyle(p, (st) => applyScene(st, v.scene, tall)));
      return { ok: true, state: snapshot(host) };
    },
  },
  {
    name: 'list_backgrounds',
    title: 'Lister les fonds',
    description:
      'Liste les familles de fonds (Unis, Dégradés, Fonds d’écran, Photos et peintures, Points, Trame, ASCII, Pixels, Lumière, Couleurs auto, Transparent) et leurs variantes. N’importe quel fond va avec n’importe quelle scène.',
    inputSchema: obj({}),
    readOnly: true,
    async run(_host, input) {
      validate(input, this.inputSchema);
      return {
        families: BG_FAMILIES.map((f) => ({ id: f.id, name: f.name, description: f.hint, variants: f.variants.filter((v) => !v.own).map((v) => ({ id: v.id, name: v.name })) })),
        params: { intensity: '0..100', grain: '0..100' },
      };
    },
  },
  {
    name: 'set_background',
    title: 'Choisir le fond',
    description:
      'Choisit le fond, indépendamment de la scène : une famille (voir list_backgrounds), une variante (id ou nom ; défaut : la première) et des réglages. Ce choix est gardé quand la scène change.',
    inputSchema: obj(
      {
        family: { type: 'string', enum: BG_FAMILIES.map((f) => f.id), description: 'Id de la famille.' },
        variant: { type: 'string', maxLength: 80, description: 'Id ou nom de la variante.' },
        params: obj({
          intensity: { type: 'number', minimum: 0, maximum: 100, description: 'Force du fond.' },
          grain: { type: 'number', minimum: 0, maximum: 100, description: 'Grain.' },
        }),
      },
      ['family'],
    ),
    async run(host, input) {
      const v = validate<{ family: string; variant?: string; params?: { intensity?: number; grain?: number } }>(input, this.inputSchema);
      const found = findVariant(v.family, v.variant);
      if (!found || found.own) throw new ToolError(`variante inconnue : ${v.variant}`, `unknown variant: ${v.variant}`);
      const patch = { ...variantPatch(found), ...(v.params?.intensity !== undefined ? { intensity: v.params.intensity } : {}), ...(v.params?.grain !== undefined ? { grain: v.params.grain } : {}) };
      host.setState((p) => patchStyle(p, patch));
      return { ok: true, background: { family: v.family, variant: found.id }, state: snapshot(host) };
    },
  },
  {
    name: 'set_style',
    title: 'Régler le style',
    description:
      'Affine le rendu du format actif (ou de tous si les styles sont liés) : inclinaison 3D, zoom, position, ombre, arrondi, cadre, fond, palette, intensité, grain, texte. Seuls les champs donnés changent.',
    inputSchema: obj(STYLE_SCHEMA),
    async run(host, input) {
      const v = validate<Record<string, unknown>>(input, this.inputSchema);
      if (!Object.keys(v).length) throw new ToolError('aucun réglage donné', 'no setting given');
      const cur = styleFor(host.getState(), host.getState().active);
      const bg = (v.background as string | undefined) ?? cur.bg;
      if (v.palette !== undefined && v.palette !== '') {
        const names = getBackground(bg).palettes.map((p) => p.name);
        if (!names.includes(v.palette as string))
          throw new ToolError(
            `palette « ${String(v.palette)} » inconnue pour le fond ${bg} (possibles : ${names.join(', ')})`,
            `unknown palette "${String(v.palette)}" for background ${bg} (allowed: ${names.join(', ')})`,
          );
      }
      const patch: Partial<Style> = {};
      for (const [k, val] of Object.entries(v)) (patch as Record<string, unknown>)[STYLE_KEYS[k]] = val;
      // a new background without a palette falls back to its default palette
      if (v.background !== undefined && v.background !== cur.bg && v.palette === undefined) patch.palette = '';
      host.setState((p) => patchStyle(p, patch));
      return { ok: true, state: snapshot(host) };
    },
  },
  {
    name: 'set_text',
    title: 'Écrire les textes',
    description:
      'Écrit le titre (headline, 120 car. max) et le sous-titre (subline, 200 max) dessinés dans le visuel, le badge (60 max), et la légende du post (caption, hors image). Donner un titre affiche le texte, sauf show_text: false.',
    inputSchema: obj({
      headline: { type: 'string', maxLength: 120, description: 'Titre court dans l’image.' },
      subline: { type: 'string', maxLength: 200, description: 'Phrase sous le titre.' },
      badge: { type: 'string', maxLength: 60, description: 'Petit badge au-dessus du titre ("" = aucun).' },
      caption: { type: 'string', maxLength: 20000, description: 'Texte du post (légende), exporté dans legende.txt.' },
      show_text: { type: 'boolean', description: 'Afficher ou masquer le texte dans l’image.' },
    }),
    async run(host, input) {
      const v = validate<{ headline?: string; subline?: string; badge?: string; caption?: string; show_text?: boolean }>(input, this.inputSchema);
      if (!Object.keys(v).length) throw new ToolError('aucun texte donné', 'no text given');
      const patch: Partial<Style> = {};
      if (v.headline !== undefined) patch.headline = v.headline;
      if (v.subline !== undefined) patch.subline = v.subline;
      if (v.badge !== undefined) patch.badge = v.badge;
      if (v.show_text !== undefined) patch.textOn = v.show_text;
      else if (v.headline !== undefined || v.subline !== undefined) patch.textOn = true;
      host.setState((p) => {
        const next = Object.keys(patch).length ? patchStyle(p, patch) : p;
        return v.caption !== undefined ? { ...next, caption: v.caption } : next;
      });
      return { ok: true, state: snapshot(host), caption_check: v.caption !== undefined ? captionReport(v.caption) : undefined };
    },
  },
  {
    name: 'get_state',
    title: 'Lire l’état',
    description: 'Renvoie l’état courant : format actif, formats sélectionnés, style, textes, légende, capture chargée.',
    inputSchema: obj({}),
    readOnly: true,
    async run(host, input) {
      validate(input, this.inputSchema);
      return snapshot(host);
    },
  },
  {
    name: 'render',
    title: 'Rendre le visuel',
    description:
      'Rend un format (par défaut l’actif) à sa taille exacte et renvoie les PNG en data URL, un par image pour les découpes X (dans l’ordre du post). max_width donne une copie réduite pour regarder le résultat sans surcharger la conversation.',
    inputSchema: obj({
      format: { type: 'string', enum: FORMAT_IDS, description: 'Format à rendre (défaut : le format actif).' },
      type: { type: 'string', enum: ['png', 'jpg'], description: 'png (défaut) ou jpg.' },
      max_width: { type: 'integer', minimum: 64, maximum: 4096, description: 'Largeur max d’un aperçu réduit (facultatif).' },
    }),
    readOnly: true,
    async run(host, input) {
      const v = validate<{ format?: string; type?: ExportType; max_width?: number }>(input, this.inputSchema);
      const p = host.getState();
      const f = getFormat(v.format ?? p.active);
      const files = await host.renderFormat(f, styleFor(p, f.id), p.compensate, v.type ?? 'png', v.max_width);
      return {
        format: formatInfo(f),
        preview: v.max_width !== undefined,
        files: await Promise.all(files.map(async (x) => ({ name: x.name, width: x.width, height: x.height, bytes: x.blob.size, data_url: await blobToDataUrl(x.blob) }))),
      };
    },
  },
  {
    name: 'export_all',
    title: 'Tout exporter',
    description:
      'Rend tous les formats choisis (par défaut ceux sélectionnés) à taille exacte. Renvoie les fichiers en data URL ; download: true télécharge aussi un ZIP (images + legende.txt) dans le navigateur de la personne.',
    inputSchema: obj({
      formats: { type: 'array', items: { type: 'string', enum: FORMAT_IDS }, minItems: 1, maxItems: FORMATS.length, description: 'Formats à exporter (défaut : la sélection).' },
      type: { type: 'string', enum: ['png', 'jpg'], description: 'png (défaut) ou jpg.' },
      download: { type: 'boolean', description: 'Télécharger un ZIP dans le navigateur (défaut false).' },
      include_data: { type: 'boolean', description: 'Renvoyer les data URL (défaut true ; false = noms et tailles seulement).' },
    }),
    async run(host, input) {
      const v = validate<{ formats?: string[]; type?: ExportType; download?: boolean; include_data?: boolean }>(input, this.inputSchema);
      const p = host.getState();
      const ids = Array.from(new Set(v.formats ?? p.selected));
      if (!ids.length) throw new ToolError('aucun format sélectionné (voir set_format)', 'no format selected (see set_format)');
      const type = v.type ?? p.exportType;
      const all: RenderedFile[] = [];
      for (const id of ids) {
        const f = getFormat(id);
        all.push(...(await host.renderFormat(f, styleFor(p, f.id), p.compensate, type)));
      }
      let downloaded: string | null = null;
      if (v.download) {
        const text = p.caption.trim() ? { name: 'legende.txt', text: p.caption } : undefined;
        host.download(await host.zip(all, text), 'vitrine-export.zip');
        downloaded = 'vitrine-export.zip';
      }
      const withData = v.include_data !== false;
      return {
        count: all.length,
        downloaded,
        caption: p.caption || null,
        files: await Promise.all(
          all.map(async (x) => ({ name: x.name, width: x.width, height: x.height, bytes: x.blob.size, ...(withData ? { data_url: await blobToDataUrl(x.blob) } : {}) })),
        ),
      };
    },
  },
  {
    name: 'suggest_caption_limits',
    title: 'Limites de légende',
    description:
      'Donne les limites de légende par réseau (X 280 pondérés, LinkedIn 3000, Instagram 2200) et, si text est fourni, son décompte, ce qui reste et ce qui s’affiche avant « voir plus ».',
    inputSchema: obj({
      text: { type: 'string', maxLength: 20000, description: 'Légende à vérifier (facultatif ; défaut : la légende actuelle).' },
      network: { type: 'string', enum: ['x', 'linkedin', 'instagram'], description: 'Un seul réseau (facultatif).' },
    }),
    readOnly: true,
    async run(host, input) {
      const v = validate<{ text?: string; network?: CaptionNetwork }>(input, this.inputSchema);
      const report = captionReport(v.text ?? host.getState().caption);
      return v.network ? { [v.network]: report[v.network] } : report;
    },
  },
];

export const TOOL_BY_NAME: Record<string, ToolDef> = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

/** Run a tool by name: input is validated; errors come back as ToolError. */
export async function callTool(host: AgentHost, name: string, input?: unknown): Promise<unknown> {
  const tool = TOOL_BY_NAME[name];
  if (!tool) throw new ToolError(`outil « ${name} » inconnu (outils : ${TOOLS.map((t) => t.name).join(', ')})`, `unknown tool "${name}"`, 'unknown_tool');
  return tool.run(host, (input ?? {}) as Record<string, unknown>);
}
