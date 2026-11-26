import type { Request, Response } from 'express';

/**
 * Realtime via Server-Sent Events (pengganti onSnapshot Firestore).
 * Server mengirim perubahan kecil (delta) agar klien tidak perlu memuat ulang semua data.
 */
export type Topic = 'students' | 'attendance' | 'settings' | 'news' | 'gallery' | 'display' | 'users';
export interface ChangeEvent {
  topic: Topic;
  op: 'upsert' | 'delete' | 'reload';
  data?: unknown;
  id?: string;
}

interface Client {
  res: Response;
  userId: string;
  sessionId?: string;
  isAdmin: boolean;
}

const clients = new Set<Client>();
const MAX_CLIENTS_PER_USER = 20;

export function sseHandler(req: Request, res: Response) {
  const user = req.user!;
  const mine = [...clients].filter((c) => c.userId === user.id);
  if (mine.length >= MAX_CLIENTS_PER_USER) {
    // Tutup koneksi paling lama (mis. tab yang lupa ditutup)
    mine[0].res.end();
    clients.delete(mine[0]);
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  res.write(`event: ready\ndata: {}\n\n`);

  const client: Client = {
    res,
    userId: user.id,
    sessionId: req.sessionId,
    isAdmin: user.role === 'admin' || user.isSuperAdmin,
  };
  clients.add(client);
  req.on('close', () => clients.delete(client));
}

export function broadcast(evt: ChangeEvent, opts?: { adminOnly?: boolean }) {
  const payload = `event: change\ndata: ${JSON.stringify(evt)}\n\n`;
  for (const c of clients) {
    if (opts?.adminOnly && !c.isAdmin) continue;
    try {
      c.res.write(payload);
    } catch {
      clients.delete(c);
    }
  }
}

/** Putuskan koneksi SSE milik user (opsional kecuali sesi aktif saat ini). */
export function disconnectUser(userId: string, exceptSessionId?: string) {
  for (const c of clients) {
    if (c.userId === userId && (!exceptSessionId || c.sessionId !== exceptSessionId)) {
      c.res.end();
      clients.delete(c);
    }
  }
}

/** Selaraskan status admin pada koneksi SSE aktif milik user. */
export function updateSseUserRole(userId: string, isAdmin: boolean) {
  for (const c of clients) {
    if (c.userId === userId) {
      c.isAdmin = isAdmin;
    }
  }
}

// Heartbeat supaya koneksi tidak diputus proxy/cloudflared
setInterval(() => {
  for (const c of clients) {
    try {
      c.res.write(': ping\n\n');
    } catch {
      clients.delete(c);
    }
  }
}, 25_000).unref?.();

export const sseClientCount = () => clients.size;

export function closeAllSse() {
  for (const c of clients) c.res.end();
  clients.clear();
}
