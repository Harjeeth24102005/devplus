import { useCallback, useEffect, useState } from 'react';
import { Download, FileBarChart2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import Badge from '../components/common/Badge';
import StatCard from '../components/common/StatCard';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';

const RANGES = [
  { value: '24h', label: 'Last 24 Hours' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: 'all', label: 'All Time' },
];

export default function ReportsPage() {
  const toast = useToast();
  const [range, setRange] = useState('7d');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/reports', { params: { range } });
      setReport(data.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to generate monitoring report');
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const response = await api.get('/reports/export', {
        params: { range },
        responseType: 'blob',
      });
      const blobUrl = window.URL.createObjectURL(new Blob([response.data], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', `devpulse-report-${range}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
      toast.success('CSV monitoring report downloaded');
    } catch {
      toast.error('Unable to export CSV report');
    } finally {
      setExporting(false);
    }
  };

  if (loading && !report) return <LoadingSpinner label="Aggregating monitoring report..." />;

  const s = report?.summary || {};
  const breakdown = report?.targetBreakdown || [];
  const trends = report?.performanceTrends || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B]">Monitoring Reports</h1>
          <p className="text-sm text-[#71717A] mt-0.5">
            Uptime, downtime, response-time statistics, TLS status, and incident counts calculated from MongoDB records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Report window"
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="dp-input px-3 py-2 text-xs font-medium"
          >
            {RANGES.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="dp-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadReport} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Uptime"
          value={s.uptimePercentage !== null && s.uptimePercentage !== undefined ? `${s.uptimePercentage}%` : 'No checks'}
          subtext={`${s.totalChecks ?? 0} checks`}
          icon={FileBarChart2}
          tone="green"
        />
        <StatCard label="Failed Checks (Downtime)" value={s.downtimeChecks ?? 0} tone="red" />
        <StatCard
          label="Avg Response Time"
          value={s.avgResponseTimeMs !== null && s.avgResponseTimeMs !== undefined ? `${s.avgResponseTimeMs} ms` : '—'}
          subtext={s.minResponseTimeMs !== null ? `${s.minResponseTimeMs}–${s.maxResponseTimeMs} ms` : undefined}
          tone="cobalt"
        />
        <StatCard
          label="Application Error Rate"
          value={s.errorRatePercentage !== null && s.errorRatePercentage !== undefined ? `${s.errorRatePercentage}%` : 'No events'}
          subtext={`${s.incidentsTotal ?? 0} incidents`}
          tone="amber"
        />
      </div>

      <section className="dp-card p-5">
        <h2 className="text-sm font-bold text-[#18181B] mb-3">Daily Average Response Time</h2>
        {trends.length === 0 ? (
          <EmptyState
            title="No check data in selected window"
            description="Run website or API checks to generate real daily performance trends."
          />
        ) : (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trends}>
                <CartesianGrid stroke="#D6D3D1" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#71717A' }} />
                <YAxis tick={{ fontSize: 11, fill: '#71717A' }} unit="ms" />
                <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#D6D3D1', fontSize: 12 }} />
                <Bar dataKey="avgResponseMs" name="Avg Latency (ms)" fill="#1D4ED8" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section className="dp-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#D6D3D1]">
          <h2 className="text-sm font-bold text-[#18181B]">Per-Target Availability & TLS Breakdown</h2>
        </div>

        {breakdown.length === 0 ? (
          <EmptyState title="No monitoring targets yet" description="Add targets in Unified Monitoring to see per-service reports." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#D6D3D1] bg-[#EEEAE1] text-[11px] uppercase tracking-wider text-[#71717A]">
                  <th className="py-2.5 px-4">Target</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Health</th>
                  <th className="py-2.5 px-4">TLS Status</th>
                  <th className="py-2.5 px-4">Checks</th>
                  <th className="py-2.5 px-4">Uptime</th>
                  <th className="py-2.5 px-4">Avg Latency</th>
                  <th className="py-2.5 px-4">Anomalies</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3D1]">
                {breakdown.map((row) => (
                  <tr key={row._id}>
                    <td className="py-2.5 px-4 font-semibold text-[#18181B]">{row.name}</td>
                    <td className="py-2.5 px-4 uppercase">{row.type}</td>
                    <td className="py-2.5 px-4"><Badge value={row.healthStatus} /></td>
                    <td className="py-2.5 px-4"><Badge value={row.sslStatus} /></td>
                    <td className="py-2.5 px-4 tabular-nums">{row.checks}</td>
                    <td className="py-2.5 px-4 tabular-nums">
                      {row.uptimePercentage !== null ? `${row.uptimePercentage}%` : 'Insufficient Data'}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums">
                      {row.avgResponseMs !== null ? `${row.avgResponseMs} ms` : '—'}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums">{row.anomalies}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
