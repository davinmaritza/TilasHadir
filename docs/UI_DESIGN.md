# UI Design Specification — TilasHadir

## 1. Inventaris Layar & Komponen Utama

1. **Login & Aktivasi Admin (`src/components/layout/LoginView.tsx`)**
   - Layout split 2 kolom (`md:col-span-6` / `md:col-span-6`) pada `min-h-[100dvh]`.
   - Kiri: logo `TilasHadir v2` + `TelkomselByuLogo` (`flex-wrap`), badge kategori, form username/password dengan ikon, toggle visibilitas password, dan alert error `role="alert"`.
   - Kanan: panel gelap `#0a1628` dengan foto Lab RPL, pill fitur (`Kiosk Wajah`, `Laporan Excel & PDF`, `Realtime SSE`, `Panel Admin`), dan 3 kartu kapabilitas faktual (`3 Sudut`, `Excel & PDF`, `Realtime`).
2. **Shell Aplikasi (`src/components/layout/AppShell.tsx`)**
   - Desktop: sidebar gelap permanen (`#0F172A`, lebar `244px`) berisi logo sekolah, 5 menu navigasi (`Absen Masuk`, `Absen Pulang`, `Mode Layar TV`, `Dashboard Laporan`, `Halaman Admin` khusus admin), kartu profil user + indikator realtime, tombol `Ganti Password`, dan `Keluar Akun`.
   - Mobile (`< lg`): top header dengan tombol drawer, logo `TelkomselByuLogo`, tombol cepat pindah mode Absen Pulang/Masuk, dan drawer geser gelap dengan dukungan safe-area.
3. **Dashboard Kehadiran (`src/components/DashboardView.tsx`)**
   - Bar filter atas: pemilih tanggal, filter kelas, tombol `Unduh Laporan` (`ExportReportDialog`).
   - Baris metrik: kartu hero persentase kehadiran (gradien `#2362E4` -> `#1a52c8` dengan progress bar bertumpuk Hadir/Terlambat/Izin) + grid 2x2 KPI (`grid-cols-1 sm:grid-cols-2`).
   - Strip rekapitulasi per kelas & tabel riwayat absensi dengan filter chip status + pencarian NIS/nama.
4. **Kiosk Kamera (`src/components/CameraAttendanceView.tsx`)**
   - Umpan kamera dengan panduan oval, status pengenalan realtime, antrean hasil scan, serta modal pendaftaran wajah 3 sudut (`FaceEnrollModal.tsx`).
5. **Mode Layar TV (`src/components/TvKioskView.tsx`)**
   - Rotasi otomatis antara daftar hadir hari ini (`KioskTodayList`), galeri foto sekolah (`KioskGalleryPanel`), papan informasi (`TvInfoBoard`), dan ticker berita (`NewsTicker`).
6. **Panel Admin (`src/components/AdminView.tsx`)**
   - Navigasi sub-tab untuk Siswa, Kehadiran, Pengguna, Konten Layar TV (`AdminDisplayContent`), Berita, Galeri, dan Pengaturan.

## 2. Aturan Responsif & Touch

- Breakpoint mobile-first: grid 1 kolom di `< 640px`, 2 kolom di `sm`/`md`, dan multi-kolom di `lg`/`xl`.
- Target sentuh tombol minimal `40px`–`48px`; tabel panjang dibungkus `overflow-x-auto`.
- Input di layar sentuh dipastikan minimal `16px` agar browser mobile tidak melakukan zoom paksa saat fokus.
