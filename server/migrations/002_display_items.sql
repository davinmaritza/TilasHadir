-- ---------- Konten Layar TV (mode idle) ----------
-- Satu tabel untuk semua konten papan info:
--   schedule    = jadwal pelajaran per hari (day_of_week 1=Senin .. 7=Minggu, start_time-end_time)
--   agenda      = agenda/acara terdekat (event_date)
--   achievement = prestasi siswa (opsional foto)
--   sponsor     = banner sponsor (foto wajib)
--   artwork     = karya siswa (disiapkan untuk kiriman via QR; status pending -> approved)
CREATE TABLE display_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind            text NOT NULL CHECK (kind IN ('schedule', 'agenda', 'achievement', 'sponsor', 'artwork')),
  title           text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body            text NOT NULL DEFAULT '' CHECK (char_length(body) <= 400),
  image           bytea CHECK (image IS NULL OR octet_length(image) <= 3145728),
  image_mime      text,
  event_date      date,
  day_of_week     smallint CHECK (day_of_week IS NULL OR day_of_week BETWEEN 1 AND 7),
  start_time      time,
  end_time        time,
  status          text NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
  source          text NOT NULL DEFAULT 'admin' CHECK (source IN ('admin', 'qr')),
  submitter_name  text NOT NULL DEFAULT '' CHECK (char_length(submitter_name) <= 120),
  submitter_class text NOT NULL DEFAULT '' CHECK (char_length(submitter_class) <= 40),
  active          boolean NOT NULL DEFAULT true,
  sort_order      integer NOT NULL DEFAULT 1 CHECK (sort_order BETWEEN 0 AND 10000),
  created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX display_items_kind_idx ON display_items (kind, status, sort_order);
CREATE TRIGGER display_items_updated_at BEFORE UPDATE ON display_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();
