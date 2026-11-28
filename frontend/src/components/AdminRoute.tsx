import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import ProtectedRoute from './ProtectedRoute';
import { useAuthStore } from '../store/authStore';

export default function AdminRoute({ children }: { children: ReactNode }) {
  const role = useAuthStore((state) => state.role);
  return (
    <ProtectedRoute>
      {role === 'admin' ? <>{children}</> : <Navigate to="/dashboard" replace />}
    </ProtectedRoute>
  );
}
