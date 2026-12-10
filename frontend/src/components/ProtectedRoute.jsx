import React, { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getMaintenanceMode } from '../lib/api';
import EmailRequiredModal from './EmailRequiredModal';
import MaintenancePage from '../pages/MaintenancePage';

const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, isLoading, isSuspended, userRole } = useAuth();
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [checkingMaintenance, setCheckingMaintenance] = useState(true);

  useEffect(() => {
    let alive = true;

    const checkMaintenance = async () => {
      try {
        const status = await getMaintenanceMode();
        if (alive) setIsMaintenance(status);
      } catch (error) {
        console.error('Error checking maintenance:', error);
      } finally {
        if (alive) setCheckingMaintenance(false);
      }
    };

    // Cek saat mount, lalu tiap 30 detik supaya jadwal yang mulai di tengah
    // sesi langsung mem-blokir user tanpa perlu refresh manual.
    checkMaintenance();
    const timer = setInterval(checkMaintenance, 30000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  // Show loading spinner saat checking authentication
  if (isLoading || checkingMaintenance) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600 font-medium">Loading...</p>
        </div>
      </div>
    );
  }

  // Redirect ke login jika belum authenticated
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (isSuspended) {
    return <Navigate to="/login" replace />;
  }

  // Maintenance mode check: only administrators can access
  if (isMaintenance && userRole?.toLowerCase() !== 'administrator') {
    return <MaintenancePage />;
  }

  return (
    <>
      {children}
      <EmailRequiredModal />
    </>
  );
};

export default ProtectedRoute;
