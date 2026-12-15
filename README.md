# Finance Prasasti Group

Sistem keuangan internal Prasasti Group untuk mengelola **Payment Request**, **Kasbon**, **Klaim**, dan **Penyelesaian** dalam satu alur persetujuan yang teraudit.

Versi aplikasi: **4.1** · Frontend React 18 + Vite · Backend Node.js/Express · PostgreSQL · Cloudflare Pages · Coolify.

---

## Ringkasan

| Komponen | Teknologi | Lokasi |
| --- | --- | --- |
| Frontend | React 18, Vite, Tailwind CSS, React Router | `frontend/` |
| Backend API | Node.js 18, Express, `pg`, JWT, bcrypt | `backend/` |
| Database | PostgreSQL (Coolify `finance-db`) | `backend/database/`, `supabase/migrations/` |
| Auth & anti-bot | JWT + Cloudflare Turnstile | `backend/lib/jwt.js`, `cloudflare-worker/` |
| Storage lampiran | S3 Onidel via Cloudflare Worker | `cloudflare-worker/s3-upload.js` |
| Email | Resend (server-to-server) | `backend/controllers/authController.js` |
| Deploy frontend | Cloudflare Pages `finance-v3` | `finance.prasastigroup.id` |
| Deploy backend | Coolify `finance-backend` | `backend-finance.prasastigroup.id` |

Alur persetujuan: **Manager → Head Finance → Finance**, dengan timestamp, SLA, dan timeline yang tersimpan di database.

---

## Fitur utama

### Autentikasi & keamanan
- Login dengan JWT persisten, verifikasi sesi ke server (`/api/auth/me`), dan logout eksplisit.
- Role: `administrator`, `team_finance`, `head_finance`, `bod`, `hrd`, `manager`, `staff`, `guest`.
- Permission per-user dapat dioverride Administrator tanpa mengubah role.
- Lupa/reset password via email berisi tautan sekali pakai (berlaku 1 jam) dengan template email modern.
- Administrator dapat memicu reset password user tanpa mengetahui password lama; user menerima tautan di email.
- Admin reset password, perubahan profil, dan event auth dicatat di `activity_logs`.
- Cloudflare Turnstile sebagai gerbang kunjungan sekali verify per 30 hari.
- Enkripsi field-level AES-256-GCM untuk `email` dan `nomor_rekening` di database; kunci tidak disimpan di repo.
- Maintenance window terjadwal: banner otomatis sebelum mulai dan memblokir akses saat jendela aktif.

### Modul transaksi
- **Payment Request** – auto number `PR-0000`, vendor, QL, tipe/perusahaan, lampiran, status approval & transfer.
- **Kasbon** – pengajuan kasbon dengan rekening pribadi atau rekening lain, bukti transfer.
- **Klaim** – reimbursement dengan rincian pengeluaran, rekening pribadi atau rekening lain, lampiran.
- **Penyelesaian** – pertanggungjawaban kasbon/PR dengan breakdown JSONB.
- Pilihan **Rekening Pribadi** mengisi otomatis data rekening dari profil user; **Rekening Lainnya** diisi manual.
- Flag confidential untuk transaksi BOD/HRD.
- Export PDF per dokumen beserta timeline approval.

### Master data & profil
- Vendor, user/karyawan, company type, dan ID perusahaan.
- Profil user: nama, email, rekening pribadi, statistik transaksi, dan aktivitas terbaru.
- Halaman Karyawan (admin): tambah/edit user, atur permission, reset password.

### Laporan & ekspor
- Dashboard: kartu statistik, tren 7 hari, dan komposisi per modul (1 request gabungan).
- Laporan: filter periode, tipe perusahaan, QL; grafik dan tabel; export Excel multi-sheet.
- Backup XLSX: sheet `_metadata` + 7 sheet tabel, siap dipakai ulang oleh restore.
- Tool **Image to PDF**.

### Backup & restore
- Menu admin **Backup**: export **XLSX** (disarankan), JSON, SQL, dan ZIP lampiran.
- Menu **Restore**: menerima XLSX/JSON, menampilkan preview jumlah record per tabel, mode **Merge** atau **Replace**.
- Restore XLSX mengembalikan field JSON (`permissions`, `lampiran`, `detail_pengeluaran`, `breakdown`) ke tipe semula.
- Backup database otomatis: `pg_dump` harian pukul **02.00** ke bucket S3 `backup.dbfinance`, retensi **30 hari**.
- Job backup Coolify sudah aktif dan terverifikasi; koneksi S3 dinyatakan valid.

### Operasional
- Activity log dengan filter aktor, aksi, tabel, dan IP.
- Changelog aplikasi, halaman Performance, dan status kesehatan backend.
- Notifikasi in-app untuk antrean approval dan email notifikasi transfer.

---

## Arsitektur

```
Browser
  │  React / Vite (Cloudflare Pages)
  │  https://finance.prasastigroup.id
  ▼
Backend Express (Coolify)
  │  https://backend-finance.prasastigroup.id
  ├─ /api/auth        login, me, forgot/reset password
  ├─ /api/users       CRUD user + admin reset password
  ├─ /api/data        gateway tabel (query/insert/update/delete)
  ├─ /api/maintenance status + jadwal maintenance
  └─ /api/activity-logs, /api/files
  ▼
PostgreSQL (finance-db)
  ├─ tabel transaksi + users + vendors + activity_logs
  ├─ password_resets
  └─ maintenance_windows

Layanan pendukung:
  Cloudflare Worker upload  → S3 Onidel (lampiran)
  Cloudflare Worker email   → Resend (notifikasi transfer)
  Cloudflare Worker verify  → Turnstile siteverify
  Coolify backup job        → S3 Onidel (pg_dump harian)
```

Semua akses data frontend melewati **data gateway** backend; kredensial database tidak pernah dikirim ke browser.

---

## Struktur repository

```
backend/
  config/            koneksi database
  controllers/       logika auth, user, transaksi, activity log
  database/          init.sql, seed.sql, migrate.js
  lib/               jwt, authAudit, fieldCrypto
  middleware/        auth, role, rate limit
  routes/            auth, users, data, maintenance, modul transaksi
  index.js           entry point + migrasi startup
frontend/
  src/components/    Dashboard, Sidebar, Header, guards, banner
  src/pages/         modul transaksi, detail, profil, backup, maintenance
  src/context/       Auth, Vendor, Notification, Toast
  src/lib/           api, supabase-shim, backupUtils, field utils
  dist/              hasil build (ter-commit)
cloudflare-worker/   worker upload, email, turnstile + konfigurasi
supabase/migrations/ migrasi SQL manual
```

---

## Menjalankan secara lokal

Prasyarat: **Node.js 18+**, PostgreSQL, akun Cloudflare (Turnstile + Worker), akun Resend, dan S3 Onidel.

```bash
# Backend
cd backend
npm ci
cp .env.example .env
# isi .env (lihat tabel berikut)
npm run dev          # http://localhost:3001

# Frontend (terminal lain)
cd frontend
npm ci
cp .env.example .env
# isi VITE_BACKEND_URL=http://localhost:3001
npm run dev          # http://localhost:5173
```

Migrasi database dijalankan otomatis saat backend start. Migrasi SQL manual tersedia di `supabase/migrations/`.

Build produksi frontend:

```bash
cd frontend
npm ci
npm run build
```

---

## Konfigurasi environment

### Backend (`backend/.env`)

| Variabel | Contoh / catatan |
| --- | --- |
| `PORT` | `3001` |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `postgresql://...` |
| `DATABASE_SSL` | `false` untuk Postgres internal Coolify |
| `JWT_SECRET` | min. 32 karakter acak |
| `JWT_PREVIOUS_SECRETS` | opsional, dipisah koma |
| `JWT_EXPIRES_IN` | `365d` |
| `JWT_ISSUER` | `finance-prasasti` |
| `APP_BASE_URL` | `https://finance.prasastigroup.id` |
| `RESEND_API_KEY` | API key Resend |
| `RESEND_FROM_EMAIL` | `Finance Prasasti <finance@prasastigroup.id>` |
| `RESET_TOKEN_TTL_MS` | `3600000` (1 jam) |
| `FIELD_ENCRYPTION_KEY` | 64 hex / base64 32 byte — **jangan dihapus** |
| `FRONTEND_URL` | origin frontend, boleh nhiều origin dipisah koma |
| `UPLOAD_WORKER_URL` | `https://upload.prasastigroup.id` |
| `DELETE_SECRET` | shared secret untuk hapus file via worker |

### Frontend (`frontend/.env`)

| Variabel | Nilai produksi |
| --- | --- |
| `VITE_BACKEND_URL` | `https://backend-finance.prasastigroup.id` |
| `VITE_R2_WORKER_URL` | `https://upload.prasastigroup.id` |
| `VITE_EMAIL_NOTIFICATION_URL` | `https://notify.prasastigroup.id` |
| `VITE_TURNSTILE_SITEKEY` | sitekey Turnstile |
| `VITE_TURNSTILE_VERIFY_URL` | `https://turnstile.prasastigroup.id` |
| `VITE_TURNSTILE_GATE_TTL_DAYS` | `30` |

`frontend/.env.production` meng-override `VITE_BACKEND_URL` saat build produksi.

### Cloudflare Worker

| Worker | Domain | Secret |
| --- | --- | --- |
| `finance-v3-upload` | `upload.prasastigroup.id`, `cdn.prasastigroup.id` | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `DELETE_SECRET` |
| `finance-v3-email` | `notify.prasastigroup.id` | `RESEND_API_KEY` |
| `turnstile-siteverify-finance-v3` | `turnstile.prasastigroup.id` | — |

---

## Deployment

### Backend (Coolify)
- Repository: `GodenID/Sistem-Finance-v4.git`, branch `main`, base directory `/backend`.
- Domain: `backend-finance.prasastigroup.id`.
- Deploy otomatis saat push ke `main`, atau lewat panel Coolify / API.
- Healthcheck: `GET /api/health`.

### Frontend (Cloudflare Pages)
- Project: `finance-v3`, production branch `production`, domain `finance.prasastigroup.id`.

```bash
cd frontend
npm ci
npm run build
npx wrangler login
npx wrangler pages deploy dist --project-name=finance-v3 --branch=production
```

Setelah deploy, lakukan **hard refresh** bila browser masih memuat bundle lama.

---

## Panduan operasional

### Menambah user
**Karyawan → Tambah Karyawan**. Nama, username, password, email, dan rekening pribadi wajib diisi. Role dan permission diatur di halaman yang sama.

### Reset password user
**Karyawan → Reset Password** pada baris user. Sistem mengirim email berisi tautan reset; admin tidak perlu mengetahui password lama.

### Menjadwalkan maintenance
**Maintenance → Tambah Jadwal**. Isi judul, pesan, waktu mulai/selesai, dan `lead minutes` (default 30). Banner muncul otomatis sebelum mulai, dan user non-admin otomatis masuk halaman maintenance saat jendela aktif.

### Backup & restore
1. **Backup → Download XLSX** (disarankan) atau JSON/SQL/ZIP.
2. Untuk restore: **Restore → Upload file XLSX/JSON**, periksa preview, pilih **Merge** (aman) atau **Replace** (menghapus data lama), lalu konfirmasi.
3. Jangan bagikan file backup: berisi hash password dan data rekening.
4. Simpan XLSX dan ZIP lampiran dengan timestamp yang sama bila ingin pemulihan penuh.

---

## Keamanan

- Kredensial database tidak pernah sampai ke browser; semua query lewat data gateway.
- Password disimpan sebagai hash bcrypt; verifikasi mendukung data lama plain-text untuk transisi.
- Token reset disimpan sebagai hash SHA-256, sekali pakai, kedaluwarsa 1 jam.
- Email dan nomor rekening dienkripsi saat disimpan, didekripsi saat dibaca oleh aplikasi.
- Pencarian user by email memakai `email_hash` agar tetap bekerja pada data terenkripsi.
- Audit login, perubahan profil, reset password, dan aksi admin tercatat di `activity_logs`.
- Rate limit pada endpoint login/forgot/reset.

---

## Catatan & roadmap

Beberapa peningkatan yang belum diimplementasikan:

- Email notifikasi approval (submit/approve/reject) + reminder eskalasi SLA.
- Delegasi approver saat cuti.
- Approval dinamis berdasarkan nominal.
- Transfer dan upload bukti transfer massal.
- Import CSV/XLSX untuk vendor dan transaksi.
- Cicilan kasbon dan integrasi potong gaji.
- 2FA/TOTP untuk Administrator/BOD.

Dokumen lama seperti `QUICK_START.md` dan `SETUP.md` berisi instruksi generasi sebelumnya (Supabase-direct / R2) dan belum diperbarui sepenuhnya. README ini adalah acuan saat ini.

---

## Lisensi

Private — © Prasasti Group. Tidak untuk didistribusikan tanpa izin.
