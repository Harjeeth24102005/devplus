import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ExternalLink,
  Globe,
  PauseCircle,
  Play,
  PlayCircle,
  Plus,
  Search,
  Square,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { useSocket } from '../hooks/useSocket';
import Badge from '../components/common/Badge';
import ConfirmModal from '../components/common/ConfirmModal';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatRelativeTime } from '../services/formatters';

const DESTRUCTIVE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

const INITIAL_FORM = {
  name: '',
  type: 'url',
  url: '',
  method: 'GET',
  expectedStatus: 200,
  latencyThresholdMs: 1500,
  intervalMinutes: 5,
  consecutiveFailureThreshold: 1,
  checkLinks: true,
  maxLinks: 5,
  requireJson: false,
  authType: 'none',
  authHeaderName: 'Authorization',
  authSecret: '',
};

export default function MonitoringPage() {
  const toast = useToast();
  const [targets, setTargets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [runningId, setRunningId] = useState(null);
  const [destructiveConfirmTarget, setDestructiveConfirmTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadTargets = useCallback(async () => {
    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (typeFilter) params.type = typeFilter;
      if (statusFilter) params.status = statusFilter;
      const { data } = await api.get('/monitoring', { params });
      setTargets(data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load monitoring targets');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, statusFilter]);

  useEffect(() => {
    loadTargets();
  }, [loadTargets]);

  useSocket({
    'monitoring:check': loadTargets,
    'monitoring:recovered': loadTargets,
  });

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/monitoring', {
        ...form,
        expectedStatus: Number(form.expectedStatus),
        latencyThresholdMs: Number(form.latencyThresholdMs),
        intervalMinutes: Number(form.intervalMinutes),
        consecutiveFailureThreshold: Number(form.consecutiveFailureThreshold),
        maxLinks: Number(form.maxLinks),
      });
      toast.success(`Added ${form.type.toUpperCase()} target: ${form.name}`);
      setShowAdd(false);
      setForm(INITIAL_FORM);
      await loadTargets();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add monitoring target');
    } finally {
      setSubmitting(false);
    }
  };

  const executeCheck = async (target) => {
    setRunningId(target._id);
    setDestructiveConfirmTarget(null);
    try {
      const { data } = await api.post(`/monitoring/${target._id}/check`);
      toast.success(data.message || 'Check completed');
      await loadTargets();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Check failed');
    } finally {
      setRunningId(null);
    }
  };

  const handleRunCheckClick = (target) => {
    if (target.type === 'api' && DESTRUCTIVE_METHODS.includes(target.method)) {
      setDestructiveConfirmTarget(target);
      return;
    }
    executeCheck(target);
  };

  const handleCancelCheck = async (targetId) => {
    try {
      await api.post(`/monitoring/${targetId}/cancel`);
      toast.info('Cancellation requested');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to cancel check');
    }
  };

  const handleTogglePause = async (target) => {
    try {
      const { data } = await api.patch(`/monitoring/${target._id}/pause`, { isPaused: !target.isPaused });
      toast.success(data.message);
      await loadTargets();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to update monitoring state');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/monitoring/${deleteTarget._id}`);
      toast.success(`Deleted ${deleteTarget.name}`);
      setDeleteTarget(null);
      await loadTargets();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to delete target');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B]">Unified Monitoring Targets</h1>
          <p className="text-sm text-[#71717A] mt-0.5">
            Monitor public website URLs and REST API endpoints using one consistent engine, schedule, and incident pipeline.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="dp-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs self-start"
        >
          <Plus className="w-4 h-4" />
          Add Monitoring Target
        </button>
      </div>

      <InfoTip
        title="Unified URL & API Parity"
        text="Both URL and API targets record availability, HTTP status, latency, TLS status, consecutive failure triggers, automatic recovery, anomaly baselines, and scheduled cron checks."
      />

      <ErrorBanner message={error} onRetry={loadTargets} />

      <section className="dp-card p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search target name or URL..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="dp-input w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <select
          aria-label="Filter by type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="dp-input px-3 py-2 text-xs"
        >
          <option value="">All Target Types</option>
          <option value="url">Website URLs</option>
          <option value="api">API Endpoints</option>
        </select>

        <select
          aria-label="Filter by health status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="dp-input px-3 py-2 text-xs"
        >
          <option value="">All Health Statuses</option>
          <option value="Healthy">Healthy</option>
          <option value="Degraded">Degraded</option>
          <option value="Critical">Critical</option>
          <option value="Insufficient Data">Insufficient Data</option>
          <option value="Paused">Paused</option>
        </select>
      </section>

      <section className="dp-card overflow-hidden">
        {loading ? (
          <LoadingSpinner label="Loading monitoring targets..." />
        ) : targets.length === 0 ? (
          <EmptyState
            title="No monitoring targets configured"
            description="Add a website URL or REST API endpoint to start scheduled health, TLS, and performance checks."
            action={
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className="dp-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Plus className="w-4 h-4" />
                Add First Target
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#D6D3D1] bg-[#EEEAE1] text-[11px] uppercase tracking-wider text-[#71717A]">
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Health</th>
                  <th className="py-3 px-4">Status Code</th>
                  <th className="py-3 px-4">Latency</th>
                  <th className="py-3 px-4">Interval</th>
                  <th className="py-3 px-4">Last Checked</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3D1]">
                {targets.map((target) => {
                  const isRunning = runningId === target._id;
                  return (
                    <tr key={target._id} className="hover:bg-[#EEEAE1]/40 transition-colors">
                      <td className="py-3 px-4">
                        <Link to={`/monitoring/${target._id}`} className="font-semibold text-[#18181B] hover:text-[#1D4ED8] flex items-center gap-1.5">
                          {target.type === 'url' ? (
                            <Globe className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                          ) : (
                            <Webhook className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                          )}
                          <span>{target.name}</span>
                        </Link>
                        <span className="text-[11px] font-mono text-[#71717A] block truncate max-w-[280px]">
                          {target.method} {target.url}
                        </span>
                      </td>
                      <td className="py-3 px-4 uppercase font-semibold text-[#18181B]">{target.type}</td>
                      <td className="py-3 px-4"><Badge value={target.healthStatus} /></td>
                      <td className="py-3 px-4 font-mono tabular-nums">{target.lastStatusCode ?? '—'}</td>
                      <td className="py-3 px-4 tabular-nums">
                        {target.lastResponseTimeMs !== null ? `${target.lastResponseTimeMs} ms` : '—'}
                      </td>
                      <td className="py-3 px-4 text-[#71717A] tabular-nums">Every {target.intervalMinutes}m</td>
                      <td className="py-3 px-4 text-[#71717A]">
                        {target.lastCheckedAt ? formatRelativeTime(target.lastCheckedAt) : 'Never'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {isRunning ? (
                            <button
                              type="button"
                              onClick={() => handleCancelCheck(target._id)}
                              className="dp-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-[#B91C1C]"
                              title="Cancel running check"
                            >
                              <Square className="w-3 h-3" />
                              Cancel
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleRunCheckClick(target)}
                              className="dp-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                              title="Run check now"
                            >
                              <Play className="w-3 h-3 text-[#1D4ED8]" />
                              Check
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleTogglePause(target)}
                            className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#1D4ED8]"
                            title={target.isPaused ? 'Resume monitoring' : 'Pause monitoring'}
                          >
                            {target.isPaused ? <PlayCircle className="w-4 h-4" /> : <PauseCircle className="w-4 h-4" />}
                          </button>

                          <Link
                            to={`/monitoring/${target._id}`}
                            className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#18181B]"
                            title="View monitoring details"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </Link>

                          <button
                            type="button"
                            onClick={() => setDeleteTarget(target)}
                            className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#B91C1C]"
                            title="Delete target"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4">
          <div className="dp-card w-full max-w-lg p-6 shadow-md max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#18181B]">Add Monitoring Target</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Type</label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value, method: e.target.value === 'url' ? 'GET' : form.method })}
                    className="dp-input w-full px-3 py-2 text-sm"
                  >
                    <option value="url">Website URL</option>
                    <option value="api">API Endpoint</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Name *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Production Marketing Site"
                    className="dp-input w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Public URL *</label>
                <input
                  type="url"
                  required
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder="https://example.com"
                  className="dp-input w-full px-3.5 py-2 text-sm"
                />
              </div>

              {form.type === 'api' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">HTTP Method</label>
                    <select
                      value={form.method}
                      onChange={(e) => setForm({ ...form, method: e.target.value })}
                      className="dp-input w-full px-3 py-2 text-sm"
                    >
                      {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Expected Status</label>
                    <input
                      type="number"
                      min="100"
                      max="599"
                      value={form.expectedStatus}
                      onChange={(e) => setForm({ ...form, expectedStatus: e.target.value })}
                      className="dp-input w-full px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Latency Limit (ms)</label>
                  <input
                    type="number"
                    min="50"
                    max="60000"
                    value={form.latencyThresholdMs}
                    onChange={(e) => setForm({ ...form, latencyThresholdMs: e.target.value })}
                    className="dp-input w-full px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Interval (min)</label>
                  <input
                    type="number"
                    min="1"
                    max="1440"
                    value={form.intervalMinutes}
                    onChange={(e) => setForm({ ...form, intervalMinutes: e.target.value })}
                    className="dp-input w-full px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Failures Alert</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={form.consecutiveFailureThreshold}
                    onChange={(e) => setForm({ ...form, consecutiveFailureThreshold: e.target.value })}
                    className="dp-input w-full px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="dp-btn-secondary px-4 py-2 text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="dp-btn-primary px-4 py-2 text-xs disabled:opacity-50">
                  {submitting ? 'Adding...' : 'Create Target'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(destructiveConfirmTarget)}
        title={`Confirm ${destructiveConfirmTarget?.method} Request`}
        message={`Running a ${destructiveConfirmTarget?.method} request against ${destructiveConfirmTarget?.url} can mutate remote data. Are you sure you want to execute this check now?`}
        confirmLabel={`Run ${destructiveConfirmTarget?.method} Check`}
        danger={true}
        onConfirm={() => executeCheck(destructiveConfirmTarget)}
        onCancel={() => setDestructiveConfirmTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name}?`}
        message="This permanently removes the monitoring target and its check history."
        confirmLabel="Delete Target"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
