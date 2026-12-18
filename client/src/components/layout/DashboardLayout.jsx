import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  ChevronRight,
  Globe,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useSocket } from '../../hooks/useSocket';
import api from '../../services/api';
import OnboardingTutorial from '../tutorial/OnboardingTutorial';

const NAV_GROUPS = [
  {
    label: 'Monitor',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true, tutorialKey: 'dashboard' },
      { to: '/scanner', label: 'Website Checker', icon: Globe, tutorialKey: 'scanner' },
      { to: '/applications', label: 'Apps & APIs', icon: Boxes, tutorialKey: 'applications' },
      { to: '/events', label: 'Event Logs', icon: Activity, tutorialKey: 'events' },
      { to: '/incidents', label: 'Incidents', icon: AlertTriangle, tutorialKey: 'incidents' },
    ],
  },
  {
    label: 'Guide & Account',
    items: [
      { to: '/help', label: 'How It Works', icon: HelpCircle },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

const ROUTE_TITLES = {
  '/': 'Overview',
  '/scanner': 'Website Checker',
  '/applications': 'Apps & APIs',
  '/events': 'Event Logs',
  '/incidents': 'Incidents',
  '/help': 'How It Works',
  '/settings': 'Settings',
  '/monitoring': 'Scheduled Targets',
  '/api-monitoring': 'API Monitoring',
  '/health': 'Service Health',
  '/reports': 'Reports',
  '/alerts': 'Alerts',
  '/status-pages': 'Status Pages',
  '/dependencies': 'Dependencies',
  '/traces': 'Request Traces',
  '/maintenance': 'Maintenance',
};

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [openIncidents, setOpenIncidents] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [tutorialTarget, setTutorialTarget] = useState(null);

  const loadIndicators = useCallback(async () => {
    try {
      const [incRes, notifRes] = await Promise.all([
        api.get('/incidents', { params: { limit: 5 } }),
        api.get('/alerts/notifications'),
      ]);
      const items = incRes.data?.data?.items || [];
      setOpenIncidents(items.filter((i) => i.status !== 'Resolved').slice(0, 5));
      setNotifications(notifRes.data?.data || []);
    } catch {
      // Silent indicator fallback
    }
  }, []);

  const { connected } = useSocket({
    'incident:created': (inc) => {
      toast.error(`Incident triggered: ${inc.title}`);
      loadIndicators();
    },
    'incident:updated': () => loadIndicators(),
    'monitoring:recovered': (payload) => {
      toast.success(`Recovered: ${payload.name}`);
      loadIndicators();
    },
    'notification:created': (notif) => {
      setNotifications((prev) => [notif, ...prev].slice(0, 50));
    },
  });

  useEffect(() => {
    loadIndicators();
    if (!connected) {
      const timer = setInterval(loadIndicators, 60000);
      return () => clearInterval(timer);
    }
    return undefined;
  }, [connected, loadIndicators]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const breadcrumbs = useMemo(() => {
    const parts = location.pathname.split('/').filter(Boolean);
    if (!parts.length) return [{ label: 'Overview', to: '/' }];
    const base = `/${parts[0]}`;
    const crumbs = [{ label: 'Overview', to: '/' }];
    crumbs.push({ label: ROUTE_TITLES[base] || parts[0], to: base });
    if (parts.length > 1) crumbs.push({ label: 'Details', to: location.pathname });
    return crumbs;
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    toast.info('Signed out of DevPulse');
    navigate('/login');
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch('/alerts/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // Ignore
    }
  };

  const renderSidebar = () => (
    <div className="flex h-full flex-col bg-[#EEEAE1] border-r border-[#D6D3D1]">
      <div className="flex items-center justify-between px-4 py-4 border-b border-[#D6D3D1]">
        <Link to="/" className="flex items-center gap-2.5" onClick={() => setMobileOpen(false)}>
          <div className="w-8 h-8 rounded-md bg-[#1D4ED8] flex items-center justify-center text-white">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <span className="font-heading text-base font-bold tracking-tight text-[#18181B]">DevPulse</span>
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
              Web & API Monitor
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-[#71717A] hover:text-[#18181B] p-1"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Primary Sidebar Navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
              {group.label}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isHighlighted = tutorialTarget && tutorialTarget === item.tutorialKey;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    data-tutorial-target={item.tutorialKey || undefined}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-[#FFFFFF] text-[#1D4ED8] border border-[#D6D3D1] font-semibold'
                          : 'text-[#18181B] hover:bg-[#FFFFFF]/70 border border-transparent'
                      } ${isHighlighted ? 'ring-2 ring-[#1D4ED8] bg-[#FFFFFF]' : ''}`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-[#D6D3D1]">
        <div className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] p-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-[#18181B]">Connection</span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span
                className={`w-2 h-2 rounded-full ${connected ? 'bg-[#15803D]' : 'bg-[#B45309]'}`}
                aria-hidden="true"
              />
              <span className={connected ? 'text-[#15803D]' : 'text-[#71717A]'}>
                {connected ? 'Live' : 'Polling'}
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F2EB] text-[#18181B]">
      <aside className="hidden lg:block w-56 shrink-0 sticky top-0 h-screen">
        {renderSidebar()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#18181B]/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] h-full z-10">{renderSidebar()}</aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b border-[#D6D3D1] bg-[#F5F2EB] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-[#D6D3D1] bg-[#FFFFFF] text-[#18181B]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm truncate">
              {breadcrumbs.map((crumb, idx) => (
                <span key={crumb.to} className="flex items-center gap-1.5">
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#71717A]" />}
                  {idx === breadcrumbs.length - 1 ? (
                    <span className="font-semibold text-[#18181B] truncate">{crumb.label}</span>
                  ) : (
                    <Link to={crumb.to} className="text-[#71717A] hover:text-[#1D4ED8] transition-colors">
                      {crumb.label}
                    </Link>
                  )}
                </span>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-md border border-[#D6D3D1] bg-[#FFFFFF] text-[#18181B] hover:bg-[#EEEAE1] transition-colors"
                aria-label="Notifications and active incidents"
              >
                <Bell className="w-4 h-4" />
                {(unreadCount > 0 || openIncidents.length > 0) && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#B91C1C] text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {unreadCount + openIncidents.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 dp-card shadow-md p-3.5 z-50">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#18181B]">
                      Alerts & Active Incidents
                    </span>
                    {unreadCount > 0 && (
                      <button type="button" onClick={handleMarkAllRead} className="text-xs font-medium text-[#1D4ED8] hover:underline">
                        Mark read
                      </button>
                    )}
                  </div>

                  {openIncidents.length === 0 && notifications.length === 0 ? (
                    <p className="text-xs text-[#71717A] py-4 text-center">No unread alerts or active incidents.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto">
                      {openIncidents.map((inc) => (
                        <Link
                          key={inc._id}
                          to={`/incidents/${inc._id}`}
                          onClick={() => setNotifOpen(false)}
                          className="block rounded border border-[#D6D3D1] bg-[#EEEAE1]/60 p-2.5 hover:border-[#1D4ED8]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#18181B] truncate">{inc.title}</span>
                            <span className="text-[11px] font-semibold text-[#B91C1C]">{inc.severity}</span>
                          </div>
                          <p className="text-[11px] text-[#71717A] mt-0.5 truncate">
                            {inc.application?.name || inc.monitoringTarget?.name || 'Service'} · {inc.endpoint}
                          </p>
                        </Link>
                      ))}
                      {notifications.slice(0, 5).map((n) => (
                        <div key={n._id} className="rounded border border-[#D6D3D1] bg-[#FFFFFF] p-2.5 text-xs">
                          <span className="font-semibold text-[#18181B]">{n.title}</span>
                          <p className="text-[11px] text-[#71717A] mt-0.5">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-2.5 py-1.5 hover:bg-[#EEEAE1] transition-colors"
              >
                <div className="w-6 h-6 rounded bg-[#1D4ED8] text-white text-xs font-bold flex items-center justify-center">
                  {user?.name?.charAt(0)?.toUpperCase() || 'U'}
                </div>
                <span className="hidden sm:block text-xs font-semibold text-[#18181B] max-w-[140px] truncate">
                  {user?.name || 'Account'}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 dp-card shadow-md p-2 z-50">
                  <div className="px-3 py-2 border-b border-[#D6D3D1] mb-1">
                    <p className="text-xs font-semibold text-[#18181B] truncate">{user?.name}</p>
                    <p className="text-[11px] text-[#71717A] truncate">{user?.email}</p>
                  </div>
                  <Link
                    to="/settings"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 rounded text-xs font-medium text-[#18181B] hover:bg-[#EEEAE1]"
                  >
                    <UserIcon className="w-3.5 h-3.5" />
                    Settings
                  </Link>
                  <Link
                    to="/help"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 rounded text-xs font-medium text-[#18181B] hover:bg-[#EEEAE1]"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    How It Works
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded text-xs font-medium text-[#B91C1C] hover:bg-[#B91C1C]/8"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1280px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <OnboardingTutorial onHighlightChange={setTutorialTarget} />
    </div>
  );
}
