import { describe, expect, test } from 'bun:test';
import {
  CardSlots,
  IDLE_BOARD_MS,
  IDLE_GALLERY_MS,
  computeStage,
  createAppearanceGate,
  inBoardWindow,
  viewKeyOf,
} from '../../src/lib/tvKioskLogic';

const FRAME = 550; // interval pindai kamera
const DATE = '2026-11-18';

/** Simulator: siswa berdiri di depan kamera dari `from` s/d `to` (ms). */
interface Visit { id: string; from: number; to: number }

function simulate(visits: Visit[], endAt: number, opts: { failFirst?: Set<string> } = {}) {
  const gate = createAppearanceGate();
  type Log = { id: string; already: boolean; enq: number; start: number; end: number };
  const q = new CardSlots<Log>(0);
  const recorded = new Set<string>();
  const shownLog: Log[] = [];
  const failed = new Set<string>();
  const stages: Array<[number, string]> = [];
  let maxSlots = 0;

  for (let t = 0; t <= endAt; t += FRAME) {
    // frame kamera
    for (const v of visits) {
      if (t < v.from || t > v.to) continue;
      const key = viewKeyOf(DATE, 'check_in', v.id);
      if (!gate.shouldProcess(v.id, key, t)) continue;
      if (opts.failFirst?.has(v.id) && !failed.has(v.id)) {
        failed.add(v.id);
        gate.markFailed(v.id, t);
        continue;
      }
      const already = recorded.has(v.id);
      recorded.add(v.id);
      gate.markShown(key);
      const log: Log = { id: v.id, already, enq: t, start: -1, end: -1 };
      shownLog.push(log);
      q.push(log, t);
    }
    q.advance(t);
    for (const sl of q.slots) if (sl.item.start < 0) sl.item.start = t;
    maxSlots = Math.max(maxSlots, q.count);
    const st = computeStage({
      now: t,
      lastActivityAt: q.lastActivityAt,
      hasCard: q.count > 0,
      hasPhotos: true,
      forceBoard: false,
      override: 'auto',
    });
    if (!stages.length || stages[stages.length - 1][1] !== st) stages.push([t, st]);
  }
  return { shownLog, recorded, stages, maxSlots };
}

describe('kartu tidak berulang', () => {
  test('siswa berdiri 30 detik hanya tampil 1x', () => {
    const r = simulate([{ id: 'a', from: 1000, to: 31000 }], 40000);
    expect(r.shownLog.length).toBe(1);
    expect(r.shownLog[0].already).toBe(false);
  });

  test('pergi lalu datang lagi = 1x cek ulang ("Sudah tercatat"), setelah itu tidak tampil lagi', () => {
    const r = simulate(
      [
        { id: 'a', from: 1000, to: 4000 },
        { id: 'a', from: 20000, to: 24000 }, // cek ulang
        { id: 'a', from: 40000, to: 44000 }, // cek lagi -> diabaikan
        { id: 'a', from: 60000, to: 90000 }, // lama berdiri -> diabaikan
      ],
      100000
    );
    expect(r.shownLog.map((s) => s.already)).toEqual([false, true]);
  });

  test('wajah hilang < 5 detik (deteksi kedip) tidak dihitung datang lagi', () => {
    const r = simulate(
      [
        { id: 'a', from: 1000, to: 3000 },
        { id: 'a', from: 6500, to: 9000 }, // jeda 3,5 detik
      ],
      20000
    );
    expect(r.shownLog.length).toBe(1);
  });

  test('gagal simpan (jaringan) dicoba ulang otomatis walau siswa masih berdiri', () => {
    const r = simulate([{ id: 'a', from: 1000, to: 10000 }], 15000, { failFirst: new Set(['a']) });
    expect(r.shownLog.length).toBe(1);
    expect(r.shownLog[0].enq).toBeGreaterThanOrEqual(4000);
    expect(r.shownLog[0].enq).toBeLessThanOrEqual(5000);
  });
});

describe('tahap idle', () => {
  test('kartu 5 detik -> galeri tepat setelah 5 detik -> papan info setelah 1 menit', () => {
    const r = simulate([{ id: 'a', from: 1100, to: 2000 }], 70000);
    const at = (s: string) => r.stages.find(([, st]) => st === s)?.[0];
    const cardAt = r.shownLog[0].enq;
    expect(at('gallery')! - cardAt).toBeGreaterThanOrEqual(IDLE_GALLERY_MS);
    expect(at('gallery')! - cardAt).toBeLessThan(IDLE_GALLERY_MS + FRAME);
    expect(at('board')! - cardAt).toBeGreaterThanOrEqual(IDLE_BOARD_MS);
    expect(at('board')! - cardAt).toBeLessThan(IDLE_BOARD_MS + FRAME);
  });

  test('siswa yang sudah 2x tampil tidak menahan layar di mode absen', () => {
    const visits: Visit[] = [
      { id: 'a', from: 0, to: 2000 },
      { id: 'a', from: 10000, to: 12000 },
      { id: 'a', from: 20000, to: 120000 }, // nongkrong di depan TV
    ];
    const r = simulate(visits, 120000);
    expect(r.stages[r.stages.length - 1][1]).toBe('board');
  });

  test('jam pelajaran memaksa papan info, override operator menang', () => {
    const base = { now: 0, lastActivityAt: 0, hasCard: true, hasPhotos: true };
    expect(computeStage({ ...base, forceBoard: true, override: 'auto' })).toBe('board');
    expect(computeStage({ ...base, forceBoard: true, override: 'active' })).toBe('active');
    expect(computeStage({ ...base, hasCard: false, now: 10_000, forceBoard: false, override: 'auto' })).toBe('gallery');
    expect(computeStage({ ...base, hasCard: false, hasPhotos: false, now: 10_000, forceBoard: false, override: 'auto' })).toBe('active');
  });

  test('toggle papan info mati: idle berhenti di galeri & jam pelajaran tidak memaksa papan', () => {
    const base = { lastActivityAt: 0, hasCard: false, hasPhotos: true, override: 'auto' as const, boardEnabled: false };
    expect(computeStage({ ...base, now: 10 * 60_000, forceBoard: false })).toBe('gallery');
    expect(computeStage({ ...base, now: 10_000, forceBoard: true })).toBe('gallery');
    expect(computeStage({ ...base, hasCard: true, now: 0, forceBoard: true })).toBe('active');
    expect(computeStage({ ...base, now: 0, forceBoard: false, override: 'board' })).toBe('board');
  });

  test('jendela jam papan info', () => {
    expect(inBoardWindow('07:59', '08:00', '15:00')).toBe(false);
    expect(inBoardWindow('08:00', '08:00', '15:00')).toBe(true);
    expect(inBoardWindow('14:59', '08:00', '15:00')).toBe(true);
    expect(inBoardWindow('15:00', '08:00', '15:00')).toBe(false);
    expect(inBoardWindow('10:00', '', '15:00')).toBe(false);
  });
});

describe('banyak siswa', () => {
  test('30 siswa datang dalam 3 detik: semua tampil, urut, siswa terakhir menunggu < 15 detik', () => {
    const visits = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, from: i * 100, to: i * 100 + 4000 }));
    const r = simulate(visits, 90000);
    expect(r.shownLog.length).toBe(30);
    expect(r.shownLog.every((s) => s.start >= 0)).toBe(true);
    const starts = r.shownLog.map((s) => s.start);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    const lastWait = r.shownLog[29].start - r.shownLog[29].enq;
    console.log(`  30 serentak: maks ${r.maxSlots} kartu bersamaan, siswa ke-30 menunggu ${(lastWait / 1000).toFixed(1)} dtk`);
    expect(r.maxSlots).toBeLessThanOrEqual(6);
    expect(lastWait).toBeLessThan(15000);
  });

  test('simulasi pagi: 300 siswa dalam 30 menit, 15% cek ulang, 5% nongkrong', () => {
    let seed = 13;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const visits: Visit[] = [];
    let t = 0;
    for (let i = 0; i < 300; i++) {
      // rombongan: 30% kemungkinan datang bareng sebelumnya
      t += rnd() < 0.3 ? rnd() * 800 : rnd() * 11000;
      const stay = 1500 + rnd() * 5000;
      visits.push({ id: `s${i}`, from: Math.round(t), to: Math.round(t + stay) });
      if (rnd() < 0.15) {
        const back = t + 20000 + rnd() * 60000;
        visits.push({ id: `s${i}`, from: Math.round(back), to: Math.round(back + 3000) });
        visits.push({ id: `s${i}`, from: Math.round(back + 30000), to: Math.round(back + 33000) }); // cek ke-3 diabaikan
      }
      if (rnd() < 0.05) visits.push({ id: `s${i}`, from: Math.round(t + stay + 6000), to: Math.round(t + stay + 120000) });
    }
    const end = Math.round(t + 200000);
    const r = simulate(visits, end);
    const perStudent = new Map<string, number>();
    r.shownLog.forEach((s) => perStudent.set(s.id, (perStudent.get(s.id) ?? 0) + 1));
    const waits = r.shownLog.map((s) => s.start - s.enq).sort((a, b) => a - b);
    const p95 = waits[Math.floor(waits.length * 0.95)];
    const max = waits[waits.length - 1];
    const stageTime: Record<string, number> = {};
    r.stages.forEach(([at, st], i) => {
      const next = r.stages[i + 1]?.[0] ?? end;
      stageTime[st] = (stageTime[st] ?? 0) + (next - at);
    });
    console.log(
      `  pagi: ${r.recorded.size} siswa tercatat, ${r.shownLog.length} kartu, cek ulang ${r.shownLog.filter((s) => s.already).length}, ` +
        `tunggu antrean p95 ${(p95 / 1000).toFixed(1)}s / maks ${(max / 1000).toFixed(1)}s, ` +
        `porsi layar: absen ${Math.round((stageTime.active ?? 0) / 1000)}s, galeri ${Math.round((stageTime.gallery ?? 0) / 1000)}s, papan ${Math.round((stageTime.board ?? 0) / 1000)}s`
    );
    expect(r.recorded.size).toBe(300);
    expect(Math.max(...perStudent.values())).toBeLessThanOrEqual(2);
    expect(max).toBeLessThan(6000);
  });
});
