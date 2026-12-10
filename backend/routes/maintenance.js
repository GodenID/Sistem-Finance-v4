/** Maintenance window: jadwal + status aktif/upcoming untuk banner. */
const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken, requireAdmin } = require('../middleware/auth');

const getSetting = async (key) => {
    try {
        const { rows } = await db.query('SELECT value FROM app_settings WHERE key = $1', [key]);
        return rows[0]?.value ?? null;
    } catch {
        return null;
    }
};

// PUBLIC: status saat ini (dipakai login, ProtectedRoute, dan banner).
router.get('/current', async (req, res) => {
    try {
        const { rows } = await db.query(
            `SELECT id, title, message, starts_at, ends_at, lead_minutes
               FROM maintenance_windows
              WHERE enabled = true
                AND NOW() >= starts_at - (lead_minutes || ' minutes')::interval
                AND NOW() <= ends_at
              ORDER BY starts_at ASC LIMIT 1`
        );
        const mode = await getSetting('maintenance_mode');
        const window = rows[0] || null;
        const active = window ? Date.now() >= new Date(window.starts_at).getTime() : false;
        const forced = mode === 'true';

        return res.json({
            maintenance: forced || active,
            phase: forced || active ? 'active' : (window ? 'upcoming' : 'none'),
            window,
            server_time: new Date().toISOString(),
        });
    } catch (error) {
        console.error('Maintenance current error:', error.message);
        return res.json({ maintenance: false, phase: 'none', window: null });
    }
});

router.use(authenticateToken);
router.use(requireAdmin);

router.get('/windows', async (req, res) => {
    try {
        const { rows } = await db.query(
            'SELECT * FROM maintenance_windows ORDER BY starts_at DESC LIMIT 50'
        );
        res.json({ data: rows, error: null });
    } catch (error) {
        res.status(500).json({ data: null, error: { message: error.message } });
    }
});

router.post('/windows', async (req, res) => {
    try {
        const { title, message, starts_at, ends_at, lead_minutes = 30 } = req.body || {};
        if (!title || !starts_at || !ends_at) {
            return res.status(400).json({ error: 'Judul, waktu mulai, dan waktu selesai wajib diisi' });
        }
        if (new Date(starts_at).getTime() >= new Date(ends_at).getTime()) {
            return res.status(400).json({ error: 'Waktu selesai harus setelah waktu mulai' });
        }
        const { rows } = await db.query(
            `INSERT INTO maintenance_windows (title, message, starts_at, ends_at, lead_minutes, created_by)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            [title, message || null, starts_at, ends_at, parseInt(lead_minutes, 10) || 30, req.user.id]
        );
        res.status(201).json({ data: rows[0], error: null });
    } catch (error) {
        res.status(500).json({ data: null, error: { message: error.message } });
    }
});

router.patch('/windows/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const allowed = ['title', 'message', 'starts_at', 'ends_at', 'lead_minutes', 'enabled'];
        const entries = Object.entries(req.body || {}).filter(([key]) => allowed.includes(key));
        if (!entries.length) return res.status(400).json({ error: 'Tidak ada field yang diubah' });
        const params = entries.map(([, value]) => value);
        const sets = entries.map(([key], i) => `${key} = $${i + 1}`).join(', ');
        params.push(id);
        const { rows } = await db.query(
            `UPDATE maintenance_windows SET ${sets} WHERE id = $${params.length} RETURNING *`, params
        );
        if (!rows.length) return res.status(404).json({ error: 'Jadwal tidak ditemukan' });
        res.json({ data: rows[0], error: null });
    } catch (error) {
        res.status(500).json({ data: null, error: { message: error.message } });
    }
});

router.delete('/windows/:id', async (req, res) => {
    try {
        const { rows } = await db.query(
            'DELETE FROM maintenance_windows WHERE id = $1 RETURNING id', [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ error: 'Jadwal tidak ditemukan' });
        res.json({ message: 'Jadwal dihapus', data: rows[0] });
    } catch (error) {
        res.status(500).json({ error: { message: error.message } });
    }
});

module.exports = router;
