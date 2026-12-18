import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Lock, Play, Plus, Trash2, Webhook, X } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import Badge from '../components/common/Badge';
import ConfirmModal from '../components/common/ConfirmModal';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatRelativeTime } from '../services/formatters';

const DESTRUCTIVE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

const INITIAL_API_FORM = {
  name: '',
  url: '',
  method: 'GET',
  headersText: '',
  authType: 'none',
  authHeaderName: 'Authorization',
  authSecret: '',
  requestBody: '',
  expectedStatus: 200,
  requireJson: true,
  ruleField: '',
  ruleOperator: 'exists',
  ruleExpected: '',
  latencyThresholdMs: 1500,
  intervalMinutes: 5,
  consecutiveFailureThreshold: 1,
};

export default function ApiMonitoringPage() {
  const toast = useToast();
  const [targets, setTargets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(INITIAL_API_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [runningId, setRunningId] = useState(null);
  const [confirmDestructiveTarget, setConfirmDestructiveTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [latestCheck, setLatestCheck] = useState(null);

  const loadApiTargets = useCallback(async () => {
    try {
      const { data } = await api.get('/api-targets');
      setTargets(data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load API endpoints');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApiTargets();
  }, [loadApiTargets]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const headers = form.headersText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const idx = line.indexOf(':');
          return idx > 0
            ? { key: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() }
            : null;
        })
        .filter(Boolean);

      const validationRules = form.ruleField.trim()
        ? [{ field: form.ruleField.trim(), operator: form.ruleOperator, expectedValue: form.ruleExpected }]
        : [];

      await api.post('/api-targets', {
        name: form.name,
        type: 'api',
        url: form.url,
        method: form.method,
        headers,
        authType: form.authType,
        authHeaderName: form.authHeaderName,
        ...(form.authType !== 'none' && form.authSecret ? { authSecret: form.authSecret } : {}),
        requestBody: form.requestBody,
        expectedStatus: Number(form.expectedStatus),
        requireJson: form.requireJson,
        validationRules,
        latencyThresholdMs: Number(form.latencyThresholdMs),
        intervalMinutes: Number(form.intervalMinutes),
        consecutiveFailureThreshold: Number(form.consecutiveFailureThreshold),
      });

      toast.success(`API monitor created for ${form.name}`);
      setShowCreate(false);
      setForm(INITIAL_API_FORM);
      await loadApiTargets();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to create API monitor');
    } finally {
      setSubmitting(false);
    }
  };

  const executeCheck = async (target) => {
    setConfirmDestructiveTarget(null);
    setRunningId(target._id);
    try {
      const { data } = await api.post(`/monitoring/${target._id}/check`);
      setLatestCheck(data.data.check);
      toast.success(data.message || 'API check completed');
      await loadApiTargets();
    } catch (err) {
      toast.error(err.response?.data?.message || 'API check failed');
    } finally {
      setRunningId(null);
    }
  };

  const handleRunClick = (target) => {
    if (DESTRUCTIVE_METHODS.includes(target.method)) {
      setConfirmDestructiveTarget(target);
      return;
    }
    executeCheck(target);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/monitoring/${deleteTarget._id}`);
      toast.success(`Deleted ${deleteTarget.name}`);
      setDeleteTarget(null);
      await loadApiTargets();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to delete API endpoint');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B]">API Endpoint Monitoring</h1>
          <p className="text-sm text-[#71717A] mt-0.5">
            Configure HTTP methods, AES-encrypted credentials, JSON validation rules, and automated failure incidents.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="dp-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs self-start"
        >
          <Plus className="w-4 h-4" />
          Add API Endpoint
        </button>
      </div>

      <InfoTip
        title="Credential Security"
        text="API tokens and keys are encrypted at rest with AES-256-GCM and masked in all API responses. Destructive HTTP methods (POST, PUT, PATCH, DELETE) require explicit confirmation before manual execution."
      />

      <ErrorBanner message={error} onRetry={loadApiTargets} />

      {latestCheck && (
        <section className="dp-card p-5 space-y-3 border-[#1D4ED8]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">Latest API Check Result</span>
              <Badge value={latestCheck.healthStatus} />
            </div>
            <button type="button" onClick={() => setLatestCheck(null)} className="text-[#71717A] hover:text-[#18181B]">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs font-mono text-[#18181B] break-all">
            {latestCheck.method} {latestCheck.url} → HTTP {latestCheck.statusCode ?? 'Err'} ({latestCheck.responseTimeMs ?? '—'} ms)
          </p>
          <div className="flex flex-wrap gap-3 text-xs text-[#52525B]">
            <span>JSON Valid: {latestCheck.jsonValid === null ? 'Not required' : latestCheck.jsonValid ? 'Yes' : 'No'}</span>
            <span>Validation Rules: {latestCheck.validationPassed === null ? 'None' : latestCheck.validationPassed ? 'Passed' : 'Failed'}</span>
            <span>TLS: {latestCheck.sslStatus}</span>
          </div>
          {latestCheck.issues?.length > 0 && (
            <ul className="text-xs text-[#B91C1C] space-y-1">
              {latestCheck.issues.map((iss, idx) => (
                <li key={idx} className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {iss}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {loading ? (
        <LoadingSpinner label="Loading API endpoints..." />
      ) : targets.length === 0 ? (
        <section className="dp-card p-6">
          <EmptyState
            title="No API endpoints monitored yet"
            description="Add an API endpoint with expected status code, optional encrypted bearer/API key auth, and JSON field assertions."
            action={
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="dp-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Plus className="w-4 h-4" />
                Configure First API Check
              </button>
            }
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {targets.map((target) => (
            <article key={target._id} className="dp-card p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Webhook className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                    <Link to={`/monitoring/${target._id}`} className="text-base font-bold text-[#18181B] hover:text-[#1D4ED8] truncate">
                      {target.name}
                    </Link>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded border border-[#D6D3D1] bg-[#EEEAE1]">
                      {target.method}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-[#71717A] truncate mt-1">{target.url}</p>
                </div>
                <Badge value={target.healthStatus} />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#D6D3D1] text-xs">
                <div>
                  <span className="text-[#71717A] block">Expected</span>
                  <strong className="font-mono text-[#18181B]">{target.expectedStatus}</strong>
                </div>
                <div>
                  <span className="text-[#71717A] block">Last Latency</span>
                  <strong className="text-[#18181B] tabular-nums">
                    {target.lastResponseTimeMs !== null ? `${target.lastResponseTimeMs} ms` : '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-[#71717A] block">Credentials</span>
                  <strong className="text-[#18181B] font-mono inline-flex items-center gap-1">
                    {target.authType === 'none' ? 'None' : (
                      <>
                        <Lock className="w-3 h-3 text-[#1D4ED8]" />
                        {target.authSecretMask || target.authType}
                      </>
                    )}
                  </strong>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 text-[11px] text-[#71717A]">
                <span>{target.lastCheckedAt ? `Checked ${formatRelativeTime(target.lastCheckedAt)}` : 'Awaiting first check'}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={runningId === target._id}
                    onClick={() => handleRunClick(target)}
                    className="dp-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs disabled:opacity-50"
                  >
                    <Play className="w-3 h-3 text-[#1D4ED8]" />
                    {runningId === target._id ? 'Running...' : 'Run Check'}
                  </button>
                  <Link to={`/monitoring/${target._id}`} className="dp-btn-secondary px-2.5 py-1 text-xs">
                    History
                  </Link>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(target)}
                    className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#B91C1C]"
                    aria-label={`Delete ${target.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4">
          <div className="dp-card w-full max-w-xl p-6 shadow-md max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#18181B]">Configure API Endpoint Monitor</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Endpoint Name *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Health Check API"
                    className="dp-input w-full px-3 py-2 text-sm"
                  />
                </div>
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
              </div>

              {DESTRUCTIVE_METHODS.includes(form.method) && (
                <div className="rounded-md border border-[#B45309]/40 bg-[#B45309]/10 p-3 text-xs text-[#B45309] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Warning: <strong>{form.method}</strong> requests can mutate remote state. Use idempotent endpoints or confirm before manual runs.
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Endpoint URL *</label>
                <input
                  type="url"
                  required
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder="https://api.example.com/v1/health"
                  className="dp-input w-full px-3.5 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Authentication</label>
                  <select
                    value={form.authType}
                    onChange={(e) => setForm({ ...form, authType: e.target.value })}
                    className="dp-input w-full px-3 py-2 text-sm"
                  >
                    <option value="none">None</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="api_key">Custom API Key Header</option>
                    <option value="basic">Basic Auth</option>
                  </select>
                </div>
                {form.authType !== 'none' && (
                  <div>
                    <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Secret / Token (Encrypted)</label>
                    <input
                      type="password"
                      value={form.authSecret}
                      onChange={(e) => setForm({ ...form, authSecret: e.target.value })}
                      placeholder="Stored encrypted with AES-256-GCM"
                      className="dp-input w-full px-3 py-2 text-sm"
                    />
                  </div>
                )}
              </div>

              {form.authType === 'api_key' && (
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">API Key Header Name</label>
                  <input
                    type="text"
                    value={form.authHeaderName}
                    onChange={(e) => setForm({ ...form, authHeaderName: e.target.value })}
                    placeholder="x-api-key"
                    className="dp-input w-full px-3 py-2 text-sm font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
                  Request Headers (one per line: Key: Value)
                </label>
                <textarea
                  rows={2}
                  value={form.headersText}
                  onChange={(e) => setForm({ ...form, headersText: e.target.value })}
                  placeholder="Accept: application/json"
                  className="dp-input w-full px-3 py-2 text-xs font-mono"
                />
              </div>

              {['POST', 'PUT', 'PATCH'].includes(form.method) && (
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Request Body (JSON)</label>
                  <textarea
                    rows={3}
                    value={form.requestBody}
                    onChange={(e) => setForm({ ...form, requestBody: e.target.value })}
                    placeholder='{"ping":true}'
                    className="dp-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              )}

              <div className="rounded-md border border-[#D6D3D1] bg-[#EEEAE1]/50 p-3 space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#18181B]">
                  <input
                    type="checkbox"
                    checked={form.requireJson}
                    onChange={(e) => setForm({ ...form, requireJson: e.target.checked })}
                    className="accent-[#1D4ED8]"
                  />
                  Require valid JSON response body
                </label>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="JSON path (e.g. data.ok)"
                    value={form.ruleField}
                    onChange={(e) => setForm({ ...form, ruleField: e.target.value })}
                    className="dp-input px-2.5 py-1.5 text-xs font-mono"
                  />
                  <select
                    value={form.ruleOperator}
                    onChange={(e) => setForm({ ...form, ruleOperator: e.target.value })}
                    className="dp-input px-2.5 py-1.5 text-xs"
                  >
                    <option value="exists">exists</option>
                    <option value="equals">equals</option>
                    <option value="contains">contains</option>
                    <option value="not_empty">not empty</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Expected value"
                    value={form.ruleExpected}
                    onChange={(e) => setForm({ ...form, ruleExpected: e.target.value })}
                    className="dp-input px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="dp-btn-secondary px-4 py-2 text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="dp-btn-primary px-4 py-2 text-xs disabled:opacity-50">
                  {submitting ? 'Saving...' : 'Save API Monitor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDestructiveTarget)}
        title={`Confirm ${confirmDestructiveTarget?.method} API Check`}
        message={`Executing ${confirmDestructiveTarget?.method} on ${confirmDestructiveTarget?.url} sends a live state-changing HTTP request. Confirm you want to proceed.`}
        confirmLabel={`Execute ${confirmDestructiveTarget?.method}`}
        danger={true}
        onConfirm={() => executeCheck(confirmDestructiveTarget)}
        onCancel={() => setConfirmDestructiveTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name}?`}
        message="This permanently removes this API endpoint target and its stored check records."
        confirmLabel="Delete Endpoint"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
