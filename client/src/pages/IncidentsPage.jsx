import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Plus, Search, X } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { useSocket } from '../hooks/useSocket';
import Badge from '../components/common/Badge';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatDateTime } from '../services/formatters';

export default function IncidentsPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [applications, setApplications] = useState([]);
  const [targets, setTargets] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [filters, setFilters] = useState({
    search: '',
    status: '',
    severity: '',
    applicationId: '',
  });

  const [form, setForm] = useState({
    title: '',
    application: '',
    monitoringTarget: '',
    endpoint: '/api/health',
    severity: 'High',
    description: '',
  });

  const loadIncidents = useCallback(async (activeFilters = filters) => {
    setLoading(true);
    try {
      const params = { limit: 30 };
      if (activeFilters.search.trim()) params.search = activeFilters.search.trim();
      if (activeFilters.status) params.status = activeFilters.status;
      if (activeFilters.severity) params.severity = activeFilters.severity;
      if (activeFilters.applicationId) params.applicationId = activeFilters.applicationId;

      const { data } = await api.get('/incidents', { params });
      const list = Array.isArray(data.data) ? data.data : (data.data?.items || []);
      setIncidents(list);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load incidents');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    Promise.all([
      api.get('/applications').catch(() => ({ data: { data: [] } })),
      api.get('/monitoring').catch(() => ({ data: { data: [] } })),
    ]).then(([appRes, monRes]) => {
      const apps = appRes.data?.data || [];
      const mons = monRes.data?.data || [];
      setApplications(apps);
      setTargets(mons);
      if (apps.length) {
        setForm((prev) => ({ ...prev, application: apps[0]._id }));
      } else if (mons.length) {
        setForm((prev) => ({ ...prev, monitoringTarget: mons[0]._id, endpoint: mons[0].url || '/api/health' }));
      }
    });
  }, []);

  useEffect(() => {
    loadIncidents(filters);
  }, [filters]);

  useSocket({
    'incidents:new': () => loadIncidents(filters),
    'incidents:updated': () => loadIncidents(filters),
    'incident:created': () => loadIncidents(filters),
    'incident:updated': () => loadIncidents(filters),
    'monitoring:incident': () => loadIncidents(filters),
    'monitoring:recovered': () => loadIncidents(filters),
  });

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        title: form.title,
        endpoint: form.endpoint,
        severity: form.severity,
        description: form.description,
      };
      if (form.application) payload.application = form.application;
      else if (form.monitoringTarget) payload.monitoringTarget = form.monitoringTarget;

      await api.post('/incidents', payload);
      toast.success('Incident created');
      setShowCreate(false);
      setForm((prev) => ({ ...prev, title: '', description: '' }));
      loadIncidents(filters);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to create incident');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B]">Incident Management</h1>
          <p className="text-sm text-[#71717A] mt-0.5">
            Track automatically detected threshold violations, check failures, and engineering investigations until resolution.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate(true)}
          disabled={!applications.length && !targets.length}
          className="dp-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs self-start disabled:opacity-40"
        >
          <Plus className="w-4 h-4" />
          Log Manual Incident
        </button>
      </div>

      <InfoTip
        title="About Incidents"
        text="Incidents represent detected problems from URL/API consecutive check failures or application error thresholds. Resolved targets automatically recover open incidents."
      />

      <ErrorBanner message={error} onRetry={loadIncidents} />

      <section className="dp-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search ID, title, or endpoint..."
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            className="dp-input w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          className="dp-input px-3 py-2 text-xs"
        >
          <option value="">All Statuses</option>
          <option value="Open">Open</option>
          <option value="Investigating">Investigating</option>
          <option value="In Progress">In Progress</option>
          <option value="Resolved">Resolved</option>
        </select>

        <select
          aria-label="Filter by severity"
          value={filters.severity}
          onChange={(e) => setFilters({ ...filters, severity: e.target.value })}
          className="dp-input px-3 py-2 text-xs"
        >
          <option value="">All Severities</option>
          <option value="Low">Low</option>
          <option value="Medium">Medium</option>
          <option value="High">High</option>
          <option value="Critical">Critical</option>
        </select>

        <select
          aria-label="Filter by application"
          value={filters.applicationId}
          onChange={(e) => setFilters({ ...filters, applicationId: e.target.value })}
          className="dp-input px-3 py-2 text-xs"
        >
          <option value="">All Applications</option>
          {applications.map((app) => (
            <option key={app._id} value={app._id}>{app.name}</option>
          ))}
        </select>
      </section>

      <section className="dp-card overflow-hidden">
        {loading ? (
          <LoadingSpinner label="Loading incidents..." />
        ) : incidents.length === 0 ? (
          <EmptyState
            title="No incidents found"
            description="No incidents match your current filters. Automatic incidents appear when checks fail consecutively or error thresholds are exceeded."
          />
        ) : (
          <div className="divide-y divide-[#D6D3D1]">
            {incidents.map((inc) => (
              <button
                key={inc._id}
                type="button"
                onClick={() => navigate(`/incidents/${inc._id}`)}
                className="w-full text-left p-4 hover:bg-[#EEEAE1]/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <AlertTriangle className={`w-4 h-4 shrink-0 ${inc.status === 'Resolved' ? 'text-[#15803D]' : 'text-[#B91C1C]'}`} />
                    <span className="text-xs font-mono text-[#1D4ED8] font-semibold">{inc.incidentCode}</span>
                    <span className="text-sm font-bold text-[#18181B] truncate">{inc.title}</span>
                    {inc.autoDetected && (
                      <span className="text-[10px] rounded px-1.5 py-0.5 bg-[#EEEAE1] border border-[#D6D3D1] text-[#18181B] font-semibold">
                        Auto-detected
                      </span>
                    )}
                    {inc.autoRecovered && (
                      <span className="text-[10px] rounded px-1.5 py-0.5 bg-[#15803D]/10 border border-[#15803D]/30 text-[#15803D] font-semibold">
                        Auto-recovered
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#71717A] truncate">
                    {inc.application?.name || inc.monitoringTarget?.name || 'Service'} · <code>{inc.endpoint}</code> · Error rate: {inc.errorRate ?? 0}% · Assignee: {inc.assignedDeveloper?.name || 'Unassigned'}
                  </p>
                  <p className="text-[11px] text-[#71717A]">Opened {formatDateTime(inc.createdAt)}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge value={inc.severity} />
                  <Badge value={inc.status} />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4">
          <div className="dp-card w-full max-w-lg p-6 shadow-md">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#18181B]">Log Manual Incident</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                  Incident Title *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Elevated latency on API route"
                  className="dp-input w-full px-3.5 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                    App or URL Monitor *
                  </label>
                  <select
                    required
                    value={form.application ? `app:${form.application}` : `target:${form.monitoringTarget}`}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith('app:')) {
                        setForm({ ...form, application: val.slice(4), monitoringTarget: '' });
                      } else {
                        setForm({ ...form, application: '', monitoringTarget: val.slice(7) });
                      }
                    }}
                    className="dp-input w-full px-3 py-2 text-sm"
                  >
                    {applications.map((app) => (
                      <option key={app._id} value={`app:${app._id}`}>App: {app.name}</option>
                    ))}
                    {targets.map((tgt) => (
                      <option key={tgt._id} value={`target:${tgt._id}`}>Monitor: {tgt.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                    Severity
                  </label>
                  <select
                    value={form.severity}
                    onChange={(e) => setForm({ ...form, severity: e.target.value })}
                    className="dp-input w-full px-3 py-2 text-sm"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                  Affected Endpoint
                </label>
                <input
                  type="text"
                  value={form.endpoint}
                  onChange={(e) => setForm({ ...form, endpoint: e.target.value })}
                  className="dp-input w-full px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="dp-input w-full px-3.5 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCreate(false)} className="dp-btn-secondary px-4 py-2 text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="dp-btn-primary px-4 py-2 text-xs">
                  {submitting ? 'Creating...' : 'Create Incident'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
