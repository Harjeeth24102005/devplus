import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import ProtectedRoute from './components/common/ProtectedRoute';
import DashboardLayout from './components/layout/DashboardLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import DashboardPage from './pages/DashboardPage';
import MonitoringPage from './pages/MonitoringPage';
import MonitoringDetailsPage from './pages/MonitoringDetailsPage';
import WebsiteScannerPage from './pages/WebsiteScannerPage';
import ApiMonitoringPage from './pages/ApiMonitoringPage';
import ApplicationsPage from './pages/ApplicationsPage';
import ApplicationDetailsPage from './pages/ApplicationDetailsPage';
import EventsPage from './pages/EventsPage';
import TracesPage from './pages/TracesPage';
import IncidentsPage from './pages/IncidentsPage';
import IncidentDetailsPage from './pages/IncidentDetailsPage';
import ApplicationHealthPage from './pages/ApplicationHealthPage';
import ReportsPage from './pages/ReportsPage';
import AlertsPage from './pages/AlertsPage';
import StatusPagesPage from './pages/StatusPagesPage';
import PublicStatusPage from './pages/PublicStatusPage';
import DependenciesPage from './pages/DependenciesPage';
import MaintenancePage from './pages/MaintenancePage';
import HelpPage from './pages/HelpPage';
import SettingsPage from './pages/SettingsPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/status/:slug" element={<PublicStatusPage />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<DashboardLayout />}>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/monitoring" element={<MonitoringPage />} />
                <Route path="/monitoring/:id" element={<MonitoringDetailsPage />} />
                <Route path="/scanner" element={<WebsiteScannerPage />} />
                <Route path="/api-monitoring" element={<ApiMonitoringPage />} />
                <Route path="/applications" element={<ApplicationsPage />} />
                <Route path="/applications/:id" element={<ApplicationDetailsPage />} />
                <Route path="/events" element={<EventsPage />} />
                <Route path="/traces" element={<TracesPage />} />
                <Route path="/incidents" element={<IncidentsPage />} />
                <Route path="/incidents/:id" element={<IncidentDetailsPage />} />
                <Route path="/health" element={<ApplicationHealthPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/alerts" element={<AlertsPage />} />
                <Route path="/status-pages" element={<StatusPagesPage />} />
                <Route path="/dependencies" element={<DependenciesPage />} />
                <Route path="/maintenance" element={<MaintenancePage />} />
                <Route path="/help" element={<HelpPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
            </Route>

            <Route path="/dashboard" element={<Navigate to="/" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
