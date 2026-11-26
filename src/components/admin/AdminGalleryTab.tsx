import { useRef, useState } from 'react';
import { Check, Edit3, Loader2, Trash2, Upload } from 'lucide-react';
import {
  createGalleryPhoto,
  deleteGalleryPhoto,
  updateGalleryPhoto,
} from '../../lib/dataService';
import type { GalleryPhoto } from '../../types/attendance';
import type { AdminFeedback } from './AdminStudentsTab';

interface AdminGalleryTabProps {
  ownerId: string;
  galleryPhotos: GalleryPhoto[];
  authorizedTeachers: string[];
  onFeedback: (feedback: AdminFeedback | null) => void;
}

async function compressGalleryImage(file: File): Promise<string> {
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

  let maxDim = 960;
  let quality = 0.8;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');
    ctx.drawImage(img, 0, 0, width, height);
    const out = canvas.toDataURL('image/jpeg', quality);
    if (out.length <= 320000) {
      return out;
    }
    quality = Math.max(0.45, quality - 0.1);
    maxDim = Math.round(maxDim * 0.82);
  }

  throw new Error('Ukuran gambar terlalu besar setelah dikompresi. Pilih gambar lain.');
}

/** Tab manajemen galeri dokumentasi kegiatan sekolah untuk halaman kiosk & layar TV. */
export function AdminGalleryTab({
  ownerId,
  galleryPhotos,
  authorizedTeachers,
  onFeedback,
}: AdminGalleryTabProps) {
  const [editingGallery, setEditingGallery] = useState<GalleryPhoto | null>(null);
  const [galleryTitle, setGalleryTitle] = useState('');
  const [galleryCaption, setGalleryCaption] = useState('');
  const [galleryImageUrl, setGalleryImageUrl] = useState('');
  const [galleryOrder, setGalleryOrder] = useState(1);
  const [galleryActive, setGalleryActive] = useState(true);
  const [savingGallery, setSavingGallery] = useState(false);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const galleryFileRef = useRef<HTMLInputElement | null>(null);

  function resetGalleryForm() {
    setEditingGallery(null);
    setGalleryTitle('');
    setGalleryCaption('');
    setGalleryImageUrl('');
    setGalleryOrder(galleryPhotos.length + 1);
    setGalleryActive(true);
    if (galleryFileRef.current) galleryFileRef.current.value = '';
  }

  function startEditGallery(item: GalleryPhoto) {
    setEditingGallery(item);
    setGalleryTitle(item.title);
    setGalleryCaption(item.caption);
    setGalleryImageUrl(item.imageDataUrl);
    setGalleryOrder(item.order);
    setGalleryActive(item.active);
  }

  async function handleGalleryFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    onFeedback(null);
    setCompressingPhoto(true);
    try {
      const compressed = await compressGalleryImage(file);
      setGalleryImageUrl(compressed);
      if (!galleryTitle.trim()) {
        const cleanFileName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (cleanFileName.length >= 2) {
          setGalleryTitle(cleanFileName.slice(0, 80));
        }
      }
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses file foto.',
      });
    } finally {
      setCompressingPhoto(false);
    }
  }

  async function handleSaveGallery(e: React.FormEvent) {
    e.preventDefault();
    onFeedback(null);
    if (galleryTitle.trim().length < 2) {
      onFeedback({ type: 'err', text: 'Judul kegiatan minimal 2 karakter.' });
      return;
    }
    if (galleryImageUrl.trim().length < 10) {
      onFeedback({
        type: 'err',
        text: 'Unggah file foto kegiatan atau masukkan URL gambar yang valid.',
      });
      return;
    }

    setSavingGallery(true);
    try {
      if (editingGallery) {
        await updateGalleryPhoto(editingGallery.id, {
          title: galleryTitle,
          caption: galleryCaption,
          imageDataUrl: galleryImageUrl,
          active: galleryActive,
          order: galleryOrder,
        });
        onFeedback({ type: 'ok', text: 'Foto galeri kegiatan berhasil diperbarui.' });
      } else {
        await createGalleryPhoto(ownerId, {
          title: galleryTitle,
          caption: galleryCaption,
          imageDataUrl: galleryImageUrl,
          active: galleryActive,
          order: galleryOrder,
          authorizedTeacherEmails: authorizedTeachers,
        });
        onFeedback({
          type: 'ok',
          text: 'Foto kegiatan berhasil ditambahkan dan tampil pada galeri di halaman absen.',
        });
      }
      resetGalleryForm();
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan foto kegiatan.',
      });
    } finally {
      setSavingGallery(false);
    }
  }

  async function handleToggleGalleryActive(item: GalleryPhoto) {
    onFeedback(null);
    try {
      await updateGalleryPhoto(item.id, {
        title: item.title,
        caption: item.caption,
        imageDataUrl: item.imageDataUrl,
        active: !item.active,
        order: item.order,
      });
      onFeedback({
        type: 'ok',
        text: `Foto "${item.title}" ${!item.active ? 'ditampilkan' : 'disembunyikan'} di halaman absen.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status foto.',
      });
    }
  }

  async function handleDeleteGallery(item: GalleryPhoto) {
    onFeedback(null);
    try {
      await deleteGalleryPhoto(item.id);
      if (editingGallery?.id === item.id) resetGalleryForm();
      onFeedback({ type: 'ok', text: `Foto "${item.title}" telah dihapus dari galeri.` });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus foto galeri.',
      });
    }
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSaveGallery}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-w-3xl"
      >
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#242426]">
            {editingGallery
              ? 'Edit Foto Kegiatan Sekolah'
              : 'Tambah Foto Kegiatan Sekolah'}
          </h2>
          <p className="text-xs text-slate-500">
            Unggah foto dokumentasi kegiatan sekolah (JPG/PNG/WebP). Foto akan dikompresi otomatis dan langsung tampil di bagian Galeri Foto pada Halaman Absen.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="sm:col-span-3 space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Judul Kegiatan
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={galleryTitle}
              onChange={(e) => setGalleryTitle(e.target.value)}
              placeholder="Contoh: Upacara Hari Senin, Praktikum Lab Komputer, LKS"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Urutan Tampil
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              required
              value={galleryOrder}
              onChange={(e) => setGalleryOrder(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-700">
            Pilih Foto Kegiatan (Upload dari Komputer/HP)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={galleryFileRef}
              type="file"
              accept="image/*"
              onChange={handleGalleryFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => galleryFileRef.current?.click()}
              disabled={compressingPhoto}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-xl transition-colors"
            >
              {compressingPhoto ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {compressingPhoto ? 'Mengompresi Foto...' : 'Pilih File Foto'}
            </button>
            <span className="text-xs text-slate-500">
              atau tempel URL gambar di bawah ini
            </span>
          </div>

          <input
            type="text"
            value={galleryImageUrl.startsWith('data:') ? '' : galleryImageUrl}
            onChange={(e) => setGalleryImageUrl(e.target.value)}
            placeholder={
              galleryImageUrl.startsWith('data:')
                ? 'Foto terunggah siap disimpan (klik Pilih File Foto untuk mengganti)'
                : 'https://contoh.sch.id/foto-kegiatan.jpg'
            }
            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          />

          {galleryImageUrl && (
            <div className="mt-2 flex items-start gap-4 p-3 bg-[#F9F9FA] border border-slate-200 rounded-xl">
              <img
                src={galleryImageUrl}
                alt="Pratinjau foto kegiatan"
                className="w-36 h-24 object-cover rounded-lg border border-slate-200 bg-white shrink-0"
                referrerPolicy="no-referrer"
              />
              <div className="space-y-1 text-xs text-slate-600 min-w-0">
                <div className="font-medium text-slate-800">
                  Pratinjau Foto Kegiatan
                </div>
                <div>
                  Ukuran data:{' '}
                  <span className="font-mono tabular-nums">
                    {Math.round(galleryImageUrl.length / 1024)} KB
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGalleryImageUrl('');
                    if (galleryFileRef.current) galleryFileRef.current.value = '';
                  }}
                  className="text-red-600 hover:underline font-medium"
                >
                  Hapus pilihan foto
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-medium text-slate-700">
              Keterangan Singkat (Opsional)
            </label>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {galleryCaption.length}/200
            </span>
          </div>
          <textarea
            rows={2}
            maxLength={200}
            value={galleryCaption}
            onChange={(e) => setGalleryCaption(e.target.value)}
            placeholder="Contoh: Kegiatan pembinaan karakter dan kedisiplinan siswa SMKN 13 Bandung."
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={galleryActive}
              onChange={(e) => setGalleryActive(e.target.checked)}
              className="rounded border-slate-300 text-[#2362E4] focus:ring-[#2362E4]"
            />
            Tampilkan di halaman absen
          </label>

          <div className="flex items-center gap-3">
            {editingGallery && (
              <button
                type="button"
                onClick={resetGalleryForm}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-xl"
              >
                Batal Edit
              </button>
            )}
            <button
              type="submit"
              disabled={savingGallery || compressingPhoto}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2362E4] hover:bg-[#0D3AD5] disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap"
            >
              {savingGallery ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              {editingGallery ? 'Simpan Perubahan Foto' : 'Simpan ke Galeri'}
            </button>
          </div>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#242426] tabular-nums">
            Daftar Foto Galeri Kegiatan ({galleryPhotos.length})
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Tampil: {galleryPhotos.filter((g) => g.active).length}
          </span>
        </div>

        {galleryPhotos.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-800">
              Belum ada foto kegiatan tersimpan
            </p>
            <p className="text-xs text-slate-500">
              Unggah foto kegiatan sekolah melalui formulir di atas agar muncul di galeri halaman absen.
            </p>
          </div>
        ) : (
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {galleryPhotos.map((item) => (
              <div
                key={item.id}
                className="border border-slate-200 rounded-2xl overflow-hidden bg-[#F9F9FA] flex flex-col"
              >
                <div className="aspect-[16/10] bg-slate-200 overflow-hidden relative">
                  <img
                    src={item.imageDataUrl}
                    alt={item.title}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <span
                    className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 text-[11px] font-medium rounded-full ${
                      item.active
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800/80 text-white'
                    }`}
                  >
                    {item.active ? 'Ditampilkan' : 'Disembunyikan'}
                  </span>
                  <span className="absolute top-2.5 right-2.5 px-2 py-0.5 text-[11px] font-mono tabular-nums bg-slate-900/75 text-white rounded-full">
                    #{item.order}
                  </span>
                </div>

                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-[#242426] truncate">
                      {item.title}
                    </h3>
                    {item.caption && (
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {item.caption}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => handleToggleGalleryActive(item)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {item.active ? 'Sembunyikan' : 'Tampilkan'}
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEditGallery(item)}
                        className="p-2 text-slate-500 hover:text-[#2362E4] rounded-lg transition-colors"
                        aria-label={`Edit foto ${item.title}`}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGallery(item)}
                        className="p-2 text-slate-500 hover:text-red-600 rounded-lg transition-colors"
                        aria-label={`Hapus foto ${item.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
