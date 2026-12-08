-- ============================================
-- Rekening pribadi per user (dipakai Klaim: Rekening Pribadi / Rekening Lainnya)
-- Jalankan sekali di SQL Editor database produksi bila migrasi otomatis tidak aktif.
-- ============================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS nama_bank VARCHAR(100);
ALTER TABLE users ADD COLUMN IF NOT EXISTS nomor_rekening VARCHAR(50);
ALTER TABLE users ADD COLUMN IF NOT EXISTS nama_pemilik_rekening VARCHAR(255);
