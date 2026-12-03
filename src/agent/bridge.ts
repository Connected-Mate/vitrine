/**
 * Exposes Vitrine's tools to agents, two ways at once:
 *  1. WebMCP: `document.modelContext.registerTool()` (W3C WebML CG draft; Chrome origin trial,
 *     or a WebMCP extension/polyfill injected by the agent's browser). `navigator.modelContext`
 *     is the deprecated name, still tried for older builds. Nothing is downloaded: no polyfill ships.
 *  2. `window.vitrine`: the same tools as plain async functions, for agents that drive a browser
 *     (Playwright, Chrome DevTools MCP, Claude in Chrome, computer use) and run JS in the page.
 */
import { callTool, TOOLS, type AgentHost } from './tools';
import { AGENT_GUIDE_PATH, PAGE_URL } from './prompt';

export type WebMcpStatus = 'pending' | 'active' | 'unavailable' | 'error';

type ModelContextLike = {
  registerTool?: (tool: unknown, options?: { signal?: AbortSignal }) => unknown;
};

export const VERSION = '1.0.0';

/** The WebMCP entry point of this page, if the browser (or an extension) provides one. */
export function findModelContext(doc: unknown = typeof document !== 'undefined' ? document : undefined, nav: unknown = typeof navigator !== 'undefined' ? navigator : undefined): ModelContextLike | null {
  const fromDoc = (doc as { modelContext?: ModelContextLike } | undefined)?.modelContext;
  if (fromDoc && typeof fromDoc.registerTool === 'function') return fromDoc;
  const fromNav = (nav as { modelContext?: ModelContextLike } | undefined)?.modelContext;
  if (fromNav && typeof fromNav.registerTool === 'function') return fromNav;
  return null;
}

/** The plain JS API put on window.vitrine. */
export function makeApi(getHost: () => AgentHost, getStatus: () => WebMcpStatus) {
  const api: Record<string, unknown> = {
    version: VERSION,
    url: PAGE_URL,
    guide: AGENT_GUIDE_PATH,
    /** Tool list with JSON schemas (same as WebMCP). */
    tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, readOnly: !!t.readOnly })),
    /** Generic entry point: vitrine.call('set_format', { format: 'linkedin-square' }). */
    call: (name: string, input?: unknown) => callTool(getHost(), name, input),
    help: () =>
      `Vitrine ${VERSION}. Outils / tools: ${TOOLS.map((t) => t.name).join(', ')}. ` +
      `Ex.: await vitrine.list_formats(); await vitrine.load_image({ data_url }); await vitrine.set_format({ format: 'linkedin-square' }); await vitrine.render({ max_width: 600 }). Guide: ${AGENT_GUIDE_PATH}`,
  };
  Object.defineProperty(api, 'webmcp', { enumerable: true, get: getStatus });
  for (const t of TOOLS) api[t.name] = (input?: unknown) => callTool(getHost(), t.name, input);
  return Object.freeze(api);
}

/** Install window.vitrine and register WebMCP tools. Returns a cleanup function. */
export function installBridge(getHost: () => AgentHost, onStatus: (s: WebMcpStatus) => void): () => void {
  const ctrl = new AbortController();
  let status: WebMcpStatus = 'pending';
  const setStatus = (s: WebMcpStatus) => {
    // a bridge that was torn down (React StrictMode remount, hot reload) stays silent
    if (ctrl.signal.aborted) return;
    status = s;
    onStatus(s);
  };
  const w = window as unknown as { vitrine?: unknown };
  const api = makeApi(getHost, () => status);
  w.vitrine = api;

  const legacyUnregister: (() => void)[] = [];
  let registered = false;

  const register = async () => {
    if (registered || ctrl.signal.aborted) return;
    const mc = findModelContext();
    if (!mc) {
      if (status === 'pending') setStatus('unavailable');
      return;
    }
    registered = true;
    try {
      for (const t of TOOLS) {
        const ret = await mc.registerTool!(
          {
            name: t.name,
            title: t.title,
            description: t.description,
            inputSchema: t.inputSchema,
            annotations: { readOnlyHint: !!t.readOnly },
            // errors are returned, not thrown, so the agent reads the French + English message
            execute: async (input: unknown) => {
              try {
                return await callTool(getHost(), t.name, input);
              } catch (e) {
                return { ok: false, error: { code: (e as { code?: string }).code ?? 'error', message: e instanceof Error ? e.message : String(e) } };
              }
            },
          },
          { signal: ctrl.signal },
        );
        // older drafts returned { unregister() } instead of taking a signal
        const un = (ret as { unregister?: () => void } | undefined)?.unregister;
        if (typeof un === 'function') legacyUnregister.push(un);
      }
      if (!ctrl.signal.aborted) setStatus('active');
    } catch (e) {
      if (ctrl.signal.aborted) return;
      console.warn('[vitrine] WebMCP registration failed', e);
      setStatus('error');
    }
  };

  void register();
  // a WebMCP extension may inject document.modelContext a little after the page starts
  const retry = () => void register();
  window.addEventListener('load', retry);
  const late = window.setTimeout(retry, 1500);

  return () => {
    ctrl.abort();
    window.clearTimeout(late);
    window.removeEventListener('load', retry);
    legacyUnregister.forEach((f) => {
      try {
        f();
      } catch {
        /* already gone */
      }
    });
    if (w.vitrine === api) delete w.vitrine;
  };
}
