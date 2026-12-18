import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  Clock,
  Globe,
  RefreshCw,
  Search,
  ShieldAlert,
  Webhook,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../services/api';
import { useSocket } from '../hooks/useSocket';
import StatCard from '../components/common/StatCard';
import Badge from '../components/common/Badge';
import { ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatRelativeTime } from '../services/formatters';

export default function DashboardPage() {
  const navigate = useNavigate();
  const [quickUrl, setQuickUrl] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchOverview = useCallback(async () => {
    try {
      const res = await api.get('/dashboard/overview', { params: { range: '24h' } });
      setData(res.data.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useSocket({
    'monitoring:check': fetchOverview,
    'monitoring:incident': fetchOverview,
    'monitoring:recovered': fetchOverview,
    'event:created': fetchOverview,
    'incident:created': fetchOverview,
    'incident:updated': fetchOverview,
  });

  const handleQuickScan = (e) => {
    e.preventDefault();
    if (!quickUrl.trim()) return;
    let normalized = quickUrl.trim();
    if (!/^https?:\/\//i.test(normalized)) normalized = `https://${normalized}`;
    navigate(`/scanner?url=${encodeURIComponent(normalized)}`);
  };

  if (loading && !data) return <LoadingSpinner label="Loading monitoring telemetry..." />;

  const m = data?.metrics || {};
  const mon = data?.monitoringSummary || {};
  const web = data?.websiteMonitoring || {};
  const inc = data?.incidentSummary || {};
  const series = data?.series || [];
  const recentScans = data?.recentActivity?.recentScans || [];
  const recentIncidents = data?.recentIncidents || [];

  return (
    <div className="space-y-6">
      {/* Purpose Hero + Quick Website Check */}
      <section className="dp-card p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-bold text-[#18181B]">Welcome to DevPulse</h1>
            <p className="text-sm text-[#52525B] mt-1 leading-relaxed">
              DevPulse checks whether your website is online, fast, properly secured with HTTPS headers, and free of broken links — and lets you track backend API errors and incidents in one simple workspace.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link to="/scanner" className="dp-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs">
              <Globe className="w-3.5 h-3.5" />
              Monitor Website
            </Link>
            <Link to="/applications" className="dp-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs">
              <Webhook className="w-3.5 h-3.5 text-[#1D4ED8]" />
              Monitor API
            </Link>
            <button
              type="button"
              onClick={fetchOverview}
              className="dp-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              aria-label="Refresh dashboard"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>

        <form onSubmit={handleQuickScan} className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t border-[#D6D3D1]">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder="Paste any website URL to check right now (e.g. https://example.com)"
              className="dp-input w-full pl-9 pr-3 py-2.5 text-sm"
            />
          </div>
          <button type="submit" className="dp-btn-primary inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs">
            Check Website Now
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>
      </section>

      <ErrorBanner message={error} onRetry={fetchOverview} />

      {/* 4 Essential Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Websites Checked"
          value={web.totalWebsitesScanned ?? 0}
          subtext={`${web.totalScans ?? 0} total scans`}
          icon={Globe}
          tone="cobalt"
        />
        <StatCard
          label="Sites With Issues"
          value={web.websitesWithIssues ?? 0}
          subtext={`${web.websitesAvailable ?? 0} reachable`}
          icon={ShieldAlert}
          tone="amber"
        />
        <StatCard
          label="Apps & API Targets"
          value={(m.totalApplications ?? 0) + (mon.totalTargets ?? 0)}
          subtext={`${m.averageResponseTime ?? 0} ms avg event`}
          icon={Boxes}
          tone="cobalt"
        />
        <StatCard
          label="Open Incidents"
          value={inc.open ?? 0}
          subtext={`${inc.resolved ?? 0} resolved`}
          icon={AlertTriangle}
          tone="red"
        />
      </div>

      {/* How DevPulse Works */}
      <section className="dp-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#18181B]">How DevPulse Works</h2>
          <Link to="/help" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
            Full Guide
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="dp-card-subtle p-4 space-y-1">
            <strong className="text-sm text-[#18181B] block">1. Inspect Any Public Website</strong>
            <p className="text-[#52525B] leading-relaxed">
              Use <strong>Website Checker</strong> to inspect reachability, speed, TLS certificates, security headers (HSTS, CSP, nosniff, X-Frame-Options), mobile viewport, mixed content, and broken internal links.
            </p>
          </div>
          <div className="dp-card-subtle p-4 space-y-1">
            <strong className="text-sm text-[#18181B] block">2. Monitor APIs & Backend Apps</strong>
            <p className="text-[#52525B] leading-relaxed">
              Open <strong>Apps & APIs</strong> to run scheduled HTTP/JSON checks on API URLs or generate an API key to send real error and latency events from your backend.
            </p>
          </div>
          <div className="dp-card-subtle p-4 space-y-1">
            <strong className="text-sm text-[#18181B] block">3. Track & Resolve Incidents</strong>
            <p className="text-[#52525B] leading-relaxed">
              Repeated check failures or API error spikes automatically open an incident under <strong>Incidents</strong> and resolve cleanly when your service recovers.
            </p>
          </div>
        </div>
      </section>

      {/* Recent Scans & Recent Incidents */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="dp-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#18181B] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#1D4ED8]" />
              Recent Website Checks
            </h2>
            <Link to="/scanner" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
              Open Checker
            </Link>
          </div>

          {recentScans.length === 0 ? (
            <p className="text-xs text-[#71717A] py-6 text-center">
              No websites checked yet. Paste a URL above to run your first real check.
            </p>
          ) : (
            <div className="space-y-2">
              {recentScans.map((scan) => (
                <Link
                  key={scan._id}
                  to={`/scanner?url=${encodeURIComponent(scan.websiteUrl)}`}
                  className="flex items-center justify-between gap-3 rounded border border-[#D6D3D1] p-3 hover:border-[#1D4ED8]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#18181B] truncate">{scan.websiteUrl}</p>
                    <p className="text-[11px] text-[#71717A] tabular-nums mt-0.5">
                      HTTP {scan.httpStatusCode ?? 'Err'} · {scan.responseTime ?? '—'} ms · {scan.detectedIssues?.length || 0} issue(s) · {formatRelativeTime(scan.createdAt)}
                    </p>
                  </div>
                  <Badge value={scan.scanStatus} />
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="dp-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#18181B] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#B91C1C]" />
              Recent Incidents
            </h2>
            <Link to="/incidents" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
              All Incidents
            </Link>
          </div>

          {recentIncidents.length === 0 ? (
            <p className="text-xs text-[#71717A] py-6 text-center">
              No incidents recorded. Incidents appear automatically when scheduled checks fail or app error thresholds are exceeded.
            </p>
          ) : (
            <div className="space-y-2">
              {recentIncidents.map((item) => (
                <Link
                  key={item._id}
                  to={`/incidents/${item._id}`}
                  className="flex items-center justify-between gap-3 rounded border border-[#D6D3D1] p-3 hover:border-[#1D4ED8]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#18181B] truncate">{item.title}</p>
                    <p className="text-[11px] text-[#71717A] mt-0.5">
                      {item.application?.name || item.monitoringTarget?.name || 'Service'} · {formatRelativeTime(item.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge value={item.severity} />
                    <Badge value={item.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Real Application Traffic Chart (shown only when real app events exist) */}
      {series.length > 0 && (
        <section className="dp-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#18181B] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#1D4ED8]" />
              Connected Application Requests (24h)
            </h2>
            <Link to="/events" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
              View Event Logs
            </Link>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series}>
                <CartesianGrid stroke="#D6D3D1" strokeDasharray="3 3" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#71717A' }} />
                <YAxis tick={{ fontSize: 11, fill: '#71717A' }} />
                <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#D6D3D1', fontSize: 12 }} />
                <Bar dataKey="successful" name="Success" fill="#15803D" radius={[2, 2, 0, 0]} />
                <Bar dataKey="failures" name="Failures" fill="#B91C1C" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}
