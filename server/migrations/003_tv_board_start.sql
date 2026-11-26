-- Jam mulai Layar TV otomatis menampilkan papan info penuh (sampai jam pulang).
-- NULL = fitur dimatikan (papan info hanya muncul saat idle).
ALTER TABLE settings ADD COLUMN tv_board_start time DEFAULT '08:00';
