import React, { useState, useEffect, useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
import { getMaintenanceStatus } from '../lib/api';

const formatWaktu = (value) => {
    if (!value) return '-';
    return new Date(value).toLocaleString('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
};

const formatSisa = (ms) => {
    if (!Number.isFinite(ms) || ms <= 0) return 'Segera selesai';
    const total = Math.floor(ms / 1000);
    const jam = Math.floor(total / 3600);
    const menit = Math.floor((total % 3600) / 60);
    const detik = total % 60;
    return [jam ? `${jam} jam` : null, `${menit} menit`, `${detik} detik`].filter(Boolean).join(' ');
};

const InfoRow = ({ label, value, strong = false }) => (
    <div className="flex items-center justify-between gap-4 py-3">
        <dt className="text-sm text-slate-500">{label}</dt>
        <dd className={`text-sm text-right ${strong ? 'font-medium text-slate-900' : 'text-slate-700'}`}>{value}</dd>
    </div>
);

const MaintenancePage = () => {
    const [status, setStatus] = useState(null);
    const [now, setNow] = useState(Date.now());

    useEffect(() => {
        let alive = true;

        const fetchStatus = async () => {
            try {
                const data = await getMaintenanceStatus();
                if (!alive) return;
                setStatus(data);
                if (data?.maintenance === false) window.location.reload();
            } catch {
                if (alive) setStatus({ maintenance: true, phase: 'active', window: null });
            }
        };

        fetchStatus();
        const statusTimer = setInterval(fetchStatus, 30000);
        const clockTimer = setInterval(() => setNow(Date.now()), 1000);
        return () => {
            alive = false;
            clearInterval(statusTimer);
            clearInterval(clockTimer);
        };
    }, []);

    const windowInfo = status?.window || null;

    const sisa = useMemo(
        () => (windowInfo?.ends_at ? new Date(windowInfo.ends_at).getTime() - now : null),
        [windowInfo, now]
    );

    const progress = useMemo(() => {
        if (!windowInfo?.starts_at || !windowInfo?.ends_at) return null;
        const start = new Date(windowInfo.starts_at).getTime();
        const end = new Date(windowInfo.ends_at).getTime();
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
        return Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100));
    }, [windowInfo, now]);

    return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
            <main className="w-full max-w-lg">
                <div className="mb-6 flex items-center gap-3">
                    <div className="h-9 w-9 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-bold">
                        FP
                    </div>
                    <div>
                        <p className="text-sm font-semibold text-slate-900">Finance Prasasti Group</p>
                        <p className="text-xs text-slate-500">Sistem Keuangan Internal</p>
                    </div>
                </div>

                <section className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9">
                    <div className="flex items-center gap-2.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            Maintenance
                        </span>
                        <span className="text-xs text-slate-400">Sementara tidak tersedia</span>
                    </div>

                    <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">
                        {windowInfo?.title || 'Sistem sedang maintenance'}
                    </h1>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                        {windowInfo?.message || 'Akses akan kembali setelah pemeliharaan selesai.'}
                    </p>

                    {windowInfo && (
                        <>
                            <dl className="mt-7 divide-y divide-slate-100 border-y border-slate-100">
                                <InfoRow label="Mulai" value={formatWaktu(windowInfo.starts_at)} />
                                <InfoRow label="Perkiraan selesai" value={formatWaktu(windowInfo.ends_at)} />
                                <InfoRow label="Sisa waktu" value={formatSisa(sisa)} strong />
                            </dl>

                            {progress !== null && (
                                <div className="mt-5">
                                    <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                                        <span>Progres pemeliharaan</span>
                                        <span>{Math.round(progress)}%</span>
                                    </div>
                                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                                        <div
                                            className="h-full rounded-full bg-slate-800 transition-[width] duration-500"
                                            style={{ width: `${progress}%` }}
                                        />
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    <button
                        onClick={() => window.location.reload()}
                        className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
                    >
                        <RefreshCw className="h-4 w-4" />
                        Coba lagi
                    </button>
                    <p className="mt-3 text-center text-xs text-slate-500">
                        Halaman akan memuat ulang otomatis setelah maintenance selesai.
                    </p>
                </section>

                <p className="mt-6 text-center text-[11px] text-slate-400">
                    © {new Date().getFullYear()} Prasasti Group
                </p>
            </main>
        </div>
    );
};

export default MaintenancePage;
