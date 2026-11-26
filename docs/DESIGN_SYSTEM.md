# Design System — TilasHadir

## 1. Palet Warna

| Token / Peran | Hex | Penggunaan |
|---|---|---|
| **Brand Primary** (`--color-brand-primary`) | `#2362E4` | CTA utama, item navigasi aktif, kartu hero kehadiran, fokus ring |
| **Brand Hover** (`--color-brand-hover`) | `#0D3AD5` / `#1a52c8` | State `:hover` / `:active` tombol utama |
| **Brand Soft** (`--color-brand-soft`) | `#A1D1F8` | Aksen halus & highlight |
| **App Shell Canvas** | `#F0F2F8` | Latar belakang utama workspace setelah login |
| **Surface Canvas** (`--color-surface-canvas`) | `#F9F9FA` | Latar dasar dokumen & permukaan sekunder |
| **Dark Sidebar / Banner** | `#0F172A` / `#0a1628` | Sidebar navigasi gelap & panel ilustrasi login |
| **Primary Ink** | `#0F172A` / `#242426` | Judul dan teks utama di permukaan terang |
| **Secondary Ink** | `slate-500` / `slate-600` | Subjudul, metadata, label (menjaga kontras >= 4.5:1 pada latar putih) |
| **Sidebar Secondary Ink** | `slate-300` / `slate-400` | Teks navigasi tidak aktif & metadata pada `#0F172A` |

### Warna Semantik Status Absensi (`StatusIndicator.tsx`)
- **Hadir**: `emerald-50` / `emerald-700` / border `emerald-200/80`
- **Terlambat**: `amber-50` / `amber-700` / border `amber-200/80`
- **Izin**: `sky-50` / `sky-700` / border `sky-200/80`
- **Sakit**: `orange-50` / `orange-700` / border `orange-200/80`
- **Alpa**: `rose-50` / `rose-700` / border `rose-200/80`

## 2. Tipografi (`src/index.css`)

- **Display (`h1`–`h4`)**: `"Plus Jakarta Sans", system-ui, sans-serif`
- **Body / UI**: `"DM Sans", system-ui, sans-serif`
- **Angka / Jam / NIS / Persentase**: `"JetBrains Mono", ui-monospace, monospace` + `.tabular-nums` (`font-variant-numeric: tabular-nums`) agar kolom tabel dan metrik sejajar rapi.

## 3. Bentuk, Radius & Elevasi

- **Kartu & Modal**: `rounded-2xl` (panel utama login `rounded-3xl`), border `border-slate-200/80`, bayangan halus `shadow-sm shadow-slate-100`.
- **Input & Tombol**: `rounded-xl` (form login `rounded-2xl`), tinggi minimal `min-h-[40px]`–`min-h-[48px]` untuk kenyamanan klik dan sentuh.

## 4. Aksesibilitas & Mobile-Native Baseline

- **Fokus Keyboard**: `:focus-visible` dengan outline `2px solid #2362E4` dan `outline-offset: 2px`.
- **Gerakan Terbatas**: `@media (prefers-reduced-motion: reduce)` menonaktifkan durasi animasi/transisi dan menghentikan marquee berita.
- **Mobile-Native (`src/index.css`, `index.html`)**:
  - `viewport-fit=cover, interactive-widget=resizes-content`
  - `-webkit-tap-highlight-color: transparent` + feedback `:active`
  - `touch-action: manipulation` dan `user-select: none` hanya pada elemen kontrol (`button`, `[role="button"]`)
  - `@media (pointer: coarse)` memaksa `input, textarea, select { font-size: 16px }` agar iOS tidak auto-zoom
  - Aturan `:hover` kustom dibungkus `@media (hover: hover) and (pointer: fine)`
