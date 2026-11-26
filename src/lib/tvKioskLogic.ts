/**
 * Logika murni Mode Layar TV (tanpa React/DOM) supaya bisa dites otomatis.
 * - Gerbang tampil: siswa yang sama maksimal tampil 2x per hari per mode (absen + 1x cek ulang),
 *   dan satu kali "kemunculan" di depan kamera = maksimal satu kartu.
 * - Antrean kartu: kalau banyak siswa sekaligus, tiap kartu tampil lebih singkat.
 * - Tahap layar: absen -> galeri (idle 5 detik) -> papan info (idle 1 menit),
 *   atau langsung papan info selama jam pelajaran.
 */

/** Tanpa kartu baru selama ini -> panel kanan jadi galeri. */
export const IDLE_GALLERY_MS = 5_000;
/** Tanpa kartu baru selama ini -> papan info layar penuh. */
export const IDLE_BOARD_MS = 60_000;
/** Maksimal kartu per siswa per hari per mode: 1x saat absen + 1x cek ulang. */
export const MAX_VIEWS_PER_DAY = 2;
/** Wajah harus hilang dari kamera selama ini agar dihitung "datang lagi". */
export const REAPPEAR_GAP_MS = 5_000;
/** Jeda coba ulang kalau penyimpanan gagal (mis. jaringan putus). */
export const RETRY_AFTER_FAIL_MS = 3_000;

export type TvStage = 'active' | 'gallery' | 'board';
export type TvOverride = 'auto' | TvStage;

/** Maksimal kartu yang tampil bersamaan (grid) saat ramai. */
export const MAX_SLOTS = 6;

/** Lama satu kartu tampil: 5 detik kalau sepi, 3 detik kalau masih ada yang antre. */
export function cardDuration(hasWaiting: boolean): number {
  return hasWaiting ? 3_000 : 5_000;
}

export interface AppearanceGate {
  /** Dipanggil tiap frame saat wajah siswa dikenali. true = boleh diproses & ditampilkan. */
  shouldProcess(studentId: string, viewKey: string, now: number): boolean;
  /** Kartu benar-benar ditampilkan untuk viewKey ini. */
  markShown(viewKey: string): void;
  /** Penyimpanan gagal: boleh dicoba lagi setelah RETRY_AFTER_FAIL_MS walau siswa masih berdiri. */
  markFailed(studentId: string, now: number): void;
  views(viewKey: string): number;
}

export const viewKeyOf = (dateKey: string, mode: string, studentId: string) => `${dateKey}:${mode}:${studentId}`;

export function createAppearanceGate(): AppearanceGate {
  const lastSeen = new Map<string, number>();
  const retryAt = new Map<string, number>();
  const shown = new Map<string, number>();
  return {
    shouldProcess(studentId, viewKey, now) {
      const prev = lastSeen.get(studentId);
      lastSeen.set(studentId, now);
      const retry = retryAt.get(studentId);
      let fresh = prev === undefined || now - prev > REAPPEAR_GAP_MS;
      if (retry !== undefined && now >= retry) {
        retryAt.delete(studentId);
        fresh = true;
      }
      if (!fresh) return false;
      return (shown.get(viewKey) ?? 0) < MAX_VIEWS_PER_DAY;
    },
    markShown(viewKey) {
      shown.set(viewKey, (shown.get(viewKey) ?? 0) + 1);
    },
    markFailed(studentId, now) {
      retryAt.set(studentId, now + RETRY_AFTER_FAIL_MS);
    },
    views: (viewKey) => shown.get(viewKey) ?? 0,
  };
}

/** HH:MM berada di [start, end). start kosong = fitur mati. */
export function inBoardWindow(hm: string, start: string | undefined, end: string): boolean {
  if (!start) return false;
  return hm >= start && hm < end;
}

export function computeStage(p: {
  now: number;
  /** Waktu kartu terakhir mulai tampil (atau saat layar dibuka). */
  lastActivityAt: number;
  hasCard: boolean;
  hasPhotos: boolean;
  /** Jam pelajaran: papan info dipaksa tampil, kartu muncul sebagai notifikasi kecil. */
  forceBoard: boolean;
  override: TvOverride;
  /** Toggle papan info penuh (idle tahap 2). Mati = idle berhenti di galeri. */
  boardEnabled?: boolean;
}): TvStage {
  const boardOn = p.boardEnabled ?? true;
  if (p.override !== 'auto') return p.override;
  if (p.forceBoard && boardOn) return 'board';
  if (p.hasCard) return 'active';
  const idle = p.now - p.lastActivityAt;
  if (idle >= IDLE_BOARD_MS && boardOn) return 'board';
  if (idle >= IDLE_GALLERY_MS && p.hasPhotos) return 'gallery';
  return 'active';
}

export interface Slot<T> {
  item: T;
  shownAt: number;
}

/**
 * Kartu yang sedang tampil (maks MAX_SLOTS) + antrean.
 * Siswa yang datang rombongan langsung kebagian slot, jadi tidak perlu menunggu giliran satu per satu.
 */
export class CardSlots<T> {
  slots: Slot<T>[] = [];
  waiting: T[] = [];
  lastActivityAt: number;
  constructor(now: number, readonly maxSlots = MAX_SLOTS) {
    this.lastActivityAt = now;
  }
  push(item: T, now: number) {
    this.waiting.push(item);
    this.fill(now);
  }
  private fill(now: number) {
    while (this.slots.length < this.maxSlots && this.waiting.length) {
      this.slots.push({ item: this.waiting.shift()!, shownAt: now });
      this.lastActivityAt = now;
    }
  }
  /** Waktu (epoch ms) perubahan berikutnya, atau null bila kosong. */
  dueAt(): number | null {
    if (!this.slots.length) return null;
    const dur = cardDuration(this.waiting.length > 0);
    return Math.min(...this.slots.map((s) => s.shownAt + dur));
  }
  /** Buang kartu yang habis waktunya lalu isi dari antrean. true bila ada perubahan. */
  advance(now: number): boolean {
    let changed = false;
    let due = this.dueAt();
    while (due !== null && now >= due) {
      const dur = cardDuration(this.waiting.length > 0);
      this.slots = this.slots.filter((s) => s.shownAt + dur > due!);
      this.fill(due);
      changed = true;
      due = this.dueAt();
    }
    return changed;
  }
  get count(): number {
    return this.slots.length;
  }
}
