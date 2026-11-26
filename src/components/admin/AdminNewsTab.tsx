import { useState } from 'react';
import { Check, Edit3, Loader2, Trash2 } from 'lucide-react';
import {
  createNewsItem,
  deleteNewsItem,
  seedSampleNews,
  updateNewsItem,
} from '../../lib/dataService';
import type { NewsItem } from '../../types/attendance';
import type { AdminFeedback } from './AdminStudentsTab';

interface AdminNewsTabProps {
  ownerId: string;
  newsItems: NewsItem[];
  authorizedTeachers: string[];
  onFeedback: (feedback: AdminFeedback | null) => void;
}

/** Tab manajemen berita running text sekolah. */
export function AdminNewsTab({
  ownerId,
  newsItems,
  authorizedTeachers,
  onFeedback,
}: AdminNewsTabProps) {
  const [editingNews, setEditingNews] = useState<NewsItem | null>(null);
  const [newsTitle, setNewsTitle] = useState('Info Sekolah');
  const [newsContent, setNewsContent] = useState('');
  const [newsOrder, setNewsOrder] = useState(1);
  const [newsActive, setNewsActive] = useState(true);
  const [savingNews, setSavingNews] = useState(false);
  const [seedingNews, setSeedingNews] = useState(false);

  function resetNewsForm() {
    setEditingNews(null);
    setNewsTitle('Info Sekolah');
    setNewsContent('');
    setNewsOrder(newsItems.length + 1);
    setNewsActive(true);
  }

  function startEditNews(item: NewsItem) {
    setEditingNews(item);
    setNewsTitle(item.title);
    setNewsContent(item.content);
    setNewsOrder(item.order);
    setNewsActive(item.active);
  }

  async function handleSaveNews(e: React.FormEvent) {
    e.preventDefault();
    onFeedback(null);
    if (newsTitle.trim().length < 2) {
      onFeedback({ type: 'err', text: 'Judul atau label berita minimal 2 karakter.' });
      return;
    }
    if (newsContent.trim().length < 5) {
      onFeedback({ type: 'err', text: 'Isi teks berita minimal 5 karakter.' });
      return;
    }

    setSavingNews(true);
    try {
      if (editingNews) {
        await updateNewsItem(editingNews.id, {
          title: newsTitle,
          content: newsContent,
          active: newsActive,
          order: newsOrder,
        });
        onFeedback({ type: 'ok', text: 'Berita running text berhasil diperbarui.' });
      } else {
        await createNewsItem(ownerId, {
          title: newsTitle,
          content: newsContent,
          active: newsActive,
          order: newsOrder,
          authorizedTeacherEmails: authorizedTeachers,
        });
        onFeedback({
          type: 'ok',
          text: 'Berita baru berhasil ditambahkan dan tampil pada running text bagian bawah.',
        });
      }
      resetNewsForm();
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan berita.',
      });
    } finally {
      setSavingNews(false);
    }
  }

  async function handleToggleNewsActive(item: NewsItem) {
    onFeedback(null);
    try {
      await updateNewsItem(item.id, {
        title: item.title,
        content: item.content,
        active: !item.active,
        order: item.order,
      });
      onFeedback({
        type: 'ok',
        text: `Berita "${item.title}" ${!item.active ? 'ditampilkan' : 'disembunyikan'} di running text.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status berita.',
      });
    }
  }

  async function handleDeleteNews(item: NewsItem) {
    onFeedback(null);
    try {
      await deleteNewsItem(item.id);
      if (editingNews?.id === item.id) resetNewsForm();
      onFeedback({ type: 'ok', text: `Berita "${item.title}" telah dihapus.` });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus berita.',
      });
    }
  }

  async function handleSeedSampleNews() {
    setSeedingNews(true);
    onFeedback(null);
    try {
      const count = await seedSampleNews(ownerId, authorizedTeachers);
      onFeedback({
        type: 'ok',
        text: `${count} berita contoh sekolah berhasil ditambahkan.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambahkan berita contoh.',
      });
    } finally {
      setSeedingNews(false);
    }
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSaveNews}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-w-3xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#242426]">
              {editingNews ? 'Edit Berita Running Text' : 'Tambah Berita / Pengumuman Baru'}
            </h2>
            <p className="text-xs text-slate-500">
              Berita yang berstatus Aktif akan langsung muncul di bilah informasi berjalan (running text) bagian bawah aplikasi.
            </p>
          </div>
          {newsItems.length === 0 && !editingNews && (
            <button
              type="button"
              onClick={handleSeedSampleNews}
              disabled={seedingNews}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              {seedingNews && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Isi Berita Contoh
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="sm:col-span-3 space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Judul / Label Berita
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={newsTitle}
              onChange={(e) => setNewsTitle(e.target.value)}
              placeholder="Contoh: Info Sekolah, Jadwal Ujian, Pengumuman RPL"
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
              value={newsOrder}
              onChange={(e) => setNewsOrder(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-medium text-slate-700">
              Isi Pengumuman Running Text
            </label>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {newsContent.length}/240
            </span>
          </div>
          <textarea
            rows={3}
            required
            minLength={5}
            maxLength={240}
            value={newsContent}
            onChange={(e) => setNewsContent(e.target.value)}
            placeholder="Tulis informasi berita yang akan berjalan di bagian bawah dashboard..."
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={newsActive}
              onChange={(e) => setNewsActive(e.target.checked)}
              className="rounded border-slate-300 text-[#2362E4] focus:ring-[#2362E4]"
            />
            Tampilkan di running text
          </label>

          <div className="flex items-center gap-3">
            {editingNews && (
              <button
                type="button"
                onClick={resetNewsForm}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-xl"
              >
                Batal Edit
              </button>
            )}
            <button
              type="submit"
              disabled={savingNews}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2362E4] hover:bg-[#0D3AD5] disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap"
            >
              {savingNews ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              {editingNews ? 'Simpan Perubahan Berita' : 'Tambah Berita'}
            </button>
          </div>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden max-w-4xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#242426] tabular-nums">
            Daftar Berita Running Text ({newsItems.length})
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Aktif: {newsItems.filter((n) => n.active).length}
          </span>
        </div>

        {newsItems.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-800">
              Belum ada berita kustom tersimpan
            </p>
            <p className="text-xs text-slate-500">
              Saat ini running text menampilkan informasi default SMKN 13 Bandung. Tambahkan berita di formulir atas untuk menyesuaikan isi berita.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {newsItems.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F9F9FA] transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      #{item.order}
                    </span>
                    <span className="text-sm font-semibold text-[#242426]">
                      {item.title}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        item.active ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {item.active ? 'Aktif' : 'Disembunyikan'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {item.content}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleNewsActive(item)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {item.active ? 'Sembunyikan' : 'Tampilkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEditNews(item)}
                    className="p-2 text-slate-500 hover:text-[#2362E4] rounded-lg transition-colors"
                    aria-label={`Edit berita ${item.title}`}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteNews(item)}
                    className="p-2 text-slate-500 hover:text-red-600 rounded-lg transition-colors"
                    aria-label={`Hapus berita ${item.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
