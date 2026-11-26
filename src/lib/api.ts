/**
 * Klien HTTP + realtime (SSE) ke backend Express/PostgreSQL.
 * Menggantikan Firebase SDK.
 */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

let unauthorizedHandler: (() => void) | null = null;
export function onUnauthorized(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

export async function api<T = unknown>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  opts?: { signal?: AbortSignal; timeoutMs?: number; silent401?: boolean }
): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), opts?.timeoutMs ?? 30_000);
  opts?.signal?.addEventListener('abort', () => ctrl.abort());
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'absensi',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new ApiError(0, 'Server tidak merespons. Periksa koneksi jaringan.');
    throw new ApiError(0, 'Tidak dapat terhubung ke server. Periksa koneksi jaringan.');
  } finally {
    window.clearTimeout(timer);
  }

  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    if (res.status === 401 && !opts?.silent401) unauthorizedHandler?.();
    const msg = (data && typeof data === 'object' && 'error' in data && String(data.error)) || `Permintaan gagal (${res.status}).`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

// ---------------------------------------------------------------- realtime (SSE)
export type Topic = 'students' | 'attendance' | 'settings' | 'news' | 'gallery' | 'display' | 'users';
export interface ChangeEvent {
  topic: Topic;
  op: 'upsert' | 'delete' | 'reload';
  data?: unknown;
  id?: string;
}
type Handler = (evt: ChangeEvent) => void;

const handlers = new Map<Topic, Set<Handler>>();
let es: EventSource | null = null;
let everConnected = false;
let retryTimer: number | null = null;
const statusListeners = new Set<(online: boolean) => void>();

function emitAllReload() {
  for (const [topic, set] of handlers) set.forEach((h) => h({ topic, op: 'reload' }));
}

function connect() {
  if (es || handlers.size === 0) return;
  es = new EventSource('/api/events', { withCredentials: true });
  es.addEventListener('ready', () => {
    statusListeners.forEach((l) => l(true));
    // Setelah reconnect, muat ulang data yang mungkin terlewat saat terputus
    if (everConnected) emitAllReload();
    everConnected = true;
  });
  es.addEventListener('change', (e) => {
    try {
      const evt = JSON.parse((e as MessageEvent).data) as ChangeEvent;
      handlers.get(evt.topic)?.forEach((h) => h(evt));
    } catch {
      /* abaikan event rusak */
    }
  });
  es.onerror = () => {
    statusListeners.forEach((l) => l(false));
    if (es && es.readyState === EventSource.CLOSED) {
      es = null;
      // Mungkin sesi habis -> cek, lalu coba sambung lagi
      api('GET', '/auth/me').catch(() => undefined);
      if (retryTimer === null) {
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          connect();
        }, 5000);
      }
    }
  };
}

export function subscribeTopic(topic: Topic, h: Handler): () => void {
  let set = handlers.get(topic);
  if (!set) handlers.set(topic, (set = new Set()));
  set.add(h);
  connect();
  return () => {
    set!.delete(h);
    if (set!.size === 0) handlers.delete(topic);
    if (handlers.size === 0) disconnectRealtime();
  };
}

export function disconnectRealtime() {
  es?.close();
  es = null;
  everConnected = false;
  if (retryTimer !== null) {
    window.clearTimeout(retryTimer);
    retryTimer = null;
  }
}

export function onRealtimeStatus(fn: (online: boolean) => void): () => void {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

// Saat tab kembali aktif setelah lama di background, pastikan data segar
if (typeof document !== 'undefined') {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
    } else if (hiddenAt && Date.now() - hiddenAt > 60_000) {
      emitAllReload();
      if (!es) connect();
    }
  });
}
