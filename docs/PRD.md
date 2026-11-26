# Product Requirements Document (PRD) — TilasHadir

## 1. Ringkasan Produk

**TilasHadir** (Absensi Wajah SMKN 13 Bandung v2) adalah aplikasi presensi siswa berbasis pengenalan wajah melalui kamera laboratorium/kiosk dan panel laporan kehadiran untuk Admin serta Guru.

## 2. Masalah & Tujuan

- **Masalah**: Pencatatan absensi manual di kelas atau lab memakan waktu jam pelajaran dan menyulitkan rekap bulanan/periode per kelas.
- **Tujuan**:
  1. Mempercepat presensi harian siswa menggunakan kamera webcam (`check_in` dan `check_out`) tanpa perangkat biometrik khusus.
  2. Menyajikan pantauan kehadiran realtime di Dashboard dan layar TV sekolah (`TvKioskView`).
  3. Menghasilkan laporan harian, bulanan, dan periode siap cetak/arsip dalam format Excel (`.xlsx`), PDF, dan CSV.

## 3. Pengguna & Hak Akses

| Peran | Deskripsi | Hak Utama |
|---|---|---|
| **Administrator Utama** (`is_super_admin`) | Akun admin pertama (`admin`) yang diaktifkan saat setup awal | Semua hak Admin + mengelola akun/role admin lain |
| **Admin Sekolah** (`admin`) | Operator tata usaha / pengelola sistem | CRUD siswa, pendaftaran wajah 3 sudut, koreksi absensi manual, manajemen guru, berita, galeri, konten TV, pengaturan jam & threshold |
| **Guru Pengajar** (`teacher`) | Guru piket / pengajar lab | Membuka Kiosk Absensi (Masuk/Pulang), Mode Layar TV, Dashboard Laporan, ekspor laporan, ganti password sendiri |

## 4. Fitur Utama

1. **Autentikasi & Aktivasi Awal**
   - Halaman aktivasi Admin Utama otomatis muncul jika belum ada akun `admin` di database.
   - Login berbasis `username` dan `password` dengan proteksi brute-force lock.
2. **Kiosk Presensi Wajah (`CameraAttendanceView`)**
   - Mode **Absen Masuk** (`check_in`) dan **Absen Pulang** (`check_out`).
   - Deteksi wajah melalui webcam atau unggah foto, dicocokkan terhadap vektor 3 sudut (`front`, `right`, `left`).
   - Penentuan status `Hadir` atau `Terlambat` otomatis berdasarkan jam server (`Asia/Jakarta`) dan `late_cutoff_time`.
3. **Mode Layar TV (`TvKioskView`)**
   - Tampilan pasif untuk monitor/TV sekolah: kartu siswa yang baru absen, panel galeri foto kegiatan, papan informasi jadwal/agenda/prestasi (`TvInfoBoard`), dan ticker berita (`NewsTicker`).
4. **Dashboard & Ekspor Laporan (`DashboardView`)**
   - Ringkasan tingkat kehadiran harian, jumlah siswa aktif, hadir tepat waktu, sudah pulang, belum tercatat, serta rekap per kelas.
   - Filter tanggal, kelas, status (`Semua`, `Hadir`, `Terlambat`, `Izin`, `Sakit`, `Alpa`, `Belum Absen`), dan pencarian NIS/nama.
   - Ekspor laporan **Harian**, **Bulanan (matriks tanggal)**, dan **Periode** ke `.xlsx`, `.pdf`, dan `.csv`.
5. **Panel Admin (`AdminView`)**
   - 7 sub-tab: Siswa (termasuk `FaceEnrollModal` 3 sudut), Kehadiran (koreksi manual & backfill jam masuk), Pengguna, Konten Layar TV, Berita, Galeri, dan Pengaturan Sekolah.

## 5. Di Luar Cakupan v2

- Integrasi Firebase (sudah digantikan sepenuhnya oleh PostgreSQL 16).
- Aplikasi mobile native (React Native/Flutter); distribusi mobile menggunakan web app responsif dengan dukungan `mobile-native`.
