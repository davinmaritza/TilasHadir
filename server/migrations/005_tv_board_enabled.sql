-- Toggle papan info penuh (idle tahap 2). Default mati sesuai permintaan sekolah;
-- bila mati, Layar TV idle hanya sampai galeri dan jadwal tv_board_start tidak berlaku.
ALTER TABLE settings ADD COLUMN tv_board_enabled boolean NOT NULL DEFAULT false;
