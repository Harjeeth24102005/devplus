import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  PauseCircle,
  Play,
  PlayCircle,
  Shield,
  Square,
} from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { useSocket } from '../hooks/useSocket';
import Badge from '../components/common/Badge';
import ConfirmModal from '../components/common/ConfirmModal';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatDateTime } from '../services/formatters';

const DESTRUCTIVE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

export default function MonitoringDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  const [confirmDestructive, setConfirmDestructive] = useState(false);

  const loadDetail = useCallback(async () => {
    try {
      const { data } = await api.get(`/monitoring/${id}`);
      setDetail(data.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load monitoring target details');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useSocket({
    'monitoring:check': (payload) => {
      if (String(payload?.targetId) === id) loadDetail();
    },
    'monitoring:recovered': (payload) => {
      if (String(payload?.targetId) === id) loadDetail();
    },
  });

  const executeCheck = async () => {
    setConfirmDestructive(false);
    setRunning(true);
    try {
      const { data } = await api.post(`/monitoring/${id}/check`);
      toast.success(data.message || 'Check completed');
      await loadDetail();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Check failed');
    } finally {
      setRunning(false);
    }
  };

  const handleRunCheck = () => {
    if (detail?.target?.type === 'api' && DESTRUCTIVE_METHODS.includes(detail.target.method)) {
      setConfirmDestructive(true);
      return;
    }
    executeCheck();
  };

  const handleCancelCheck = async () => {
    try {
      await api.post(`/monitoring/${id}/cancel`);
      toast.info('Check cancellation requested');
    } catch {
      toast.error('Unable to cancel check');
    }
  };

  const handleTogglePause = async () => {
    if (!detail?.target) return;
    try {
      const { data } = await api.patch(`/monitoring/${id}/pause`, { isPaused: !detail.target.isPaused });
      toast.success(data.message);
      await loadDetail();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to update pause state');
    }
  };

  if (loading) return <LoadingSpinner label="Loading monitoring target details..." />;
  if (error && !detail) return <ErrorBanner message={error} onRetry={loadDetail} />;
  if (!detail) return null;

  const { target, checks, incidents, comparison } = detail;
  const latestCheck = checks[0] || null;
  const chartData = [...checks]
    .reverse()
    .filter((c) => c.responseTimeMs !== null)
    .map((c) => ({
      time: new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      latency: c.responseTimeMs,
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => navigate('/monitoring')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Unified Monitoring
          </button>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded border border-[#D6D3D1] bg-[#EEEAE1] text-[#18181B]">
              {target.type}
            </span>
            <h1 className="text-2xl font-bold text-[#18181B]">{target.name}</h1>
            <Badge value={target.healthStatus} />
          </div>
          <p className="text-xs font-mono text-[#71717A] mt-1 break-all">
            {target.method} {target.url} · Checked every {target.intervalMinutes} min
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {running ? (
            <button
              type="button"
              onClick={handleCancelCheck}
              className="dp-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#B91C1C]"
            >
              <Square className="w-3.5 h-3.5" />
              Cancel Check
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRunCheck}
              className="dp-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <Play className="w-3.5 h-3.5" />
              Run Check Now
            </button>
          )}
          <button
            type="button"
            onClick={handleTogglePause}
            className="dp-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            {target.isPaused ? <PlayCircle className="w-4 h-4 text-[#15803D]" /> : <PauseCircle className="w-4 h-4 text-[#B45309]" />}
            {target.isPaused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="dp-card p-4">
          <span className="text-xs text-[#71717A] block">HTTP Status</span>
          <strong className="text-xl font-bold text-[#18181B] font-mono mt-1 block">
            {target.lastStatusCode ?? '—'}
          </strong>
        </div>
        <div className="dp-card p-4">
          <span className="text-xs text-[#71717A] block">Response Time</span>
          <strong className="text-xl font-bold text-[#18181B] tabular-nums mt-1 block">
            {target.lastResponseTimeMs !== null ? `${target.lastResponseTimeMs} ms` : '—'}
          </strong>
          {comparison?.deltaMs !== null && comparison?.deltaMs !== undefined && (
            <span className="text-[11px] text-[#71717A]">
              {comparison.deltaMs > 0 ? `+${comparison.deltaMs} ms vs prev` : `${comparison.deltaMs} ms vs prev`}
            </span>
          )}
        </div>
        <div className="dp-card p-4">
          <span className="text-xs text-[#71717A] block">TLS Certificate</span>
          <div className="mt-1.5 flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#1D4ED8]" />
            <Badge value={target.lastSslStatus || 'Unavailable'} />
          </div>
          {target.lastSslExpiryDate && (
            <span className="text-[11px] text-[#71717A] mt-1 block">
              Expires {new Date(target.lastSslExpiryDate).toLocaleDateString()}
            </span>
          )}
        </div>
        <div className="dp-card p-4">
          <span className="text-xs text-[#71717A] block">Last Checked</span>
          <strong className="text-sm font-semibold text-[#18181B] mt-1 block">
            {target.lastCheckedAt ? formatDateTime(target.lastCheckedAt) : 'Not checked yet'}
          </strong>
        </div>
      </div>

      {/* Explainable Statistical Anomaly Detection */}
      <section className="dp-card p-5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#18181B] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#1D4ED8]" />
            Statistical Latency Anomaly Detection
          </h2>
          <Badge value={latestCheck?.anomalyDetails?.status || 'Insufficient Data'} />
        </div>
        {!latestCheck ? (
          <p className="text-xs text-[#71717A]">
            Run at least 5 non-cancelled checks to compute a historical moving-average latency baseline.
          </p>
        ) : (
          <div className="text-xs text-[#52525B] space-y-1">
            <p>{latestCheck.anomalyDetails?.explanation || 'Awaiting sufficient historical samples.'}</p>
            {latestCheck.anomalyDetails?.baselineMean !== null && latestCheck.anomalyDetails?.baselineMean !== undefined && (
              <p className="font-mono text-[11px] text-[#71717A] tabular-nums">
                Measured: {latestCheck.anomalyDetails.measuredValue} ms · Baseline Mean: {latestCheck.anomalyDetails.baselineMean} ms · StdDev: {latestCheck.anomalyDetails.baselineStdDev} ms · Delta: {latestCheck.anomalyDetails.differenceMs} ms
              </p>
            )}
          </div>
        )}
      </section>

      {/* Latency Chart */}
      <section className="dp-card p-5">
        <h2 className="text-sm font-bold text-[#18181B] mb-3">Actual Check Latency History</h2>
        {chartData.length === 0 ? (
          <EmptyState
            title="No check measurements yet"
            description="Click Run Check Now above or wait for the scheduled interval."
          />
        ) : (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid stroke="#D6D3D1" strokeDasharray="3 3" />
                <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#71717A' }} />
                <YAxis tick={{ fontSize: 11, fill: '#71717A' }} unit="ms" />
                <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#D6D3D1', fontSize: 12 }} />
                <Line type="monotone" dataKey="latency" name="Response Time (ms)" stroke="#1D4ED8" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Latest Issues & Recommendations */}
      {latestCheck && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="dp-card p-5">
            <h2 className="text-sm font-bold text-[#18181B] mb-2">
              Detected Issues ({latestCheck.issues?.length || 0})
            </h2>
            {latestCheck.issues?.length ? (
              <ul className="space-y-1.5 text-xs text-[#B91C1C]">
                {latestCheck.issues.map((issue, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{issue}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#15803D] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Latest check completed without detected issues.
              </p>
            )}
          </section>

          <section className="dp-card p-5">
            <h2 className="text-sm font-bold text-[#18181B] mb-2">Recommendations</h2>
            <ul className="space-y-1.5 text-xs text-[#52525B]">
              {(latestCheck.recommendations || []).map((rec, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <Clock className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {/* Check History Table & Related Incidents */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 dp-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#D6D3D1]">
            <h2 className="text-sm font-bold text-[#18181B]">Check Execution History</h2>
          </div>
          {checks.length === 0 ? (
            <EmptyState title="No checks recorded" description="Run Check Now to capture your first check record." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#D6D3D1] bg-[#EEEAE1] text-[11px] uppercase tracking-wider text-[#71717A]">
                    <th className="py-2.5 px-3.5">Time</th>
                    <th className="py-2.5 px-3.5">Trigger</th>
                    <th className="py-2.5 px-3.5">Status</th>
                    <th className="py-2.5 px-3.5">Latency</th>
                    <th className="py-2.5 px-3.5">Health</th>
                    <th className="py-2.5 px-3.5">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D6D3D1]">
                  {checks.map((chk) => (
                    <tr key={chk._id}>
                      <td className="py-2.5 px-3.5 text-[#71717A] whitespace-nowrap">{formatDateTime(chk.createdAt)}</td>
                      <td className="py-2.5 px-3.5 capitalize">{chk.triggerType}</td>
                      <td className="py-2.5 px-3.5 font-mono tabular-nums">{chk.statusCode ?? 'Err'}</td>
                      <td className="py-2.5 px-3.5 tabular-nums">{chk.responseTimeMs !== null ? `${chk.responseTimeMs} ms` : '—'}</td>
                      <td className="py-2.5 px-3.5"><Badge value={chk.healthStatus} /></td>
                      <td className="py-2.5 px-3.5 text-[#71717A]">
                        {chk.inMaintenance ? 'Maintenance · ' : ''}
                        {chk.responseChanged ? 'Response changed · ' : ''}
                        {chk.issues?.[0] || 'OK'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-4 dp-card p-5 h-fit">
          <h2 className="text-sm font-bold text-[#18181B] mb-3">Related Incidents</h2>
          {incidents.length === 0 ? (
            <p className="text-xs text-[#71717A] py-4">No incidents generated for this target.</p>
          ) : (
            <div className="space-y-2">
              {incidents.map((inc) => (
                <Link
                  key={inc._id}
                  to={`/incidents/${inc._id}`}
                  className="block rounded border border-[#D6D3D1] p-2.5 hover:border-[#1D4ED8]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#18181B] truncate">{inc.title}</span>
                    <Badge value={inc.status} />
                  </div>
                  <p className="text-[11px] text-[#71717A] mt-1">{formatDateTime(inc.createdAt)}</p>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={confirmDestructive}
        title={`Confirm ${target.method} Execution`}
        message={`This API target uses ${target.method}, which may modify data on ${target.url}. Confirm manual execution?`}
        confirmLabel={`Run ${target.method} Check`}
        danger={true}
        onConfirm={executeCheck}
        onCancel={() => setConfirmDestructive(false)}
      />
    </div>
  );
}
