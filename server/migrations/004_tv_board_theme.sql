-- Tema papan info Layar TV: 'light' (putih, selaras web) atau 'blue' (glass biru).
ALTER TABLE settings ADD COLUMN tv_board_theme text NOT NULL DEFAULT 'light' CHECK (tv_board_theme IN ('light', 'blue'));
