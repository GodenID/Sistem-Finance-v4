import React, { useState, useEffect } from 'react';
import { Wrench, X, Clock } from 'lucide-react';
import { getMaintenanceStatus } from '../lib/api';

const formatWaktu = (value) => {
    if (!value) return '-';
    return new Date(value).toLocaleString('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
};

/** Banner otomatis saat ada jendela maintenance yang akan segera mulai / sedang aktif. */
const DISMISS_KEY = 'maintenance_banner_dismissed';

const MaintenanceBanner = () => {
    const [status, setStatus] = useState(null);
    const [dismissedId, setDismissedId] = useState(() => {
        try { return localStorage.getItem(DISMISS_KEY) || ''; } catch { return ''; }
    });

    const refresh = async () => {
        try {
            const data = await getMaintenanceStatus();
            setStatus(data);
        } catch {
            setStatus(null);
        }
    };

    useEffect(() => {
        refresh();
        const timer = setInterval(refresh, 60000);
        return () => clearInterval(timer);
    }, []);

    if (!status?.window || status.phase === 'none') return null;
    if (dismissedId === status.window.id) return null;

    const closeBanner = () => {
        try { localStorage.setItem(DISMISS_KEY, status.window.id); } catch { /* abaikan */ }
        setDismissedId(status.window.id);
    };

    const active = status.phase === 'active';

    return (
        <div className={`relative z-40 px-4 py-2.5 text-sm ${active ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-900 border-b border-amber-200'}`}>
            <div className="max-w-7xl mx-auto flex items-center gap-3">
                <Wrench className={`w-4 h-4 flex-shrink-0 ${active ? 'text-white' : 'text-amber-700'}`} />
                <div className="flex-1 min-w-0">
                    <span className="font-semibold">{active ? 'Maintenance sedang berlangsung' : 'Maintenance terjadwal'}</span>
                    <span className="mx-2 opacity-60">•</span>
                    <span className="font-medium">{status.window.title}</span>
                    {status.window.message && <span className="ml-2 opacity-80 hidden sm:inline">{status.window.message}</span>}
                    {!active && (
                        <span className="ml-2 inline-flex items-center gap-1 opacity-80">
                            <Clock className="w-3 h-3" /> mulai {formatWaktu(status.window.starts_at)}
                        </span>
                    )}
                </div>
                <button
                    onClick={closeBanner}
                    aria-label="Tutup notifikasi maintenance"
                    className={`p-1 rounded hover:bg-black/10 ${active ? 'text-white' : 'text-amber-800'}`}
                >
                    <X className="w-4 h-4" />
                </button>
            </div>
        </div>
    );
};

export default MaintenanceBanner;
