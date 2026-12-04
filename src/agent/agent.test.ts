import { afterEach, describe, expect, it, vi } from 'vitest';
import { composition, FORMAT_BY_ID, FORMATS } from '../core/formats';
import { DEFAULT_PERSISTED, styleFor, type Persisted } from '../core/state';
import { callTool, TOOLS, type AgentHost, type RenderedFile } from './tools';
import { validate, ToolError } from './validate';
import { findModelContext, installBridge, makeApi } from './bridge';
import { buildPrompt, PAGE_URL } from './prompt';
import { PROVIDERS } from './logos';

const PNG_1x1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function mockHost(over: Partial<AgentHost> = {}) {
  let state: Persisted = { ...DEFAULT_PERSISTED };
  const loaded: File[] = [];
  const downloads: string[] = [];
  const host: AgentHost = {
    getState: () => state,
    setState: (fn) => {
      state = fn(state);
    },
    getImage: () => ({ name: 'Exemple', width: 1600, height: 1000, isSample: true }),
    async loadImage(file) {
      loaded.push(file);
      return { width: 1, height: 1, notes: [] };
    },
    async renderFormat(format, _style, compensate, type, maxWidth) {
      return composition(format, compensate).tiles.map(
        (t, i): RenderedFile => ({
          name: `${format.id}_${i + 1}.${type}`,
          blob: new Blob([new Uint8Array([1, 2, 3])], { type: `image/${type === 'png' ? 'png' : 'jpeg'}` }),
          width: maxWidth ? Math.min(maxWidth, t.w) : t.w,
          height: t.h,
        }),
      );
    },
    download: (_b, name) => void downloads.push(name),
    zip: async () => new Blob(['zip']),
    ...over,
  };
  return { host, loaded, downloads, state: () => state };
}

async function rejects(p: Promise<unknown>): Promise<ToolError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ToolError);
    return e as ToolError;
  }
  throw new Error('expected a rejection');
}

describe('validate', () => {
  const schema = {
    type: 'object' as const,
    properties: { n: { type: 'number' as const, minimum: 0, maximum: 10 }, s: { type: 'string' as const, enum: ['a', 'b'] } },
    required: ['n'],
    additionalProperties: false,
  };
  it('accepts valid input', () => expect(validate({ n: 3, s: 'a' }, schema)).toEqual({ n: 3, s: 'a' }));
  it('reports every problem, in French and English', () => {
    expect(() => validate({ n: 11, s: 'z', extra: 1 }, schema)).toThrowError(/≤ 10.*inconnue.*inconnu.* \/ .*<= 10.*unknown value.*unknown parameter/);
  });
  it('requires required fields', () => expect(() => validate({}, schema)).toThrowError(/obligatoire.*required/));
  it('rejects wrong types and NaN', () => {
    expect(() => validate({ n: '3' }, schema)).toThrowError(/nombre/);
    expect(() => validate({ n: NaN }, schema)).toThrowError(/number/);
    expect(() => validate([1], schema)).toThrowError(/objet/);
  });
  it('treats undefined/null input as {}', () => expect(() => validate(null, { type: 'object', properties: {} })).not.toThrow());
});

describe('tools', () => {
  it('every tool has an English snake_case name, a French description and an object schema', () => {
    expect(TOOLS.map((t) => t.name)).toEqual([
      'list_formats',
      'list_scenes',
      'load_image',
      'set_format',
      'set_scene',
      'list_backgrounds',
      'set_background',
      'set_style',
      'set_text',
      'get_state',
      'render',
      'export_all',
      'suggest_caption_limits',
    ]);
    for (const t of TOOLS) {
      expect(t.name).toMatch(/^[a-z_]+$/);
      expect(t.description.length).toBeGreaterThan(40);
      expect(t.inputSchema.type).toBe('object');
      expect(t.inputSchema.additionalProperties).toBe(false);
      expect(() => JSON.stringify(t.inputSchema)).not.toThrow();
    }
  });

  it('list_formats returns every format with pixel size and image count', async () => {
    const { host } = mockHost();
    const r = (await callTool(host, 'list_formats')) as { formats: { id: string; width: number; height: number; images: number }[] };
    expect(r.formats).toHaveLength(FORMATS.length);
    for (const f of FORMATS) {
      const got = r.formats.find((x) => x.id === f.id)!;
      expect([got.width, got.height]).toEqual([f.w, f.h]);
      expect(got.images).toBe(composition(f).tiles.length);
    }
    const li = (await callTool(host, 'list_formats', { network: 'linkedin' })) as { formats: { id: string }[] };
    expect(li.formats.every((f) => f.id.startsWith('linkedin'))).toBe(true);
    await rejects(callTool(host, 'list_formats', { network: 'myspace' }));
  });

  it('list_scenes lists scenes and backgrounds with palettes', async () => {
    const r = (await callTool(mockHost().host, 'list_scenes')) as { scenes: { id: string }[]; backgrounds: { palettes: string[] }[] };
    expect(r.scenes.length).toBeGreaterThan(3);
    expect(r.backgrounds.every((b) => Array.isArray(b.palettes))).toBe(true);
  });

  it('set_format activates and selects a format; unknown ids are refused', async () => {
    const m = mockHost();
    await callTool(m.host, 'set_format', { format: 'linkedin-square' });
    expect(m.state().active).toBe('linkedin-square');
    expect(m.state().selected).toContain('linkedin-square');
    await callTool(m.host, 'set_format', { format: 'linkedin-portrait', select_only: true });
    expect(m.state().selected).toEqual(['linkedin-portrait']);
    const e = await rejects(callTool(m.host, 'set_format', { format: 'tiktok' }));
    expect(e.message).toMatch(/inconnue.*\/.*unknown/);
    await rejects(callTool(m.host, 'set_format', {}));
  });

  it('set_background picks a family variant that survives a scene change', async () => {
    const m = mockHost();
    await callTool(m.host, 'set_background', { family: 'trame', variant: 'Blanc sur noir', params: { intensity: 80 } });
    let st = m.state().style;
    expect([st.bg, st.palette, st.intensity, st.bgChosen]).toEqual(['halftone', 'Blanc sur noir', 80, true]);
    await callTool(m.host, 'set_scene', { scene: 'epure' });
    st = m.state().style;
    expect([st.scene, st.bg, st.palette]).toEqual(['epure', 'halftone', 'Blanc sur noir']);
    await rejects(callTool(m.host, 'set_background', { family: 'trame', variant: 'nope' }));
    const r = (await callTool(m.host, 'list_backgrounds')) as { families: { id: string; variants: unknown[] }[] };
    expect(r.families.map((f) => f.id)).toContain('fonds-ecran');
    expect(r.families.every((f) => f.variants.length > 0)).toBe(true);
  });

  it('set_scene applies the preset and keeps the words', async () => {
    const m = mockHost();
    await callTool(m.host, 'set_text', { headline: 'Bonjour' });
    await callTool(m.host, 'set_scene', { scene: 'flottante' });
    const st = styleFor(m.state(), m.state().active);
    expect(st.scene).toBe('flottante');
    expect(st.frame).toBe('macos');
    expect(st.headline).toBe('Bonjour');
    await rejects(callTool(m.host, 'set_scene', { scene: 'nope' }));
  });

  it('set_style maps English keys, checks ranges and palettes', async () => {
    const m = mockHost();
    await callTool(m.host, 'set_style', { tilt_x: 10, zoom: 120, frame: 'browser', shadow: 0, text_position: 'left' });
    const st = styleFor(m.state(), m.state().active);
    expect([st.rotX, st.zoom, st.frame, st.shadow, st.textPos]).toEqual([10, 120, 'browser', 0, 'left']);
    const e = await rejects(callTool(m.host, 'set_style', { zoom: 999 }));
    expect(e.message).toMatch(/≤ 400/);
    await rejects(callTool(m.host, 'set_style', { palette: 'Pas une palette' }));
    await rejects(callTool(m.host, 'set_style', {}));
    await rejects(callTool(m.host, 'set_style', { tilt: 3 }));
  });

  it('set_text writes headline, caption and shows the text', async () => {
    const m = mockHost();
    const r = (await callTool(m.host, 'set_text', { headline: 'Titre', subline: 'Sous-titre', caption: 'Légende #vitrine' })) as { caption_check: { x: { count: number } } };
    const st = styleFor(m.state(), m.state().active);
    expect([st.headline, st.subline, st.textOn]).toEqual(['Titre', 'Sous-titre', true]);
    expect(m.state().caption).toBe('Légende #vitrine');
    expect(r.caption_check.x.count).toBe(16);
    await rejects(callTool(m.host, 'set_text', { headline: 'x'.repeat(121) }));
  });

  it('render returns one data URL per image of a split, in post order', async () => {
    const m = mockHost();
    await callTool(m.host, 'set_format', { format: 'x-split-3' });
    const r = (await callTool(m.host, 'render')) as { files: { name: string; width: number; height: number; data_url: string }[] };
    const f = FORMAT_BY_ID['x-split-3'];
    expect(r.files).toHaveLength(3);
    // X 3 images: the tall left image, then the two stacked on the right
    expect(r.files.map((x) => [x.width, x.height])).toEqual([[f.w, f.h], [1080, 596], [1080, 596]]);
    expect(r.files[0].data_url).toBe('data:image/png;base64,AQID');
    const small = (await callTool(m.host, 'render', { format: 'linkedin-square', max_width: 300 })) as { preview: boolean; files: { width: number }[] };
    expect(small.preview).toBe(true);
    expect(small.files[0].width).toBe(300);
    await rejects(callTool(m.host, 'render', { max_width: 10 }));
  });

  it('export_all renders the selection and downloads a zip only when asked', async () => {
    const m = mockHost();
    m.host.setState((p) => ({ ...p, selected: ['x-single', 'linkedin-square'] }));
    const r = (await callTool(m.host, 'export_all')) as { count: number; downloaded: string | null };
    expect(r.count).toBe(2);
    expect(r.downloaded).toBeNull();
    expect(m.downloads).toEqual([]);
    const r2 = (await callTool(m.host, 'export_all', { formats: ['x-split-2'], download: true, include_data: false })) as { count: number; files: object[] };
    expect(r2.count).toBe(FORMAT_BY_ID['x-split-2'].split);
    expect(r2.files.every((f) => !('data_url' in f))).toBe(true);
    expect(m.downloads).toEqual(['vitrine-export.zip']);
    await rejects(callTool(m.host, 'export_all', { formats: [] }));
  });

  it('load_image accepts data_url and base64, refuses bad input', async () => {
    const m = mockHost();
    await callTool(m.host, 'load_image', { data_url: PNG_1x1, name: 'ma-capture' });
    expect(m.loaded[0].type).toBe('image/png');
    expect(m.loaded[0].name).toBe('ma-capture.png');
    expect(m.loaded[0].size).toBeGreaterThan(50);
    await callTool(m.host, 'load_image', { base64: PNG_1x1.split(',')[1] });
    expect(m.loaded).toHaveLength(2);
    expect((await rejects(callTool(m.host, 'load_image', {}))).message).toMatch(/exactement une source/);
    await rejects(callTool(m.host, 'load_image', { data_url: PNG_1x1, base64: 'AAAA' }));
    await rejects(callTool(m.host, 'load_image', { data_url: 'pas une image' }));
    await rejects(callTool(m.host, 'load_image', { data_url: 'data:image/svg+xml;base64,PHN2Zy8+' }));
    await rejects(callTool(m.host, 'load_image', { data_url: 'data:text/plain;base64,QUJD' }));
    await rejects(callTool(m.host, 'load_image', { base64: '***' }));
    await rejects(callTool(m.host, 'load_image', { url: 'http://example.com/a.png' }));
  });

  it('load_image from https url goes through the injected fetch; CORS failure gives a clear message', async () => {
    const ok = vi.fn(async () => new Response(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })));
    const m = mockHost({ fetch: ok as unknown as typeof fetch });
    await callTool(m.host, 'load_image', { url: 'https://example.com/a.png' });
    expect(ok).toHaveBeenCalledWith('https://example.com/a.png', { mode: 'cors', credentials: 'omit' });
    const bad = mockHost({ fetch: (async () => Promise.reject(new TypeError('cors'))) as unknown as typeof fetch });
    expect((await rejects(callTool(bad.host, 'load_image', { url: 'https://example.com/a.png' }))).message).toMatch(/CORS/);
  });

  it('suggest_caption_limits counts the way each network does', async () => {
    const r = (await callTool(mockHost().host, 'suggest_caption_limits', { text: 'Voir https://exemple.fr 🎉' })) as Record<string, { count: number; limit: number }>;
    expect(r.x.limit).toBe(280);
    expect(r.x.count).toBe(5 + 23 + 1 + 2);
    expect(r.linkedin.limit).toBe(3000);
    const one = (await callTool(mockHost().host, 'suggest_caption_limits', { network: 'instagram' })) as Record<string, unknown>;
    expect(Object.keys(one)).toEqual(['instagram']);
  });

  it('get_state reflects changes and unknown tools are refused', async () => {
    const m = mockHost();
    await callTool(m.host, 'set_format', { format: 'instagram-story' });
    const s = (await callTool(m.host, 'get_state')) as { format: { id: string }; image: { isSample: boolean } };
    expect(s.format.id).toBe('instagram-story');
    expect(s.image.isSample).toBe(true);
    await rejects(callTool(m.host, 'delete_everything'));
  });
});

describe('window.vitrine and WebMCP', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('makeApi exposes one function per tool plus call/help/tools', async () => {
    const m = mockHost();
    const api = makeApi(() => m.host, () => 'unavailable') as Record<string, unknown> & { call: (n: string, i?: unknown) => Promise<unknown> };
    for (const t of TOOLS) expect(typeof api[t.name]).toBe('function');
    expect((api.tools as unknown[]).length).toBe(TOOLS.length);
    expect(api.webmcp).toBe('unavailable');
    expect(String((api.help as () => string)())).toContain('list_formats');
    await (api.set_format as (i: unknown) => Promise<unknown>)({ format: 'open-graph' });
    expect(m.state().active).toBe('open-graph');
    await expect(api.call('set_format', { format: 'zzz' })).rejects.toThrow(/inconnu/);
    expect(Object.isFrozen(api)).toBe(true);
  });

  it('findModelContext prefers document.modelContext, falls back to navigator', () => {
    const doc = { modelContext: { registerTool() {} } };
    const nav = { modelContext: { registerTool() {} } };
    expect(findModelContext(doc, nav)).toBe(doc.modelContext);
    expect(findModelContext({}, nav)).toBe(nav.modelContext);
    expect(findModelContext({}, {})).toBeNull();
    expect(findModelContext({ modelContext: {} }, {})).toBeNull();
  });

  it('installBridge registers every tool on document.modelContext and returns errors as data', async () => {
    const registered: { name: string; execute: (i: unknown) => Promise<unknown>; annotations: { readOnlyHint: boolean } }[] = [];
    let signal: AbortSignal | undefined;
    const win = new EventTarget() as EventTarget & Record<string, unknown>;
    win.setTimeout = setTimeout;
    win.clearTimeout = clearTimeout;
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', {
      modelContext: {
        async registerTool(t: (typeof registered)[number], o: { signal: AbortSignal }) {
          registered.push(t);
          signal = o.signal;
        },
      },
    });
    const m = mockHost();
    const statuses: string[] = [];
    const cleanup = installBridge(() => m.host, (s) => statuses.push(s));
    await vi.waitFor(() => expect(statuses).toContain('active'));
    expect(registered.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
    expect(registered.find((t) => t.name === 'get_state')!.annotations.readOnlyHint).toBe(true);
    expect(win.vitrine).toBeTruthy();
    await registered.find((t) => t.name === 'set_format')!.execute({ format: 'linkedin-portrait' });
    expect(m.state().active).toBe('linkedin-portrait');
    const err = (await registered.find((t) => t.name === 'set_format')!.execute({ format: 'nope' })) as { ok: boolean; error: { message: string } };
    expect(err.ok).toBe(false);
    expect(err.error.message).toMatch(/inconnu.*unknown/);
    cleanup();
    expect(signal!.aborted).toBe(true);
    expect(win.vitrine).toBeUndefined();
  });

  it('installBridge says "unavailable" without WebMCP but still installs window.vitrine', async () => {
    const win = new EventTarget() as EventTarget & Record<string, unknown>;
    win.setTimeout = setTimeout;
    win.clearTimeout = clearTimeout;
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', {});
    vi.stubGlobal('navigator', {});
    const statuses: string[] = [];
    const cleanup = installBridge(() => mockHost().host, (s) => statuses.push(s));
    await vi.waitFor(() => expect(statuses).toContain('unavailable'));
    expect(typeof (win.vitrine as Record<string, unknown>).list_formats).toBe('function');
    cleanup();
  });
});

describe('prompt and logos', () => {
  it('prompt is short, French, and names the URL, the tools and the steps', () => {
    const p = buildPrompt();
    expect(p.length).toBeLessThanOrEqual(1200);
    for (const word of [PAGE_URL, 'WebMCP', 'window.vitrine', 'list_formats', 'load_image', 'export_all', 'agents.md', '2 ou 3']) expect(p).toContain(word);
    expect(buildPrompt('http://127.0.0.1:4885/vitrine')).toContain('http://127.0.0.1:4885/vitrine/agents.md');
  });
  it('logos are Simple Icons paths or a monogram', () => {
    expect(PROVIDERS.length).toBeGreaterThanOrEqual(6);
    for (const p of PROVIDERS) expect(p.path ? /^[mM]/.test(p.path) : !!p.monogram).toBe(true);
  });
});
