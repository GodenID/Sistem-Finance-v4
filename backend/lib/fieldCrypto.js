/**
 * Enkripsi field sensitif (email & nomor rekening) di level aplikasi.
 * Format: enc:v1:<iv>:<tag>:<cipher> (semua base64).
 * Data lama yang belum terenkripsi tetap terbaca (legacy plaintext).
 */
const crypto = require('crypto');

const PREFIX = 'enc:v1:';
const FIELDS = ['email', 'nomor_rekening'];

function getKey() {
    const raw = String(process.env.FIELD_ENCRYPTION_KEY || '').trim();
    if (!raw) return null;
    let key;
    if (/^[0-9a-fA-F]{64}$/.test(raw)) key = Buffer.from(raw, 'hex');
    else key = Buffer.from(raw, 'base64');
    return key.length === 32 ? key : null;
}

function encrypt(value) {
    if (value === null || value === undefined || value === '') return value;
    const text = String(value);
    if (text.startsWith(PREFIX)) return text;
    const key = getKey();
    if (!key) return text; // mode fallback: tanpa kunci, simpan apa adanya
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return `${PREFIX}${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${encrypted.toString('base64')}`;
}

function decrypt(value) {
    if (value === null || value === undefined || value === '') return value;
    const text = String(value);
    if (!text.startsWith(PREFIX)) return text;
    const key = getKey();
    if (!key) return text;
    try {
        const [, , ivB64, tagB64, dataB64] = text.split(':');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
        decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
    } catch {
        return text;
    }
}

const emailHash = (email) => email
    ? crypto.createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex')
    : null;

/** Enkripsi field sensitif pada patch sebelum ditulis ke DB. */
function encryptPatch(table, patch) {
    if (!patch || typeof patch !== 'object' || table !== 'users') return patch;
    const next = { ...patch };
    for (const field of FIELDS) {
        if (Object.prototype.hasOwnProperty.call(next, field)) {
            next[field] = encrypt(next[field]);
        }
    }
    if (Object.prototype.hasOwnProperty.call(next, 'email')) {
        next.email_hash = emailHash(decrypt(next.email));
    }
    return next;
}

/** Dekripsi field sensitif pada baris hasil query. */
function decryptRow(table, row) {
    if (!row || table !== 'users') return row;
    const next = { ...row };
    for (const field of FIELDS) {
        if (Object.prototype.hasOwnProperty.call(next, field)) {
            next[field] = decrypt(next[field]);
        }
    }
    return next;
}

function decryptRows(table, rows) {
    if (!Array.isArray(rows)) return rows;
    return rows.map((row) => decryptRow(table, row));
}

module.exports = { encrypt, decrypt, encryptPatch, decryptRow, decryptRows, emailHash, FIELDS, PREFIX };
