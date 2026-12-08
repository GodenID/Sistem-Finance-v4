/**
 * Migrasi idempoten yang dijalankan saat backend start.
 * Menambahkan kolom rekening pribadi pada tabel users (untuk fitur Klaim).
 * Aman dijalankan berulang kali — memakai ADD COLUMN IF NOT EXISTS.
 */
const db = require('../config/database');

const MIGRATIONS = [
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS nama_bank VARCHAR(100)',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS nomor_rekening VARCHAR(50)',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS nama_pemilik_rekening VARCHAR(255)',
];

async function runMigrations() {
    for (const sql of MIGRATIONS) {
        await db.query(sql);
    }
    console.log('✅ Migrasi rekening pribadi users siap');
}

module.exports = { runMigrations };
