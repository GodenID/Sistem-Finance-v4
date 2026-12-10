import React, { useState, useEffect, useMemo } from 'react';
import { Wrench, Clock, Mail, RefreshCw, ShieldCheck, CalendarClock, CheckCircle2, ArrowRight } from 'lucide-react';
import { getMaintenanceStatus } from '../lib/api';

const formatWaktu = (value) => {
    if (!value) return '-';
    return new Date(value).toLocaleString('id-ID', {
        day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
};

const formatSisa = (ms) => {
    if (!Number.isFinite(ms) || ms <= 0) return 'Segera selesai';
    const total = Math.floor(ms / 1000);
    const hari = Math.floor(total / 86400);
    const jam = Math.floor((total % 86400) / 3600);
    const menit = Math.floor((total % 3600) / 60);
    const detik = total % 60;
    const bagian = [];
    if (hari) bagian.push(`${hari} hari`);
    if (jam) bagian.push(`${jam} jam`);
    if (menit) bagian.push(`${menit} menit`);
    bagian.push(`${detik} detik`);
    return bagian.join(' ');
};

const MaintenancePage = () => {
    const [status, setStatus] = useState(null);
    const [now, setNow] = useState(Date.now());
    const [dots, setDots] = useState('');

    useEffect(() => {
        let alive = true;

        const fetchStatus = async () => {
            try {
                const data = await getMaintenanceStatus();
                if (!alive) return;
                setStatus(data);
                // Jendela selesai / mode dimatikan → kembali otomatis ke aplikasi.
                if (data?.maintenance === false) {
                    window.location.reload();
                }
            } catch {
                if (alive) setStatus({ maintenance: true, phase: 'active', window: null });
            }
        };

        fetchStatus();
        const statusTimer = setInterval(fetchStatus, 30000);
        const clockTimer = setInterval(() => setNow(Date.now()), 1000);
        const dotTimer = setInterval(() => setDots((prev) => (prev.length >= 3 ? '' : prev + '.')), 500);

        return () => {
            alive = false;
            clearInterval(statusTimer);
            clearInterval(clockTimer);
            clearInterval(dotTimer);
        };
    }, []);

    const windowInfo = status?.window || null;

    const sisa = useMemo(() => {
        if (!windowInfo?.ends_at) return null;
        return new Date(windowInfo.ends_at).getTime() - now;
    }, [windowInfo, now]);

    const progress = useMemo(() => {
        if (!windowInfo?.starts_at || !windowInfo?.ends_at) return null;
        const start = new Date(windowInfo.starts_at).getTime();
        const end = new Date(windowInfo.ends_at).getTime();
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
        return Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100));
    }, [windowInfo, now]);

    return (
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
            {/* Background dekoratif */}
            <div className="pointer-events-none absolute inset-0">
                <div className="absolute -top-32 left-1/4 w-[520px] h-[520px] bg-blue-600/10 rounded-full blur-3xl" />
                <div className="absolute -bottom-40 right-1/4 w-[560px] h-[560px] bg-indigo-600/10 rounded-full blur-3xl" />
                <div
                    className="absolute inset-0 opacity-[0.04]"
                    style={{
                        backgroundImage: 'linear-gradient(rgba(255,255,255,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.12) 1px, transparent 1px)',
                        backgroundSize: '64px 64px',
                    }}
                />
            </div>

            <div className="relative z-10 w-full max-w-xl">
                {/* Brand */}
                <div className="flex items-center justify-center gap-3 mb-8">
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25 text-sm font-extrabold">
                        FP
                    </div>
                    <div className="text-left">
                        <p className="text-sm font-bold tracking-wide">Finance Prasasti Group</p>
                        <p className="text-[11px] text-slate-400">Sistem Keuangan Internal</p>
                    </div>
                </div>

                <div className="rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-2xl shadow-black/40 overflow-hidden">
                    {/* Header */}
                    <div className="px-7 pt-8 sm:px-10 sm:pt-10 text-center">
                        <div className="relative inline-flex mb-6">
                            <div className="absolute inset-0 rounded-2xl bg-amber-500/25 blur-xl animate-pulse" />
                            <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/25">
                                <Wrench className="w-8 h-8 text-white" strokeWidth={1.7} />
                            </div>
                            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-lg bg-blue-600 border-2 border-slate-950 flex items-center justify-center">
                                <ShieldCheck className="w-3.5 h-3.5 text-white" />
                            </div>
                        </div>

                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/20 text-amber-300 text-[11px] font-bold tracking-wider uppercase mb-4">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                            Maintenance Aktif
                        </div>

                        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                            {windowInfo?.title || 'Sistem Sedang Dipelihara'}
                        </h1>
                        <p className="mt-3 text-slate-300/80 text-sm sm:text-base leading-relaxed">
                            {windowInfo?.message || 'Kami sedang melakukan perbaikan dan peningkatan sistem. Silakan coba lagi beberapa saat lagi'}
                            {!windowInfo?.message && <span className="text-amber-300">{dots}</span>}
                        </p>
                    </div>

                    {/* Detail jadwal */}
                    <div className="mt-8 px-7 sm:px-10">
                        <div className="rounded-2xl border border-white/10 bg-slate-900/50 divide-y divide-white/5">
                            <div className="flex items-start gap-3 p-4">
                                <div className="w-9 h-9 rounded-xl bg-blue-500/10 flex items-center justify-center flex-shrink-0">
                                    <CalendarClock className="w-4 h-4 text-blue-400" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Waktu Pelaksanaan</p>
                                    <p className="text-sm text-slate-200 mt-0.5">{formatWaktu(windowInfo?.starts_at)}</p>
                                    <p className="text-xs text-slate-500">s.d. {formatWaktu(windowInfo?.ends_at)}</p>
                                </div>
                            </div>

                            <div className="flex items-start gap-3 p-4">
                                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 flex items-center justify-center flex-shrink-0">
                                    <Clock className="w-4 h-4 text-emerald-400" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Perkiraan Selesai</p>
                                    <p className="text-sm font-semibold text-emerald-300 mt-0.5">{formatSisa(sisa)}</p>
                                </div>
                            </div>

                            <div className="flex items-start gap-3 p-4">
                                <div className="w-9 h-9 rounded-xl bg-purple-500/10 flex items-center justify-center flex-shrink-0">
                                    <Mail className="w-4 h-4 text-purple-400" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Butuh Bantuan?</p>
                                    <p className="text-sm text-slate-200 mt-0.5">Hubungi administrator sistem</p>
                                </div>
                            </div>
                        </div>

                        {/* Progress */}
                        {progress !== null && (
                            <div className="mt-5">
                                <div className="flex items-center justify-between text-[11px] text-slate-500 mb-2">
                                    <span>Progres pemeliharaan</span>
                                    <span>{Math.round(progress)}%</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-1000"
                                        style={{ width: `${progress}%` }}
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Footer */}
                    <div className="mt-8 p-7 sm:p-10 bg-slate-900/40 border-t border-white/5">
                        <button
                            onClick={() => window.location.reload()}
                            className="group w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold shadow-lg shadow-blue-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0"
                        >
                            <RefreshCw className="w-4 h-4 group-hover:rotate-180 transition-transform duration-500" />
                            Coba Lagi
                            <ArrowRight className="w-4 h-4 opacity-70" />
                        </button>
                        <p className="mt-4 flex items-center justify-center gap-2 text-[11px] text-slate-500">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                            Sistem akan kembali otomatis setelah pemeliharaan selesai
                        </p>
                    </div>
                </div>

                <p className="text-center mt-6 text-[11px] text-slate-600">
                    © {new Date().getFullYear()} Prasasti Group · Finance System
                </p>
            </div>
        </div>
    );
};

export default MaintenancePage;
