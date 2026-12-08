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
    `CREATE TABLE IF NOT EXISTS password_resets (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT UNIQUE NOT NULL,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        used_at TIMESTAMP WITH TIME ZONE,
        requested_ip VARCHAR(50),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`,
    'CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token_hash)',
    'CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id)',
];

async function runMigrations() {
    for (const sql of MIGRATIONS) {
        await db.query(sql);
    }
    console.log('✅ Migrasi rekening pribadi users siap');
}

module.exports = { runMigrations };
