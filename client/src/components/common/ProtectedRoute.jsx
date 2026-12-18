import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { LoadingSpinner } from './StateViews';

export default function ProtectedRoute() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner fullScreen label="Verifying session..." />;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}
