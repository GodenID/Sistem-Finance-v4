const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../config/database');
const { sendResetEmail } = require('./authController');
const { logAuthEvent } = require('../lib/authAudit');
const { v4: uuidv4 } = require('uuid');
const { encrypt, emailHash, encryptPatch, decryptRow, decryptRows } = require('../lib/fieldCrypto');

// Get all users
const getAll = async (req, res) => {
    try {
        const { role } = req.query;

        let query = 'SELECT id, username, name, role, email, email_notifications_enabled, nama_bank, nomor_rekening, nama_pemilik_rekening, status, permissions, created_at, updated_at FROM users WHERE 1=1';
        const params = [];
        let paramIndex = 1;

        if (role) {
            query += ` AND role = $${paramIndex++}`;
            params.push(role);
        }

        query += ' ORDER BY name ASC';

        const result = await db.query(query, params);
        res.json(decryptRows('users', result.rows));
    } catch (error) {
        console.error('Get all users error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

// Get user by ID
const getById = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await db.query(
            'SELECT id, username, name, role, email, email_notifications_enabled, nama_bank, nomor_rekening, nama_pemilik_rekening, status, permissions, created_at, updated_at FROM users WHERE id = $1',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User tidak ditemukan' });
        }

        res.json(decryptRow('users', result.rows[0]));
    } catch (error) {
        console.error('Get user by ID error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

// Create user
const create = async (req, res) => {
    try {
        const { username, password, name, role, email, email_notifications_enabled, status, permissions, nama_bank, nomor_rekening, nama_pemilik_rekening } = req.body;

        if (!username || !password || !name || !role) {
            return res.status(400).json({ error: 'Semua field harus diisi' });
        }

        // Check if username already exists
        const existingUser = await db.query('SELECT id FROM users WHERE username = $1', [username]);
        if (existingUser.rows.length > 0) {
            return res.status(400).json({ error: 'Username sudah digunakan' });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        const result = await db.query(
            `INSERT INTO users (id, username, password, name, role, email, email_hash, email_notifications_enabled, nama_bank, nomor_rekening, nama_pemilik_rekening, status, permissions, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
       RETURNING id, username, name, role, email, email_notifications_enabled, nama_bank, nomor_rekening, nama_pemilik_rekening, status, permissions, created_at`,
            [uuidv4(), username, hashedPassword, name, role,
                encrypt('email', email || null),
                emailHash(email || null),
                email_notifications_enabled !== false,
                nama_bank || null,
                encrypt('nomor_rekening', nomor_rekening || null),
                nama_pemilik_rekening || null,
                status || 'active',
                permissions ? JSON.stringify(permissions) : null]
        );

        res.status(201).json(decryptRow('users', result.rows[0]));
    } catch (error) {
        console.error('Create user error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

// Update user
const update = async (req, res) => {
    try {
        const { id } = req.params;
        const { username, name, role, password, email, email_notifications_enabled, status, permissions, nama_bank, nomor_rekening, nama_pemilik_rekening } = req.body;
        // Check permission: Admin or Own Profile
        if (req.user.role !== 'administrator' && req.user.id !== id) {
            return res.status(403).json({ error: 'Tidak memiliki izin untuk mengupdate user ini' });
        }

        // Prevent non-admin from changing role
        if (req.user.role !== 'administrator' && role && role !== req.user.role) {
            return res.status(403).json({ error: 'Hanya administrator yang dapat mengubah role' });
        }

        // Prevent non-admin from changing permissions (hanya administrator yang
        // boleh mengatur permission per-user)
        if (req.user.role !== 'administrator' && permissions !== undefined) {
            return res.status(403).json({ error: 'Hanya administrator yang dapat mengubah permission' });
        }

        // Prevent non-admin from changing username (optional, if you want to restrict)
        // if (req.user.role !== 'administrator' && username && username !== req.user.username) { ... }

        // Check if username already exists (for different user)
        if (username) {
            const existingUser = await db.query(
                'SELECT id FROM users WHERE username = $1 AND id != $2',
                [username, id]
            );
            if (existingUser.rows.length > 0) {
                return res.status(400).json({ error: 'Username sudah digunakan' });
            }
        }

        // Ambil data saat ini agar field yang tidak dikirim tidak ikut terhapus
        const current = await db.query(
            'SELECT username, name, role, email, email_notifications_enabled, nama_bank, nomor_rekening, nama_pemilik_rekening, status, permissions FROM users WHERE id = $1',
            [id]
        );
        if (current.rows.length === 0) {
            return res.status(404).json({ error: 'User tidak ditemukan' });
        }
        const cur = decryptRow('users', current.rows[0]);

        const nextUsername = username !== undefined ? username : cur.username;
        const nextName = name !== undefined ? name : cur.name;
        const nextRole = role !== undefined ? role : cur.role;
        const nextEmail = email !== undefined ? email : cur.email;
        const nextEmailNotif = email_notifications_enabled !== undefined
            ? email_notifications_enabled
            : cur.email_notifications_enabled;
        const nextNamaBank = nama_bank !== undefined ? nama_bank : cur.nama_bank;
        const nextNomorRekening = nomor_rekening !== undefined ? nomor_rekening : cur.nomor_rekening;
        const nextNamaPemilikRekening = nama_pemilik_rekening !== undefined ? nama_pemilik_rekening : cur.nama_pemilik_rekening;
        const nextStatus = status !== undefined ? status : cur.status;
        const nextPermissions = permissions !== undefined
            ? (permissions === null ? null : JSON.stringify(permissions))
            : cur.permissions;

        const storedEmail = encrypt(nextEmail);
        const storedEmailHash = emailHash(nextEmail);
        const storedRekening = encrypt(nextNomorRekening);

        let query, params;

        if (password) {
            const hashedPassword = await bcrypt.hash(password, 10);
            query = `UPDATE users
               SET username = $1, name = $2, role = $3, password = $4, email = $5, email_hash = $6,
                   email_notifications_enabled = $7, nama_bank = $8, nomor_rekening = $9,
                   nama_pemilik_rekening = $10, status = $11, permissions = $12, updated_at = NOW()
               WHERE id = $13
               RETURNING id, username, name, role, email, email_notifications_enabled, nama_bank, nomor_rekening, nama_pemilik_rekening, status, permissions, created_at, updated_at`;
            params = [nextUsername, nextName, nextRole, hashedPassword,
                storedEmail, storedEmailHash, nextEmailNotif, nextNamaBank, storedRekening,
                nextNamaPemilikRekening, nextStatus, nextPermissions, id];
        } else {
            query = `UPDATE users
               SET username = $1, name = $2, role = $3, email = $4, email_hash = $5,
                   email_notifications_enabled = $6, nama_bank = $7, nomor_rekening = $8,
                   nama_pemilik_rekening = $9, status = $10, permissions = $11, updated_at = NOW()
               WHERE id = $12
               RETURNING id, username, name, role, email, email_notifications_enabled, nama_bank, nomor_rekening, nama_pemilik_rekening, status, permissions, created_at, updated_at`;
            params = [nextUsername, nextName, nextRole,
                storedEmail, storedEmailHash, nextEmailNotif, nextNamaBank, storedRekening,
                nextNamaPemilikRekening, nextStatus, nextPermissions, id];
        }

        const result = await db.query(query, params);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User tidak ditemukan' });
        }

        res.json(decryptRow('users', result.rows[0]));
    } catch (error) {
        console.error('Update user error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

// Delete user
const remove = async (req, res) => {
    try {
        const { id } = req.params;

        // Prevent deleting own account
        if (id === req.user.id) {
            return res.status(400).json({ error: 'Tidak dapat menghapus akun sendiri' });
        }

        const result = await db.query(
            'DELETE FROM users WHERE id = $1 RETURNING id, username, name',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User tidak ditemukan' });
        }

        res.json({ message: 'User berhasil dihapus', data: result.rows[0] });
    } catch (error) {
        console.error('Delete user error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

// Get user stats
const getStats = async (req, res) => {
    try {
        const { id } = req.params;

        // Get user name for name matching
        const userResult = await db.query('SELECT name FROM users WHERE id = $1', [id]);
        if (userResult.rows.length === 0) {
            return res.status(404).json({ error: 'User tidak ditemukan' });
        }
        const userName = userResult.rows[0].name;

        // Parallel queries for stats
        const [pr, kasbon, klaim, penyelesaian, activities] = await Promise.all([
            db.query(
                `SELECT COUNT(*) FROM payment_requests 
                 WHERE (created_by = $1) 
                 OR (nama_karyawan ILIKE '%' || $2 || '%')`,
                [id, userName]
            ),
            db.query(
                `SELECT COUNT(*) FROM kasbon 
                 WHERE (user_id = $1) 
                 OR (nama_karyawan ILIKE '%' || $2 || '%')`,
                [id, userName]
            ),
            db.query(
                `SELECT COUNT(*) FROM klaim 
                 WHERE (user_id = $1) 
                 OR (nama_karyawan ILIKE '%' || $2 || '%')`,
                [id, userName]
            ),
            db.query(
                `SELECT COUNT(*) FROM penyelesaian 
                 WHERE (user_id = $1) 
                 OR (nama_karyawan ILIKE '%' || $2 || '%')`,
                [id, userName]
            ),
            db.query(
                'SELECT COUNT(*) FROM activity_logs WHERE changed_by = $1',
                [id]
            )
        ]);

        res.json({
            paymentRequests: parseInt(pr.rows[0].count),
            kasbon: parseInt(kasbon.rows[0].count),
            klaim: parseInt(klaim.rows[0].count),
            penyelesaian: parseInt(penyelesaian.rows[0].count),
            totalActivities: parseInt(activities.rows[0].count)
        });
    } catch (error) {
        console.error('Get user stats error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

// Admin memicu reset password user — kirim tautan ke email user.
const adminResetPassword = async (req, res) => {
    try {
        const { id } = req.params;
        const found = await db.query(
            'SELECT id, username, name, email FROM users WHERE id = $1', [id]
        );
        if (!found.rows.length) return res.status(404).json({ error: 'User tidak ditemukan' });

        const user = decryptRow('users', found.rows[0]);
        if (!user.email) {
            return res.status(400).json({ error: 'User belum memiliki email. Lengkapi email terlebih dahulu.' });
        }

        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        const ttl = parseInt(process.env.RESET_TOKEN_TTL_MS || '3600000', 10);
        const expiresAt = new Date(Date.now() + ttl);

        await db.query(
            `INSERT INTO password_resets (user_id, token_hash, expires_at, requested_ip)
             VALUES ($1, $2, $3, $4)`,
            [user.id, tokenHash, expiresAt.toISOString(), String(req.ip || '').slice(0, 50)]
        );

        const appBase = (process.env.APP_BASE_URL || 'https://finance.prasastigroup.id').replace(/\/$/, '');
        const link = `${appBase}/reset-password?token=${rawToken}`;
        try {
            await sendResetEmail(user.email, user.name, link);
        } catch (mailError) {
            console.error('[admin-reset] gagal kirim email:', mailError.message);
            return res.status(502).json({ error: 'Gagal mengirim email reset. Periksa konfigurasi Resend.' });
        }

        await logAuthEvent({
            userId: user.id,
            userName: user.username,
            action: 'pwd_reset_req',
            detail: { admin_initiated: true, admin_id: req.user.id },
            ip: req.ip,
            userAgent: req.headers['user-agent'],
        });

        res.json({ message: 'Tautan reset password telah dikirim ke email user.' });
    } catch (error) {
        console.error('Admin reset password error:', error.message);
        res.status(500).json({ error: 'Internal server error' });
    }
};

module.exports = {
    getAll,
    getById,
    create,
    update,
    remove,
    getStats,
    adminResetPassword
};
