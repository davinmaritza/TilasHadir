import { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Clock,
  Handshake,
  ImagePlus,
  Loader2,
  Palette,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  createDisplayItem,
  deleteDisplayItem,
  updateDisplayItem,
  type DisplayPayload,
} from '../lib/dataService';
import type { DisplayItem, DisplayKind, DisplayStatus } from '../types/attendance';

export const DAY_NAMES = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

const KINDS: Array<{ kind: DisplayKind; label: string; icon: typeof Clock; hint: string }> = [
  { kind: 'schedule', label: 'Jadwal Pelajaran', icon: Clock, hint: 'Jadwal per hari. Jam yang sedang berlangsung otomatis disorot di TV.' },
  { kind: 'agenda', label: 'Agenda', icon: CalendarDays, hint: 'Acara sekolah. TV menampilkan 3 agenda terdekat mulai hari ini.' },
  { kind: 'achievement', label: 'Prestasi', icon: Trophy, hint: 'Prestasi siswa, boleh dengan foto dokumentasi. Bergantian tampil di TV.' },
  { kind: 'sponsor', label: 'Sponsor', icon: Handshake, hint: 'Banner sponsor (gambar wajib). Gunakan gambar lebar, mis. 1600×400.' },
  { kind: 'artwork', label: 'Karya Siswa', icon: Palette, hint: 'Karya siswa yang tampil di TV. Nanti kiriman via QR masuk ke sini sebagai "Menunggu" untuk disetujui.' },
];

const STATUS_LABEL: Record<DisplayStatus, string> = { pending: 'Menunggu', approved: 'Disetujui', rejected: 'Ditolak' };

async function compressImage(file: File, maxDim: number): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('File bukan gambar yang valid.'));
    image.src = dataUrl;
  });
  let dim = maxDim;
  let quality = 0.85;
  for (let i = 0; i < 6; i++) {
    const scale = Math.min(1, dim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL('image/jpeg', quality);
    if (out.length <= 1_200_000) return out;
    quality = Math.max(0.5, quality - 0.1);
    dim = Math.round(dim * 0.85);
  }
  throw new Error('Gambar terlalu besar, coba gambar lain.');
}

interface FormState {
  id: string | null;
  title: string;
  body: string;
  image: string;
  eventDate: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  status: DisplayStatus;
  active: boolean;
  order: number;
}

const emptyForm = (kind: DisplayKind, day: number): FormState => ({
  id: null,
  title: '',
  body: '',
  image: '',
  eventDate: '',
  dayOfWeek: day,
  startTime: kind === 'schedule' ? '07:00' : '',
  endTime: kind === 'schedule' ? '08:30' : '',
  status: 'approved',
  active: true,
  order: 1,
});

const inputCls =
  'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700';
const labelCls = 'block text-xs font-medium text-slate-700';

export function AdminDisplayContent({ items }: { items: DisplayItem[] }) {
  const todayDow = ((new Date().getDay() + 6) % 7) + 1;
  const [kind, setKind] = useState<DisplayKind>('schedule');
  const [dayFilter, setDayFilter] = useState<number>(todayDow > 5 ? 1 : todayDow);
  const [form, setForm] = useState<FormState>(() => emptyForm('schedule', todayDow > 5 ? 1 : todayDow));
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const meta = KINDS.find((k) => k.kind === kind)!;
  const list = useMemo(
    () => items.filter((i) => i.kind === kind && (kind !== 'schedule' || i.dayOfWeek === dayFilter)),
    [items, kind, dayFilter]
  );
  const counts = useMemo(() => {
    const c: Partial<Record<DisplayKind, number>> = {};
    items.forEach((i) => (c[i.kind] = (c[i.kind] ?? 0) + 1));
    return c;
  }, [items]);
  const pendingArtwork = items.filter((i) => i.kind === 'artwork' && i.status === 'pending').length;

  function switchKind(k: DisplayKind) {
    setKind(k);
    setForm(emptyForm(k, dayFilter));
    setMsg(null);
  }

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function edit(item: DisplayItem) {
    setForm({
      id: item.id,
      title: item.title,
      body: item.body,
      image: item.imageUrl,
      eventDate: item.eventDate,
      dayOfWeek: item.dayOfWeek ?? dayFilter,
      startTime: item.startTime,
      endTime: item.endTime,
      status: item.status,
      active: item.active,
      order: item.order,
    });
    setMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toPayload(f: FormState, k: DisplayKind): DisplayPayload {
    return {
      kind: k,
      title: f.title,
      body: f.body,
      imageDataUrl: f.image,
      eventDate: f.eventDate,
      dayOfWeek: k === 'schedule' ? f.dayOfWeek : null,
      startTime: f.startTime,
      endTime: f.endTime,
      status: f.status,
      active: f.active,
      order: f.order,
    };
  }

  async function handleImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      set('image', await compressImage(file, kind === 'sponsor' ? 1800 : 1280));
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Gagal memproses gambar.' });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      if (form.id) await updateDisplayItem(form.id, toPayload(form, kind));
      else await createDisplayItem(toPayload(form, kind));
      setMsg({ ok: true, text: form.id ? 'Perubahan disimpan. Layar TV ikut berubah otomatis.' : 'Konten ditambahkan ke Layar TV.' });
      if (kind === 'schedule') {
        // Lanjut isi jam berikutnya: jam mulai = jam selesai sebelumnya
        setForm({ ...emptyForm(kind, form.dayOfWeek), startTime: form.endTime, endTime: '', order: form.order + 1 });
      } else {
        setForm(emptyForm(kind, dayFilter));
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Gagal menyimpan konten.' });
    } finally {
      setSaving(false);
    }
  }

  async function quickUpdate(item: DisplayItem, patch: Partial<FormState>) {
    setBusyId(item.id);
    try {
      const base: FormState = {
        id: item.id,
        title: item.title,
        body: item.body,
        image: item.imageUrl,
        eventDate: item.eventDate,
        dayOfWeek: item.dayOfWeek ?? 1,
        startTime: item.startTime,
        endTime: item.endTime,
        status: item.status,
        active: item.active,
        order: item.order,
      };
      await updateDisplayItem(item.id, toPayload({ ...base, ...patch }, item.kind));
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Gagal memperbarui konten.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: DisplayItem) {
    if (busyId) return;
    setBusyId(item.id);
    try {
      await deleteDisplayItem(item.id);
      if (form.id === item.id) setForm(emptyForm(kind, dayFilter));
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Gagal menghapus konten.' });
    } finally {
      setBusyId(null);
    }
  }

  const needsImage = kind === 'achievement' || kind === 'sponsor' || kind === 'artwork';

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Konten Layar TV (mode idle)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tampil di Mode Layar TV setelah 10 menit tidak ada siswa absen. Pengumuman diambil dari menu{' '}
            <b>Kelola Berita</b>, foto dokumentasi dari <b>Galeri Kegiatan</b>.
          </p>
        </div>
        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {KINDS.map(({ kind: k, label, icon: Icon }) => (
            <button
              key={k}
              type="button"
              onClick={() => switchKind(k)}
              className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                kind === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
              <span className="font-mono text-[10px] text-slate-400">{counts[k] ?? 0}</span>
              {k === 'artwork' && pendingArtwork > 0 && (
                <span className="px-1.5 rounded-full bg-amber-500 text-white text-[10px] font-semibold">{pendingArtwork}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div
          className={`p-3.5 rounded-xl border text-sm ${
            msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
        {/* Form */}
        <form onSubmit={handleSubmit} className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {form.id ? `Edit ${meta.label}` : `Tambah ${meta.label}`}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{meta.hint}</p>
          </div>

          {kind === 'schedule' && (
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className={labelCls} htmlFor="dc-day">Hari</label>
                <select id="dc-day" className={inputCls} value={form.dayOfWeek} onChange={(e) => set('dayOfWeek', Number(e.target.value))}>
                  {DAY_NAMES.slice(1).map((d, i) => (
                    <option key={d} value={i + 1}>{d}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className={labelCls} htmlFor="dc-start">Mulai</label>
                <input id="dc-start" type="time" required className={inputCls} value={form.startTime} onChange={(e) => set('startTime', e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls} htmlFor="dc-end">Selesai</label>
                <input id="dc-end" type="time" required className={inputCls} value={form.endTime} onChange={(e) => set('endTime', e.target.value)} />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className={labelCls} htmlFor="dc-title">
              {kind === 'schedule' ? 'Mata pelajaran / kegiatan' : kind === 'sponsor' ? 'Nama sponsor' : kind === 'artwork' ? 'Judul karya' : 'Judul'}
            </label>
            <input
              id="dc-title"
              required
              maxLength={120}
              className={inputCls}
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
              placeholder={
                kind === 'schedule'
                  ? 'Contoh: Matematika, Istirahat, Produktif TKJ'
                  : kind === 'agenda'
                    ? 'Contoh: Rapat Orang Tua'
                    : kind === 'achievement'
                      ? 'Contoh: Juara 1 LKS Jaringan Komputer Tingkat Kota'
                      : kind === 'sponsor'
                        ? 'Contoh: Telkomsel by.U'
                        : 'Contoh: Poster Hari Guru'
              }
            />
          </div>

          {(kind === 'agenda' || kind === 'achievement') && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className={labelCls} htmlFor="dc-date">Tanggal{kind === 'achievement' ? ' (opsional)' : ''}</label>
                <input id="dc-date" type="date" required={kind === 'agenda'} className={inputCls} value={form.eventDate} onChange={(e) => set('eventDate', e.target.value)} />
              </div>
              {kind === 'agenda' && (
                <div className="space-y-1.5">
                  <label className={labelCls} htmlFor="dc-time">Jam (opsional)</label>
                  <input id="dc-time" type="time" className={inputCls} value={form.startTime} onChange={(e) => set('startTime', e.target.value)} />
                </div>
              )}
            </div>
          )}

          {kind !== 'sponsor' && (
            <div className="space-y-1.5">
              <label className={labelCls} htmlFor="dc-body">
                {kind === 'schedule' ? 'Keterangan (opsional)' : kind === 'achievement' ? 'Nama siswa · kelas (opsional)' : kind === 'artwork' ? 'Pembuat · kelas / deskripsi' : 'Keterangan (opsional)'}
              </label>
              <textarea
                id="dc-body"
                rows={kind === 'schedule' ? 1 : 2}
                maxLength={400}
                className={inputCls}
                value={form.body}
                onChange={(e) => set('body', e.target.value)}
                placeholder={kind === 'achievement' ? 'Rahmat Hidayat (XII TKJ 1)' : kind === 'schedule' ? 'Contoh: Lab Komputer' : ''}
              />
            </div>
          )}

          {needsImage && (
            <div className="space-y-1.5">
              <span className={labelCls}>
                {kind === 'sponsor' ? 'Banner sponsor (wajib)' : 'Foto (opsional)'}
              </span>
              <div className="flex items-center gap-3">
                <div className={`shrink-0 bg-slate-100 border border-slate-200 rounded-lg overflow-hidden grid place-items-center ${kind === 'sponsor' ? 'w-40 h-14' : 'w-20 h-20'}`}>
                  {form.image ? (
                    <img src={form.image} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <ImagePlus className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer w-fit">
                    <ImagePlus className="w-3.5 h-3.5" />
                    {form.image ? 'Ganti gambar' : 'Pilih gambar'}
                    <input type="file" accept="image/*" className="hidden" onChange={handleImage} />
                  </label>
                  {form.image && kind !== 'sponsor' && (
                    <button type="button" onClick={() => set('image', '')} className="text-xs text-red-600 hover:underline w-fit">
                      Hapus gambar
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className={labelCls} htmlFor="dc-order">Urutan</label>
              <input id="dc-order" type="number" min={0} max={10000} className={`${inputCls} font-mono`} value={form.order} onChange={(e) => set('order', Number(e.target.value))} />
            </div>
            {kind === 'artwork' ? (
              <div className="space-y-1.5">
                <label className={labelCls} htmlFor="dc-status">Status</label>
                <select id="dc-status" className={inputCls} value={form.status} onChange={(e) => set('status', e.target.value as DisplayStatus)}>
                  <option value="approved">Disetujui (tampil)</option>
                  <option value="pending">Menunggu</option>
                  <option value="rejected">Ditolak</option>
                </select>
              </div>
            ) : (
              <label className="flex items-center gap-2 text-sm text-slate-700 self-end pb-2">
                <input type="checkbox" checked={form.active} onChange={(e) => set('active', e.target.checked)} />
                Tampilkan di TV
              </label>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : form.id ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {form.id ? 'Simpan Perubahan' : 'Tambah'}
            </button>
            {form.id && (
              <button
                type="button"
                onClick={() => setForm(emptyForm(kind, dayFilter))}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Batal
              </button>
            )}
          </div>
        </form>

        {/* Daftar */}
        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Daftar {meta.label}</h3>
            {kind === 'schedule' && (
              <div className="flex flex-wrap gap-1">
                {DAY_NAMES.slice(1, 7).map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setDayFilter(i + 1);
                      if (!form.id) set('dayOfWeek', i + 1);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                      dayFilter === i + 1 ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            )}
          </div>

          {list.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Belum ada {meta.label.toLowerCase()}
              {kind === 'schedule' ? ` untuk hari ${DAY_NAMES[dayFilter]}` : ''}. Tambahkan lewat form di samping.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {list.map((item) => (
                <li key={item.id} className={`flex items-center gap-3 px-5 py-3 ${item.active ? '' : 'opacity-50'}`}>
                  {kind === 'schedule' ? (
                    <span className="font-mono text-xs tabular-nums text-slate-600 w-28 shrink-0">
                      {item.startTime} – {item.endTime}
                    </span>
                  ) : kind === 'agenda' ? (
                    <span className="w-12 h-12 shrink-0 rounded-lg bg-sky-100 text-sky-800 grid place-items-center text-center leading-none">
                      <span>
                        <b className="block text-base">{item.eventDate.slice(8, 10)}</b>
                        <small className="text-[10px] uppercase">
                          {new Date(`${item.eventDate}T00:00:00`).toLocaleDateString('id-ID', { month: 'short' })}
                        </small>
                      </span>
                    </span>
                  ) : (
                    <span className={`shrink-0 rounded-lg overflow-hidden bg-slate-100 grid place-items-center ${kind === 'sponsor' ? 'w-28 h-10' : 'w-12 h-12'}`}>
                      {item.imageUrl ? <img src={item.imageUrl} alt="" className="w-full h-full object-cover" /> : <ImagePlus className="w-4 h-4 text-slate-300" />}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-900 truncate">{item.title}</div>
                    {(item.body || item.source === 'qr') && (
                      <div className="text-xs text-slate-500 truncate">
                        {item.source === 'qr' ? `Kiriman QR · ${item.submitterName} ${item.submitterClass}`.trim() : item.body}
                      </div>
                    )}
                  </div>
                  {kind === 'artwork' && (
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                        item.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-700'
                          : item.status === 'pending'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {STATUS_LABEL[item.status]}
                    </span>
                  )}
                  <div className="flex items-center gap-1 shrink-0">
                    {kind === 'artwork' && item.status === 'pending' && (
                      <>
                        <button type="button" title="Setujui" disabled={busyId === item.id} onClick={() => quickUpdate(item, { status: 'approved' })} className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md">
                          <Check className="w-4 h-4" />
                        </button>
                        <button type="button" title="Tolak" disabled={busyId === item.id} onClick={() => quickUpdate(item, { status: 'rejected' })} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md">
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    {kind !== 'artwork' && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => quickUpdate(item, { active: !item.active })}
                        className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md"
                      >
                        {item.active ? 'Sembunyikan' : 'Tampilkan'}
                      </button>
                    )}
                    <button type="button" title="Edit" onClick={() => edit(item)} className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" title="Hapus" disabled={busyId === item.id} onClick={() => handleDelete(item)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-md">
                      {busyId === item.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
