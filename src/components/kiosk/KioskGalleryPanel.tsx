import { ChevronLeft, ChevronRight, Images, Pause, Play, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { GalleryPhoto } from '../../types/attendance';

interface KioskGalleryPanelProps {
  photos: GalleryPhoto[];
  schoolName: string;
  isAdminUser: boolean;
  onManageGallery: () => void;
}

export function KioskGalleryPanel({
  photos,
  schoolName,
  isAdminUser,
  onManageGallery,
}: KioskGalleryPanelProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [slideshowPlaying, setSlideshowPlaying] = useState(true);
  const [slideshowHoverPaused, setSlideshowHoverPaused] = useState(false);

  const safeSlideIndex = photos.length > 0 ? slideIndex % photos.length : 0;

  useEffect(() => {
    if (!slideshowPlaying || slideshowHoverPaused || lightboxIndex !== null || photos.length <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % photos.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [slideshowPlaying, slideshowHoverPaused, lightboxIndex, photos.length]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    if (photos.length === 0) {
      setLightboxIndex(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % photos.length));
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + photos.length) % photos.length
        );
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxIndex, photos.length]);

  return (
    <>
      <section
        className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col"
        aria-label="Galeri Foto Kegiatan Sekolah"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Images className="w-4 h-4 text-[#2362E4] shrink-0" />
            <h2 className="text-sm font-semibold text-[#242426] truncate">
              Galeri Kegiatan Sekolah
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {photos.length > 1 && (
              <button
                type="button"
                onClick={() => setSlideshowPlaying((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                aria-label={
                  slideshowPlaying ? 'Jeda slideshow otomatis' : 'Putar slideshow otomatis'
                }
              >
                {slideshowPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{slideshowPlaying ? 'Jeda' : 'Putar'}</span>
              </button>
            )}
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {photos.length > 0 ? `${safeSlideIndex + 1}/${photos.length}` : '0 foto'}
            </span>
            {isAdminUser && (
              <button
                type="button"
                onClick={onManageGallery}
                className="px-2.5 py-1 text-[11px] font-medium text-[#2362E4] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap"
              >
                Kelola
              </button>
            )}
          </div>
        </div>

        {photos.length === 0 ? (
          <div className="p-8 text-center space-y-2 flex-1 flex flex-col items-center justify-center min-h-[280px]">
            <Images className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-700">Belum ada foto kegiatan sekolah</p>
            <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
              {isAdminUser
                ? 'Tambahkan dokumentasi kegiatan melalui Halaman Admin → Galeri Kegiatan.'
                : 'Admin sekolah dapat menambahkan dokumentasi kegiatan agar tampil di sini.'}
            </p>
            {isAdminUser && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onManageGallery}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2362E4] hover:bg-[#0D3AD5] rounded-xl transition-colors"
                >
                  <Images className="w-3.5 h-3.5" />
                  Tambah Foto Kegiatan
                </button>
              </div>
            )}
          </div>
        ) : (
          <div
            className="p-4 space-y-3"
            onMouseEnter={() => setSlideshowHoverPaused(true)}
            onMouseLeave={() => setSlideshowHoverPaused(false)}
          >
            <div className="relative h-[240px] sm:h-[290px] lg:h-[300px] rounded-xl overflow-hidden bg-slate-950 border border-slate-200">
              {photos.map((photo, index) => {
                const isCurrent = index === safeSlideIndex;
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setLightboxIndex(index)}
                    aria-hidden={!isCurrent}
                    tabIndex={isCurrent ? 0 : -1}
                    className={`absolute inset-0 w-full h-full text-left transition-opacity duration-700 ${
                      isCurrent ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                    }`}
                  >
                    <img
                      src={photo.imageDataUrl}
                      alt={photo.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent flex items-end p-4 sm:p-5">
                      <div className="space-y-1 text-white pr-12">
                        <h3 className="text-sm sm:text-base font-semibold leading-snug line-clamp-1">
                          {photo.title}
                        </h3>
                        {photo.caption && (
                          <p className="text-xs text-slate-200 line-clamp-2 leading-relaxed">
                            {photo.caption}
                          </p>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}

              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIndex((safeSlideIndex - 1 + photos.length) % photos.length)
                    }
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 p-1.5 rounded-full bg-slate-900/65 hover:bg-slate-900 text-white transition-colors"
                    aria-label="Slide sebelumnya"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIndex((safeSlideIndex + 1) % photos.length)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 p-1.5 rounded-full bg-slate-900/65 hover:bg-slate-900 text-white transition-colors"
                    aria-label="Slide berikutnya"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  <div className="absolute bottom-3.5 right-4 z-10 flex items-center gap-1.5">
                    {photos.map((photo, index) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setSlideIndex(index)}
                        aria-label={`Tampilkan slide ${index + 1}: ${photo.title}`}
                        className={`h-1.5 rounded-full transition-all ${
                          index === safeSlideIndex
                            ? 'w-5 bg-white'
                            : 'w-1.5 bg-white/50 hover:bg-white/80'
                        }`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>

            {photos.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {photos.map((photo, index) => {
                  const isCurrent = index === safeSlideIndex;
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => setSlideIndex(index)}
                      className={`shrink-0 flex items-center gap-2 p-1 pr-2.5 rounded-xl border text-left transition-colors ${
                        isCurrent
                          ? 'bg-blue-50 border-[#2362E4] text-blue-900'
                          : 'bg-[#F9F9FA] border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <img
                        src={photo.imageDataUrl}
                        alt={photo.title}
                        className="w-10 h-7 object-cover rounded-lg shrink-0 bg-slate-200"
                        referrerPolicy="no-referrer"
                      />
                      <span className="text-[11px] font-medium max-w-[110px] truncate">
                        {photo.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="mt-auto px-4 sm:px-5 py-3 bg-[#F9F9FA] border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between gap-2">
          <span>Dokumentasi {schoolName}</span>
          <span>Klik foto untuk memperbesar</span>
        </div>
      </section>

      {lightboxIndex !== null && photos[lightboxIndex] && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4 sm:p-6"
          onClick={() => setLightboxIndex(null)}
          role="dialog"
          aria-modal="true"
          aria-label={photos[lightboxIndex].title}
        >
          <div
            className="relative w-full max-w-4xl bg-white rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#242426] truncate">
                  {photos[lightboxIndex].title}
                </h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  Foto {lightboxIndex + 1} dari {photos.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-xl"
                aria-label="Tutup pratinjau foto"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative bg-slate-950 flex items-center justify-center max-h-[70vh]">
              <img
                src={photos[lightboxIndex].imageDataUrl}
                alt={photos[lightboxIndex].title}
                className="max-h-[70vh] w-auto object-contain"
                referrerPolicy="no-referrer"
              />

              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((lightboxIndex - 1 + photos.length) % photos.length)
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white transition-colors"
                    aria-label="Foto sebelumnya"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxIndex((lightboxIndex + 1) % photos.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white transition-colors"
                    aria-label="Foto berikutnya"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {photos[lightboxIndex].caption && (
              <div className="px-5 py-3.5 bg-[#F9F9FA] border-t border-slate-200 text-sm text-slate-700 leading-relaxed">
                {photos[lightboxIndex].caption}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
