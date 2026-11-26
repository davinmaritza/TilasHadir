import { Newspaper, Pause, Play } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { NewsItem, SchoolSettings } from '../types/attendance';

interface NewsTickerProps {
  settings: SchoolSettings;
  activeStudentCount: number;
  todayPresentCount: number;
  newsItems?: NewsItem[];
}

export function NewsTicker({
  settings,
  activeStudentCount,
  todayPresentCount,
  newsItems = [],
}: NewsTickerProps) {
  const [paused, setPaused] = useState(false);

  const tickerEntries = useMemo(() => {
    const customActive = newsItems
      .filter((item) => item.active && item.content.trim().length > 0)
      .sort((a, b) => a.order - b.order);

    if (customActive.length > 0) {
      return [
        ...customActive.map((item) =>
          item.title.trim()
            ? `${item.title.trim()}: ${item.content.trim()}`
            : item.content.trim()
        ),
        `Rekap kehadiran hari ini: ${todayPresentCount} dari ${activeStudentCount} siswa aktif tercatat hadir.`,
      ];
    }

    return [
      `Selamat datang di Portal Absensi Wajah ${settings.schoolName} — Jurusan ${settings.department}.`,
      `Jadwal resmi sekolah: Absen masuk pukul ${settings.entryTime} WIB, batas keterlambatan ${settings.lateCutoffTime} WIB, dan absen pulang pukul ${settings.exitTime} WIB.`,
      `Rekap kehadiran hari ini: ${todayPresentCount} dari ${activeStudentCount} siswa aktif telah tercatat hadir melalui sistem biometrik wajah.`,
      'Siswa diharapkan melepas masker dan menghadap lurus ke kamera saat melakukan pemindaian absen masuk maupun absen pulang.',
      'Dukungan konektivitas digital pelajar bersama Telkomsel by.U untuk mendukung pembelajaran dan kegiatan praktik Rekayasa Perangkat Lunak di SMKN 13 Bandung.',
    ];
  }, [
    newsItems,
    settings.schoolName,
    settings.department,
    settings.entryTime,
    settings.lateCutoffTime,
    settings.exitTime,
    todayPresentCount,
    activeStudentCount,
  ]);

  return (
    <footer
      aria-label="Informasi berita sekolah"
      className="bg-white border-t border-slate-200 shrink-0"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-11 flex items-center gap-3">
        <div className="inline-flex items-center gap-2 pr-3 border-r border-slate-200 shrink-0">
          <Newspaper className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
          <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
            Berita & Info
          </span>
        </div>

        <div className="news-marquee-wrapper flex-1 min-w-0 overflow-hidden">
          <div
            className={`animate-news-marquee items-center ${
              paused ? 'is-paused' : ''
            }`}
          >
            {[0, 1].map((dupIndex) => (
              <div
                key={dupIndex}
                aria-hidden={dupIndex === 1}
                className="flex items-center shrink-0"
              >
                {tickerEntries.map((entry, idx) => (
                  <span
                    key={`${dupIndex}-${idx}`}
                    className="inline-flex items-center text-xs text-slate-700 whitespace-nowrap"
                  >
                    <span>{entry}</span>
                    <span
                      aria-hidden="true"
                      className="mx-5 text-slate-300 font-semibold"
                    >
                      ·
                    </span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPaused((prev) => !prev)}
          aria-pressed={paused}
          aria-label={paused ? 'Lanjutkan teks berjalan' : 'Jedakan teks berjalan'}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          {paused ? (
            <>
              <Play className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Putar</span>
            </>
          ) : (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Jeda</span>
            </>
          )}
        </button>
      </div>
    </footer>
  );
}
