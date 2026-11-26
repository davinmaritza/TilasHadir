-- =====================================================================
-- Skema awal Sistem Absensi Wajah SMKN 13 Bandung (PostgreSQL 16)
-- =====================================================================

-- ---------- Tipe enum ----------
CREATE TYPE user_role AS ENUM ('admin', 'teacher');
CREATE TYPE attendance_status AS ENUM ('Hadir', 'Terlambat', 'Izin', 'Sakit', 'Alpa');
CREATE TYPE attendance_method AS ENUM ('face_webcam', 'face_photo', 'manual_admin');

-- ---------- Trigger updated_at otomatis ----------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------- Akun pengguna (admin / guru) ----------
CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username        text NOT NULL,
  display_name    text NOT NULL,
  password_hash   text NOT NULL,
  role            user_role NOT NULL DEFAULT 'teacher',
  is_super_admin  boolean NOT NULL DEFAULT false,
  active          boolean NOT NULL DEFAULT true,
  failed_logins   integer NOT NULL DEFAULT 0,
  locked_until    timestamptz,
  last_login_at   timestamptz,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_username_format CHECK (username ~ '^[a-z0-9._-]{3,40}$'),
  CONSTRAINT users_display_name_len CHECK (char_length(display_name) BETWEEN 1 AND 80)
);
CREATE UNIQUE INDEX users_username_uq ON users (lower(username));
-- Hanya boleh ada satu Administrator Utama
CREATE UNIQUE INDEX users_single_super_admin ON users (is_super_admin) WHERE is_super_admin;
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- Sesi login (token disimpan sebagai hash SHA-256) ----------
CREATE TABLE sessions (
  id            text PRIMARY KEY,                 -- sha256(token) hex
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  ip            text,
  user_agent    text
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- ---------- Pengaturan sekolah (satu baris) ----------
CREATE TABLE settings (
  id                 smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  school_name        text NOT NULL DEFAULT 'SMKN 13 Bandung',
  department         text NOT NULL DEFAULT 'Rekayasa Perangkat Lunak (RPL)',
  entry_time         time NOT NULL DEFAULT '07:00',
  late_cutoff_time   time NOT NULL DEFAULT '07:15',
  exit_time          time NOT NULL DEFAULT '15:00',
  face_threshold     real NOT NULL DEFAULT 0.5 CHECK (face_threshold BETWEEN 0.2 AND 0.9),
  auto_save_enabled  boolean NOT NULL DEFAULT true,
  updated_by         uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT settings_time_order CHECK (entry_time <= late_cutoff_time AND late_cutoff_time < exit_time)
);
CREATE TRIGGER settings_updated_at BEFORE UPDATE ON settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
INSERT INTO settings (id) VALUES (1);

-- ---------- Siswa ----------
-- Vektor wajah disimpan sebagai bytea Float32 (128 x 4 byte = 512 byte): ringkas & cepat.
CREATE TABLE students (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nis               text NOT NULL,
  name              text NOT NULL,
  class_name        text NOT NULL,
  major             text NOT NULL DEFAULT '',
  active            boolean NOT NULL DEFAULT true,
  face_front        bytea,
  face_right        bytea,
  face_left         bytea,
  photo             bytea,
  photo_mime        text,
  face_enrolled_at  timestamptz,
  created_by        uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT students_nis_format CHECK (nis ~ '^[0-9A-Za-z-]{3,20}$'),
  CONSTRAINT students_name_len CHECK (char_length(name) BETWEEN 2 AND 80),
  CONSTRAINT students_class_len CHECK (char_length(class_name) BETWEEN 1 AND 30),
  CONSTRAINT students_face_front_len CHECK (face_front IS NULL OR octet_length(face_front) = 512),
  CONSTRAINT students_face_right_len CHECK (face_right IS NULL OR octet_length(face_right) = 512),
  CONSTRAINT students_face_left_len  CHECK (face_left  IS NULL OR octet_length(face_left)  = 512),
  CONSTRAINT students_photo_size CHECK (photo IS NULL OR octet_length(photo) <= 307200)
);
CREATE UNIQUE INDEX students_nis_uq ON students (upper(nis));
CREATE INDEX students_class_name_idx ON students (class_name, name);
CREATE INDEX students_active_idx ON students (active) WHERE active;
CREATE TRIGGER students_updated_at BEFORE UPDATE ON students FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- Absensi ----------
-- Satu baris per siswa per tanggal. Data nama/kelas disalin (snapshot) agar riwayat tetap utuh
-- walau siswa dihapus/pindah kelas.
CREATE TABLE attendance (
  id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_id            uuid REFERENCES students(id) ON DELETE SET NULL,
  nis                   text NOT NULL,
  student_name          text NOT NULL,
  class_name            text NOT NULL,
  date                  date NOT NULL,
  check_in              time,                 -- NULL bila status Izin/Sakit/Alpa tanpa jam masuk
  check_out             time,
  check_out_method      attendance_method,
  check_out_confidence  smallint NOT NULL DEFAULT 0 CHECK (check_out_confidence BETWEEN 0 AND 100),
  status                attendance_status NOT NULL,
  method                attendance_method NOT NULL,
  confidence            smallint NOT NULL DEFAULT 0 CHECK (confidence BETWEEN 0 AND 100),
  notes                 text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 200),
  created_by            uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_by            uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
-- Mencegah absen ganda (race condition dua kiosk sekaligus)
CREATE UNIQUE INDEX attendance_student_date_uq ON attendance (student_id, date) WHERE student_id IS NOT NULL;
CREATE INDEX attendance_date_idx ON attendance (date DESC, check_in DESC);
CREATE INDEX attendance_class_date_idx ON attendance (class_name, date);
CREATE TRIGGER attendance_updated_at BEFORE UPDATE ON attendance FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- Berita (news ticker) ----------
CREATE TABLE news (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  content     text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 240),
  active      boolean NOT NULL DEFAULT true,
  sort_order  integer NOT NULL DEFAULT 1 CHECK (sort_order BETWEEN 0 AND 10000),
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX news_order_idx ON news (sort_order, title);
CREATE TRIGGER news_updated_at BEFORE UPDATE ON news FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- Galeri foto kiosk ----------
CREATE TABLE gallery (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  caption     text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 200),
  image       bytea NOT NULL CHECK (octet_length(image) <= 3145728),
  image_mime  text NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  sort_order  integer NOT NULL DEFAULT 1 CHECK (sort_order BETWEEN 0 AND 10000),
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gallery_order_idx ON gallery (sort_order, title);
CREATE TRIGGER gallery_updated_at BEFORE UPDATE ON gallery FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- Jejak audit (siapa mengubah apa) ----------
CREATE TABLE audit_logs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  username    text,
  action      text NOT NULL,
  entity      text,
  entity_id   text,
  ip          text,
  detail      jsonb
);
CREATE INDEX audit_logs_at_idx ON audit_logs (at DESC);
CREATE INDEX audit_logs_entity_idx ON audit_logs (entity, entity_id);
