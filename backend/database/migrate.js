/**
 * Migrasi idempoten yang dijalankan saat backend start.
 * Menambahkan kolom rekening pribadi pada tabel users (untuk fitur Klaim).
 * Aman dijalankan berulang kali — memakai ADD COLUMN IF NOT EXISTS.
 */
const db = require('../config/database');
const { encrypt, decrypt, emailHash, PREFIX } = require('../lib/fieldCrypto');

const TRANSACTION_TABLES = ['payment_requests', 'kasbon', 'klaim', 'penyelesaian'];

const MIGRATIONS = [
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS nama_bank VARCHAR(100)',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS nomor_rekening VARCHAR(50)',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS nama_pemilik_rekening VARCHAR(255)',
    `CREATE TABLE IF NOT EXISTS password_resets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT UNIQUE NOT NULL,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        used_at TIMESTAMP WITH TIME ZONE,
        requested_ip VARCHAR(50),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`,
    'CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token_hash)',
    'CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id)',
    'ALTER TABLE users ALTER COLUMN email TYPE TEXT',
    'ALTER TABLE users ALTER COLUMN nomor_rekening TYPE TEXT',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS email_hash TEXT',
    'CREATE INDEX IF NOT EXISTS idx_users_email_hash ON users(email_hash)',
    `CREATE TABLE IF NOT EXISTS maintenance_windows (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title TEXT NOT NULL,
        message TEXT,
        starts_at TIMESTAMP WITH TIME ZONE NOT NULL,
        ends_at TIMESTAMP WITH TIME ZONE NOT NULL,
        lead_minutes INTEGER DEFAULT 30,
        enabled BOOLEAN DEFAULT true,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`,
    'CREATE INDEX IF NOT EXISTS idx_maintenance_windows_time ON maintenance_windows(starts_at, ends_at)',
    // Kolom SLA/timeline approval (idempoten) - dipakai Timeline & Durasi SLA
    "ALTER TABLE payment_requests ADD COLUMN IF NOT EXISTS manager_approved_by TEXT",
    "ALTER TABLE payment_requests ADD COLUMN IF NOT EXISTS manager_approved_at TIMESTAMPTZ",
    "ALTER TABLE payment_requests ADD COLUMN IF NOT EXISTS head_finance_approved_by TEXT",
    "ALTER TABLE payment_requests ADD COLUMN IF NOT EXISTS head_finance_approved_at TIMESTAMPTZ",
    "ALTER TABLE payment_requests ADD COLUMN IF NOT EXISTS transferred_at TIMESTAMPTZ",
    "ALTER TABLE payment_requests ADD COLUMN IF NOT EXISTS rejected_by TEXT",
    "ALTER TABLE payment_requests ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ",
    "ALTER TABLE kasbon ADD COLUMN IF NOT EXISTS manager_approved_by TEXT",
    "ALTER TABLE kasbon ADD COLUMN IF NOT EXISTS manager_approved_at TIMESTAMPTZ",
    "ALTER TABLE kasbon ADD COLUMN IF NOT EXISTS head_finance_approved_by TEXT",
    "ALTER TABLE kasbon ADD COLUMN IF NOT EXISTS head_finance_approved_at TIMESTAMPTZ",
    "ALTER TABLE kasbon ADD COLUMN IF NOT EXISTS transferred_at TIMESTAMPTZ",
    "ALTER TABLE kasbon ADD COLUMN IF NOT EXISTS rejected_by TEXT",
    "ALTER TABLE kasbon ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ",
    "ALTER TABLE klaim ADD COLUMN IF NOT EXISTS manager_approved_by TEXT",
    "ALTER TABLE klaim ADD COLUMN IF NOT EXISTS manager_approved_at TIMESTAMPTZ",
    "ALTER TABLE klaim ADD COLUMN IF NOT EXISTS head_finance_approved_by TEXT",
    "ALTER TABLE klaim ADD COLUMN IF NOT EXISTS head_finance_approved_at TIMESTAMPTZ",
    "ALTER TABLE klaim ADD COLUMN IF NOT EXISTS transferred_at TIMESTAMPTZ",
    "ALTER TABLE klaim ADD COLUMN IF NOT EXISTS rejected_by TEXT",
    "ALTER TABLE klaim ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ",
    "ALTER TABLE penyelesaian ADD COLUMN IF NOT EXISTS manager_approved_by TEXT",
    "ALTER TABLE penyelesaian ADD COLUMN IF NOT EXISTS manager_approved_at TIMESTAMPTZ",
    "ALTER TABLE penyelesaian ADD COLUMN IF NOT EXISTS head_finance_approved_by TEXT",
    "ALTER TABLE penyelesaian ADD COLUMN IF NOT EXISTS head_finance_approved_at TIMESTAMPTZ",
    "ALTER TABLE penyelesaian ADD COLUMN IF NOT EXISTS transferred_at TIMESTAMPTZ",
    "ALTER TABLE penyelesaian ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ",
    "ALTER TABLE penyelesaian ADD COLUMN IF NOT EXISTS rejected_by TEXT",
    "ALTER TABLE penyelesaian ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ",
    "ALTER TABLE penyelesaian ADD COLUMN IF NOT EXISTS status_transfer VARCHAR(50) DEFAULT 'Belum Transfer'",
    "ALTER TABLE kasbon ADD COLUMN IF NOT EXISTS status_penyelesaian VARCHAR(50) DEFAULT 'Belum Diselesaikan'",
];

// Tabel transaksi yang punya kolom status_penyelesaian.
const PENYELESAIAN_STATUS_TABLES = ['kasbon', 'penyelesaian'];

/** Enkripsi data lama yang masih plaintext (aman dijalankan berulang). */
async function backfillEncryptedFields() {
    const { rows } = await db.query(`
        SELECT id, email, nomor_rekening, email_hash FROM users
        WHERE (email IS NOT NULL AND email NOT LIKE 'enc:v1:%')
           OR (nomor_rekening IS NOT NULL AND nomor_rekening NOT LIKE 'enc:v1:%')
           OR (email IS NOT NULL AND email_hash IS NULL)
    `);
    for (const row of rows) {
        const plainEmail = row.email && row.email.startsWith(PREFIX) ? decrypt(row.email) : row.email;
        const storedEmail = row.email && row.email.startsWith(PREFIX) ? row.email : encrypt(row.email);
        const storedRek = row.nomor_rekening && row.nomor_rekening.startsWith(PREFIX)
            ? row.nomor_rekening
            : encrypt(row.nomor_rekening);
        await db.query(
            'UPDATE users SET email = $1, nomor_rekening = $2, email_hash = $3 WHERE id = $4',
            [storedEmail, storedRek, emailHash(plainEmail), row.id]
        );
    }
    if (rows.length) console.log(`✅ Enkripsi field: ${rows.length} user dimigrasi`);
}

/**
 * Pastikan CHECK constraint kolom status mengizinkan nilai 'Reject'
 * (penyebab umum: data lama memakai constraint ketat dari supabase/schema.sql
 * yang hanya mengizinkan 'Belum Transfer' dan 'Sudah Transfer').
 */
async function ensureStatusCheckConstraint(table, column, allowedValues) {
    const allowedSql = allowedValues.map((v) => `'${v.replace(/'/g, "''")}'`).join(', ');
    await db.query(`
        DO $$
        DECLARE c record;
        BEGIN
            IF EXISTS (
                SELECT 1 FROM pg_constraint
                 WHERE conrelid = '${table}'::regclass
                   AND conname = '${table}_${column}_chk'
            ) THEN
                RETURN;
            END IF;
            FOR c IN
                SELECT conname FROM pg_constraint
                 WHERE conrelid = '${table}'::regclass
                   AND contype = 'c'
                   AND pg_get_constraintdef(oid) ILIKE '%${column}%'
            LOOP
                EXECUTE format('ALTER TABLE ${table} DROP CONSTRAINT %I', c.conname);
            END LOOP;
            IF NOT EXISTS (
                SELECT 1 FROM ${table}
                 WHERE ${column} IS NOT NULL
                   AND ${column} NOT IN (${allowedSql})
            ) THEN
                ALTER TABLE ${table}
                    ADD CONSTRAINT ${table}_${column}_chk
                    CHECK (${column} IS NULL OR ${column} IN (${allowedSql}));
            END IF;
        END $$;
    `);
}

async function ensureStatusConstraints() {
    const transferValues = ['Belum Transfer', 'Sudah Transfer', 'Reject', 'Tidak Transfer', 'Rejected', 'Completed'];
    const penyelesaianValues = ['Belum Selesai', 'Selesai', 'Belum Diselesaikan', 'Sudah Diselesaikan', 'Reject'];
    for (const table of TRANSACTION_TABLES) {
        await ensureStatusCheckConstraint(table, 'status_transfer', transferValues);
    }
    for (const table of PENYELESAIAN_STATUS_TABLES) {
        await ensureStatusCheckConstraint(table, 'status_penyelesaian', penyelesaianValues);
    }
}

/** Backfill timestamp SLA untuk data lama agar durasi timeline tetap tampil. */
async function backfillSlaTimestamps() {
    for (const table of TRANSACTION_TABLES) {
        // Approved lama: isi timestamp manager/head finance bila kosong (pakai updated_at/created_at).
        await db.query(`
            UPDATE ${table}
            SET manager_approved_at = COALESCE(manager_approved_at, updated_at, created_at),
                head_finance_approved_at = COALESCE(head_finance_approved_at, updated_at, created_at)
            WHERE status_approval = 'Approved'
              AND (manager_approved_at IS NULL OR head_finance_approved_at IS NULL)
        `);

        // Sudah ditransfer/selesai tapi timestamp transfer kosong: pakai updated_at.
        if (table === 'penyelesaian') {
            await db.query(`
                UPDATE ${table}
                SET completed_at = COALESCE(completed_at, transferred_at, updated_at)
                WHERE status_penyelesaian = 'Selesai' AND completed_at IS NULL
            `);
        } else {
            await db.query(`
                UPDATE ${table}
                SET transferred_at = COALESCE(transferred_at, updated_at)
                WHERE status_transfer = 'Sudah Transfer' AND transferred_at IS NULL
            `);
        }
    }
}

/** Record yang sudah di-Reject: status transfer & penyelesaian ikut 'Reject' (semua tahap berhenti). */
async function backfillRejectedStatus() {
    for (const table of TRANSACTION_TABLES) {
        await db.query(`
            UPDATE ${table}
            SET status_transfer = 'Reject'
            WHERE status_approval = 'Rejected'
              AND status_transfer IS DISTINCT FROM 'Reject'
        `);
    }
    for (const table of PENYELESAIAN_STATUS_TABLES) {
        await db.query(`
            UPDATE ${table}
            SET status_penyelesaian = 'Reject'
            WHERE status_approval = 'Rejected'
              AND status_penyelesaian IS DISTINCT FROM 'Reject'
        `);
    }
}

async function runMigrations() {
    for (const sql of MIGRATIONS) {
        await db.query(sql);
    }
    await ensureStatusConstraints();
    await backfillEncryptedFields();
    await backfillSlaTimestamps();
    await backfillRejectedStatus();
    console.log('✅ Migrasi users, reset password, maintenance & SLA siap');
}

module.exports = { runMigrations };
