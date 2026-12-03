/**
 * Hand-off from the showcase site (https://connected-mate.github.io/vitrine/) to the app (/vitrine/app/).
 *
 * The site and the app share the same origin, so a capture dropped on the site's hero is stored in
 * IndexedDB and the site opens `app/?from=site`. The app takes it once, deletes it, and loads it.
 * Contract (the site writes exactly this):
 *   DB `vitrine-handoff` v1, store `inbox` (out-of-line keys), key `'pending'`,
 *   value `{ at: Date.now(), files: [{ name, type, blob }] }`.
 * Nothing leaves the browser.
 */

export const HANDOFF_DB = 'vitrine-handoff';
export const HANDOFF_STORE = 'inbox';
export const HANDOFF_KEY = 'pending';
export const HANDOFF_PARAM = 'from';
export const HANDOFF_VALUE = 'site';
/** A hand-off older than this is stale (the visitor came back much later): ignored. */
export const HANDOFF_MAX_AGE_MS = 10 * 60 * 1000;
export const HANDOFF_MAX_FILES = 4;

export interface HandoffFile {
  name: string;
  type: string;
  blob: Blob;
}

/** Validates what was read from IndexedDB and turns it into Files (pure: unit-tested). */
export function filesFromHandoff(value: unknown, now: number = Date.now()): File[] {
  if (!value || typeof value !== 'object') return [];
  const { at, files } = value as { at?: unknown; files?: unknown };
  if (typeof at !== 'number' || now - at > HANDOFF_MAX_AGE_MS || at - now > 60_000) return [];
  if (!Array.isArray(files)) return [];
  const out: File[] = [];
  for (const f of files.slice(0, HANDOFF_MAX_FILES)) {
    if (!f || typeof f !== 'object') continue;
    const { name, type, blob } = f as Partial<HandoffFile>;
    if (!(blob instanceof Blob)) continue;
    const mime = typeof type === 'string' && type ? type : blob.type;
    if (!mime.startsWith('image/')) continue;
    const fileName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : 'capture.png';
    out.push(new File([blob], fileName, { type: mime }));
  }
  return out;
}

/** True when the page was opened by the showcase site's drop zone. */
export function isHandoffUrl(search: string): boolean {
  return new URLSearchParams(search).get(HANDOFF_PARAM) === HANDOFF_VALUE;
}

/** The same query without `from=site` (kept: any other parameter). */
export function stripHandoffParam(search: string): string {
  const q = new URLSearchParams(search);
  q.delete(HANDOFF_PARAM);
  const s = q.toString();
  return s ? `?${s}` : '';
}

function readAndDelete(): Promise<unknown> {
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(HANDOFF_DB, 1);
    } catch {
      resolve(null);
      return;
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(HANDOFF_STORE)) req.result.createObjectStore(HANDOFF_STORE);
    };
    req.onerror = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction(HANDOFF_STORE, 'readwrite');
        const store = tx.objectStore(HANDOFF_STORE);
        const get = store.get(HANDOFF_KEY);
        let value: unknown = null;
        get.onsuccess = () => {
          value = get.result;
          store.delete(HANDOFF_KEY);
        };
        tx.oncomplete = () => {
          db.close();
          resolve(value);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          resolve(value);
        };
      } catch {
        db.close();
        resolve(null);
      }
    };
  });
}

let taken = false;

/**
 * Called once when the app starts: if opened with `?from=site`, returns the capture(s) dropped on the
 * site (and removes them from IndexedDB and `from=site` from the address). Otherwise, or on any
 * failure, returns [] — the app simply opens as usual.
 */
export async function takeHandoff(): Promise<File[]> {
  if (taken || typeof window === 'undefined' || !isHandoffUrl(window.location.search)) return [];
  taken = true;
  try {
    const { pathname, search, hash } = window.location;
    window.history.replaceState(window.history.state, '', pathname + stripHandoffParam(search) + hash);
  } catch {
    /* address cleanup is cosmetic */
  }
  if (typeof indexedDB === 'undefined') return [];
  return filesFromHandoff(await readAndDelete());
}
