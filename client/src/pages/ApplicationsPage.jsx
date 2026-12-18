import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Boxes,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  PauseCircle,
  Play,
  PlayCircle,
  Plus,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import Badge from '../components/common/Badge';
import ConfirmModal from '../components/common/ConfirmModal';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatRelativeTime } from '../services/formatters';
import API_PROVIDERS from '../services/apiProviders.json';

const detectProviderFromKey = (key = '') => {
  const trimmed = String(key || '').trim();
  if (!trimmed) return null;
  const sorted = [...API_PROVIDERS].sort(
    (a, b) => Math.max(...b.prefixes.map((p) => p.length)) - Math.max(...a.prefixes.map((p) => p.length)),
  );
  return sorted.find((p) => p.prefixes.some((pref) => trimmed.startsWith(pref))) || null;
};

const DESTRUCTIVE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

const INITIAL_APP_FORM = {
  name: '',
  description: '',
  environment: 'Development',
  url: '',
  errorThreshold: 5,
  windowMinutes: 5,
  minRequestsForAlert: 5,
};

const INITIAL_TARGET_FORM = {
  name: '',
  type: 'api',
  provider: 'auto',
  url: '',
  method: 'GET',
  expectedStatus: 200,
  requireJson: false,
  latencyThresholdMs: 1500,
  intervalMinutes: 5,
  consecutiveFailureThreshold: 1,
  authType: 'none',
  authHeaderName: 'Authorization',
  authSecret: '',
  requestBody: '',
};

export default function ApplicationsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState(searchParams.get('tab') === 'apps' ? 'apps' : 'targets');

  // Scheduled URL & API targets
  const [targets, setTargets] = useState([]);
  const [showAddTarget, setShowAddTarget] = useState(false);
  const [targetForm, setTargetForm] = useState(INITIAL_TARGET_FORM);
  const [runningTargetId, setRunningTargetId] = useState(null);
  const [destructiveTarget, setDestructiveTarget] = useState(null);
  const [deleteTargetItem, setDeleteTargetItem] = useState(null);

  // Connected Backend Applications
  const [apps, setApps] = useState([]);
  const [showCreateApp, setShowCreateApp] = useState(false);
  const [appForm, setAppForm] = useState(INITIAL_APP_FORM);
  const [createdKeyModal, setCreatedKeyModal] = useState(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [deleteAppTarget, setDeleteAppTarget] = useState(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [tgtRes, appRes] = await Promise.all([
        api.get('/monitoring'),
        api.get('/applications'),
      ]);
      setTargets(tgtRes.data.data || []);
      setApps(appRes.data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load monitored apps & APIs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const switchTab = (next) => {
    setTab(next);
    setSearchParams({ tab: next }, { replace: true });
  };

  // --- API & URL Targets handlers ---
  const handleCreateTarget = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/monitoring', {
        ...targetForm,
        expectedStatus: Number(targetForm.expectedStatus),
        latencyThresholdMs: Number(targetForm.latencyThresholdMs),
        intervalMinutes: Number(targetForm.intervalMinutes),
        consecutiveFailureThreshold: Number(targetForm.consecutiveFailureThreshold),
      });
      toast.success(`Scheduled monitor created for ${targetForm.name}`);
      setShowAddTarget(false);
      setTargetForm(INITIAL_TARGET_FORM);
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add monitoring target');
    } finally {
      setSubmitting(false);
    }
  };

  const executeTargetCheck = async (target) => {
    setDestructiveTarget(null);
    setRunningTargetId(target._id);
    try {
      const { data } = await api.post(`/monitoring/${target._id}/check`);
      toast.success(data.message || 'Check completed');
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Check failed');
    } finally {
      setRunningTargetId(null);
    }
  };

  const handleRunTargetClick = (target) => {
    if (target.type === 'api' && DESTRUCTIVE_METHODS.includes(target.method)) {
      setDestructiveTarget(target);
      return;
    }
    executeTargetCheck(target);
  };

  const handleToggleTargetPause = async (target) => {
    try {
      const { data } = await api.patch(`/monitoring/${target._id}/pause`, { isPaused: !target.isPaused });
      toast.success(data.message);
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to update pause state');
    }
  };

  const handleDeleteTargetItem = async () => {
    if (!deleteTargetItem) return;
    setSubmitting(true);
    try {
      await api.delete(`/monitoring/${deleteTargetItem._id}`);
      toast.success(`Deleted ${deleteTargetItem.name}`);
      setDeleteTargetItem(null);
      await loadAll();
    } catch {
      toast.error('Failed to delete target');
    } finally {
      setSubmitting(false);
    }
  };

  // --- Connected Applications handlers ---
  const handleCreateApp = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { data } = await api.post('/applications', {
        ...appForm,
        errorThreshold: Number(appForm.errorThreshold),
        windowMinutes: Number(appForm.windowMinutes),
        minRequestsForAlert: Number(appForm.minRequestsForAlert),
      });
      toast.success(`Registered ${data.data.application.name}`);
      setShowCreateApp(false);
      setAppForm(INITIAL_APP_FORM);
      setCreatedKeyModal({ name: data.data.application.name, apiKey: data.data.apiKey });
      setCopiedKey(false);
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to register application');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleApp = async (app, e) => {
    e.stopPropagation();
    const nextStatus = app.monitoringStatus === 'Active' ? 'Paused' : 'Active';
    try {
      await api.patch(`/applications/${app._id}/monitoring`, { monitoringStatus: nextStatus });
      toast.success(`${app.name} monitoring ${nextStatus === 'Active' ? 'activated' : 'paused'}`);
      await loadAll();
    } catch {
      toast.error('Failed to toggle monitoring');
    }
  };

  const handleDeleteApp = async () => {
    if (!deleteAppTarget) return;
    setSubmitting(true);
    try {
      await api.delete(`/applications/${deleteAppTarget._id}`);
      toast.success(`Deleted ${deleteAppTarget.name}`);
      setDeleteAppTarget(null);
      await loadAll();
    } catch {
      toast.error('Failed to delete application');
    } finally {
      setSubmitting(false);
    }
  };

  const quickStartSnippet = `await fetch('http://localhost:5000/api/events', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': process.env.DEVPULSE_API_KEY,
  },
  body: JSON.stringify({
    eventType: 'error', // success | error | slow_request | warning
    endpoint: '/api/orders',
    method: 'POST',
    statusCode: 500,
    responseTime: 1250,
    message: 'Upstream service timeout',
  }),
});`;

  const copySnippet = async () => {
    await navigator.clipboard.writeText(quickStartSnippet);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 2000);
    toast.success('Node.js integration snippet copied');
  };

  const copyApiKey = async () => {
    if (!createdKeyModal?.apiKey) return;
    await navigator.clipboard.writeText(createdKeyModal.apiKey);
    setCopiedKey(true);
    toast.success('API key copied to clipboard');
  };

  if (loading) return <LoadingSpinner label="Loading Apps & APIs..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B]">Apps & APIs</h1>
          <p className="text-sm text-[#71717A] mt-0.5">
            Schedule recurring HTTP/JSON checks on API endpoints, or connect your backend code with an API key.
          </p>
        </div>

        {tab === 'targets' ? (
          <button
            type="button"
            onClick={() => setShowAddTarget(true)}
            className="dp-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs self-start"
          >
            <Plus className="w-4 h-4" />
            Add API / Scheduled URL
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowCreateApp(true)}
            className="dp-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs self-start"
          >
            <Plus className="w-4 h-4" />
            Register Backend App
          </button>
        )}
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex items-center gap-2 border-b border-[#D6D3D1] pb-3">
        <button
          type="button"
          onClick={() => switchTab('targets')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold border transition-colors ${
            tab === 'targets'
              ? 'bg-[#FFFFFF] border-[#1D4ED8] text-[#1D4ED8]'
              : 'bg-transparent border-transparent text-[#71717A] hover:text-[#18181B]'
          }`}
        >
          <Webhook className="w-4 h-4" />
          Scheduled URL & API Checks ({targets.length})
        </button>

        <button
          type="button"
          onClick={() => switchTab('apps')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold border transition-colors ${
            tab === 'apps'
              ? 'bg-[#FFFFFF] border-[#1D4ED8] text-[#1D4ED8]'
              : 'bg-transparent border-transparent text-[#71717A] hover:text-[#18181B]'
          }`}
        >
          <Boxes className="w-4 h-4" />
          Backend Telemetry Apps ({apps.length})
        </button>
      </div>

      <ErrorBanner message={error} onRetry={loadAll} />

      {tab === 'targets' ? (
        <div className="space-y-4">
          <InfoTip
            title="Scheduled Endpoint Checks"
            text="DevPulse checks configured API/website URLs automatically on your chosen interval, verifies HTTP status and JSON payloads, detects latency anomalies, and opens incidents after consecutive failures."
          />

          {targets.length === 0 ? (
            <section className="dp-card p-6">
              <EmptyState
                title="No scheduled URLs or APIs yet"
                description="Add any public REST API or website URL to run checks automatically and get notified when it fails."
                action={
                  <button type="button" onClick={() => setShowAddTarget(true)} className="dp-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs">
                    <Plus className="w-4 h-4" />
                    Add First Monitor
                  </button>
                }
              />
            </section>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {targets.map((t) => (
                <article key={t._id} className="dp-card p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link to={`/monitoring/${t._id}`} className="text-base font-bold text-[#18181B] hover:text-[#1D4ED8] truncate">
                          {t.name}
                        </Link>
                        <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-[#D6D3D1] bg-[#EEEAE1]">
                          {t.type.toUpperCase()} · {t.method}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-[#71717A] truncate mt-1">{t.url}</p>
                    </div>
                    <Badge value={t.healthStatus} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#D6D3D1] text-xs">
                    <div>
                      <span className="text-[#71717A] block">Status</span>
                      <strong className="font-mono text-[#18181B]">{t.lastStatusCode ?? '—'}</strong>
                    </div>
                    <div>
                      <span className="text-[#71717A] block">Latency</span>
                      <strong className="text-[#18181B] tabular-nums">
                        {t.lastResponseTimeMs !== null ? `${t.lastResponseTimeMs} ms` : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#71717A] block">Schedule</span>
                      <strong className="text-[#18181B]">Every {t.intervalMinutes}m</strong>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 text-[11px] text-[#71717A]">
                    <span>
                      {t.lastCheckedAt ? `Checked ${formatRelativeTime(t.lastCheckedAt)}` : 'Not checked yet'}
                      {t.consecutiveFailures > 0
                        ? ` · Failures: ${t.consecutiveFailures}/${t.consecutiveFailureThreshold || 3} (auto-incident at ${t.consecutiveFailureThreshold || 3})`
                        : ''}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={runningTargetId === t._id}
                        onClick={() => handleRunTargetClick(t)}
                        className="dp-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs"
                      >
                        <Play className="w-3 h-3 text-[#1D4ED8]" />
                        {runningTargetId === t._id ? 'Running...' : 'Check Now'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleTargetPause(t)}
                        className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#1D4ED8]"
                        title={t.isPaused ? 'Resume' : 'Pause'}
                      >
                        {t.isPaused ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                      </button>
                      <Link to={`/monitoring/${t._id}`} className="dp-btn-secondary px-2.5 py-1 text-xs">
                        Details
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDeleteTargetItem(t)}
                        className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <InfoTip
            title="Backend Code Integration"
            text="Registering a backend application creates a SHA-256 hashed API key. Send real request or error events from your Node.js server to POST /api/events so DevPulse tracks error rates automatically."
          />

          <section className="dp-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#18181B]">
                Example Node.js Event Submission
              </span>
              <button type="button" onClick={copySnippet} className="dp-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs">
                {copiedSnippet ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSnippet ? 'Copied' : 'Copy Code'}
              </button>
            </div>
            <pre className="rounded border border-[#D6D3D1] bg-[#EEEAE1]/50 p-3 text-[11px] font-mono text-[#18181B] overflow-x-auto leading-relaxed">
              {quickStartSnippet}
            </pre>
          </section>

          {apps.length === 0 ? (
            <section className="dp-card p-6">
              <EmptyState
                title="No backend applications registered yet"
                description="Register an application to generate an API key and receive live error and request logs."
                action={
                  <button type="button" onClick={() => setShowCreateApp(true)} className="dp-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs">
                    <Plus className="w-4 h-4" />
                    Register First App
                  </button>
                }
              />
            </section>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {apps.map((app) => (
                <article
                  key={app._id}
                  onClick={() => navigate(`/applications/${app._id}`)}
                  className="dp-card p-5 hover:border-[#1D4ED8] transition-colors cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="text-base font-bold text-[#18181B] truncate">{app.name}</h2>
                        <p className="text-xs text-[#71717A] truncate">{app.url || 'No URL specified'}</p>
                      </div>
                      <Badge value={app.monitoringStatus} />
                    </div>
                    <div className="flex items-center gap-2 mt-3 flex-wrap">
                      <Badge value={app.environment} />
                      <span className="text-[11px] rounded border border-[#D6D3D1] px-2 py-0.5 text-[#71717A] tabular-nums">
                        Threshold: {app.errorThreshold}%
                      </span>
                      <span className="text-[11px] rounded border border-[#D6D3D1] px-2 py-0.5 font-mono text-[#71717A]">
                        {app.apiKeyPreview}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#D6D3D1] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#71717A]">Last event: {formatRelativeTime(app.lastEventAt)}</span>
                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={(e) => handleToggleApp(app, e)} className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#1D4ED8]">
                        {app.monitoringStatus === 'Active' ? <PauseCircle className="w-4 h-4" /> : <PlayCircle className="w-4 h-4" />}
                      </button>
                      <button type="button" onClick={() => navigate(`/applications/${app._id}`)} className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#18181B]">
                        <ExternalLink className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => setDeleteAppTarget(app)} className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#B91C1C]">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal: Add API/URL Target */}
      {showAddTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4">
          <div className="dp-card w-full max-w-lg p-6 shadow-md max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#18181B]">Add Scheduled Monitor</h2>
              <button type="button" onClick={() => setShowAddTarget(false)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateTarget} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Type</label>
                  <select
                    value={targetForm.type}
                    onChange={(e) => setTargetForm({ ...targetForm, type: e.target.value, method: e.target.value === 'url' ? 'GET' : targetForm.method })}
                    className="dp-input w-full px-3 py-2 text-sm"
                  >
                    <option value="api">API Endpoint</option>
                    <option value="url">Website URL</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Name *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={targetForm.name}
                    onChange={(e) => setTargetForm({ ...targetForm, name: e.target.value })}
                    placeholder="e.g. Users Health API"
                    className="dp-input w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {targetForm.type === 'api' && (() => {
                const matchedProvider = targetForm.provider === 'auto'
                  ? detectProviderFromKey(targetForm.authSecret)
                  : API_PROVIDERS.find((p) => p.id === targetForm.provider);
                const unrecognizedAutoKey =
                  targetForm.provider === 'auto' &&
                  Boolean(targetForm.authSecret.trim()) &&
                  !matchedProvider &&
                  !targetForm.url.trim();

                return (
                  <div className="space-y-3 rounded-md border border-[#D6D3D1] bg-[#F5F2EB] p-3.5">
                    <div>
                      <label htmlFor="target-api-key" className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
                        Paste API Key Directly (or choose custom endpoint below)
                      </label>
                      <input
                        id="target-api-key"
                        type="password"
                        value={targetForm.authSecret}
                        onChange={(e) => {
                          const keyVal = e.target.value;
                          const matched = targetForm.provider === 'auto'
                            ? detectProviderFromKey(keyVal)
                            : API_PROVIDERS.find((p) => p.id === targetForm.provider);
                          setTargetForm((prev) => ({
                            ...prev,
                            authSecret: keyVal,
                            url: matched ? matched.url : prev.url,
                            authType: matched ? matched.authType : (keyVal && prev.authType === 'none' ? 'bearer' : prev.authType),
                            authHeaderName: matched ? matched.authHeaderName : prev.authHeaderName,
                            requireJson: matched ? matched.requireJson : prev.requireJson,
                            name: !prev.name && matched ? `${matched.label} API` : prev.name,
                          }));
                        }}
                        placeholder="e.g. xai-..., nvapi-..., sk-..., gsk_..., AIza..., ghp_..."
                        className="dp-input w-full px-3 py-2 text-sm font-mono bg-[#FFFFFF]"
                      />
                      {unrecognizedAutoKey && (
                        <p className="mt-1.5 text-xs text-[#B45309]">
                          Unknown key prefix — select an API Provider below or enter the Endpoint URL.
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="target-api-provider" className="block text-xs font-semibold uppercase text-[#71717A] mb-1">API Provider</label>
                      <select
                        id="target-api-provider"
                        value={targetForm.provider}
                        onChange={(e) => {
                          const provId = e.target.value;
                          const prov = provId === 'auto'
                            ? detectProviderFromKey(targetForm.authSecret)
                            : API_PROVIDERS.find((p) => p.id === provId);
                          setTargetForm((prev) => ({
                            ...prev,
                            provider: provId,
                            url: prov ? prov.url : (provId === 'custom' ? '' : prev.url),
                            authType: prov ? prov.authType : prev.authType,
                            authHeaderName: prov ? prov.authHeaderName : prev.authHeaderName,
                            requireJson: prov ? prov.requireJson : prev.requireJson,
                          }));
                        }}
                        className="dp-input w-full px-3 py-2 text-sm bg-[#FFFFFF]"
                      >
                        <option value="auto">Auto-detect from API key (xAI Grok, NVIDIA, OpenAI, Groq, Gemini, Claude, GitHub, OpenRouter, HF, Stripe)</option>
                        {API_PROVIDERS.map((p) => (
                          <option key={p.id} value={p.id}>{p.label}</option>
                        ))}
                        <option value="custom">Custom REST API Endpoint URL</option>
                      </select>
                    </div>
                  </div>
                );
              })()}

              <div>
                <label htmlFor="target-endpoint-url" className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
                  {targetForm.type === 'api'
                    ? (targetForm.authSecret && targetForm.url && targetForm.provider !== 'custom'
                        ? 'API Endpoint URL (Auto-filled from key, editable)'
                        : 'API Endpoint URL *')
                    : 'Website URL *'}
                </label>
                <input
                  id="target-endpoint-url"
                  type="url"
                  required={targetForm.type === 'url' || targetForm.provider === 'custom' || !targetForm.authSecret}
                  value={targetForm.url}
                  onChange={(e) => setTargetForm({ ...targetForm, url: e.target.value })}
                  placeholder={targetForm.type === 'api' ? 'https://api.example.com/v1/models' : 'https://www.example.com'}
                  className="dp-input w-full px-3 py-2 text-sm"
                />
              </div>

              {targetForm.type === 'api' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Method</label>
                      <select
                        value={targetForm.method}
                        onChange={(e) => setTargetForm({ ...targetForm, method: e.target.value })}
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
                        value={targetForm.expectedStatus}
                        onChange={(e) => setTargetForm({ ...targetForm, expectedStatus: e.target.value })}
                        className="dp-input w-full px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Authentication</label>
                      <select
                        value={targetForm.authType}
                        onChange={(e) => setTargetForm({ ...targetForm, authType: e.target.value })}
                        className="dp-input w-full px-3 py-2 text-sm"
                      >
                        <option value="none">None (Public API)</option>
                        <option value="bearer">Bearer Token (Authorization: Bearer)</option>
                        <option value="api_key">API Key Header</option>
                        <option value="basic">Basic Auth</option>
                      </select>
                    </div>
                    {targetForm.authType === 'api_key' ? (
                      <div>
                        <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Header Name</label>
                        <input
                          type="text"
                          value={targetForm.authHeaderName}
                          onChange={(e) => setTargetForm({ ...targetForm, authHeaderName: e.target.value })}
                          placeholder="x-api-key"
                          className="dp-input w-full px-3 py-2 text-sm font-mono"
                        />
                      </div>
                    ) : (
                      <div className="flex items-end pb-2">
                        <label className="inline-flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={targetForm.requireJson}
                            onChange={(e) => setTargetForm({ ...targetForm, requireJson: e.target.checked })}
                            className="rounded border-[#D6D3D1]"
                          />
                          Require valid JSON response
                        </label>
                      </div>
                    )}
                  </div>

                  {targetForm.authType === 'api_key' && (
                    <label className="inline-flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={targetForm.requireJson}
                        onChange={(e) => setTargetForm({ ...targetForm, requireJson: e.target.checked })}
                        className="rounded border-[#D6D3D1]"
                      />
                      Require valid JSON response
                    </label>
                  )}

                  {['POST', 'PUT', 'PATCH'].includes(targetForm.method) && (
                    <div>
                      <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Request Body (Optional JSON)</label>
                      <textarea
                        rows={3}
                        value={targetForm.requestBody}
                        onChange={(e) => setTargetForm({ ...targetForm, requestBody: e.target.value })}
                        placeholder='{"ping": true}'
                        className="dp-input w-full px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  )}
                </>
              )}

              {targetForm.type === 'api' && DESTRUCTIVE_METHODS.includes(targetForm.method) && (
                <div className="rounded border border-[#B45309]/40 bg-[#B45309]/10 p-2.5 text-xs text-[#B45309] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{targetForm.method} requests require explicit confirmation before manual runs.</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Interval (minutes)</label>
                  <input
                    type="number"
                    min="1"
                    max="1440"
                    value={targetForm.intervalMinutes}
                    onChange={(e) => setTargetForm({ ...targetForm, intervalMinutes: e.target.value })}
                    className="dp-input w-full px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Failures to Alert</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={targetForm.consecutiveFailureThreshold}
                    onChange={(e) => setTargetForm({ ...targetForm, consecutiveFailureThreshold: e.target.value })}
                    className="dp-input w-full px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddTarget(false)} className="dp-btn-secondary px-4 py-2 text-xs">Cancel</button>
                <button type="submit" disabled={submitting} className="dp-btn-primary px-4 py-2 text-xs">{submitting ? 'Saving...' : 'Create Monitor'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Register Backend App */}
      {showCreateApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4">
          <div className="dp-card w-full max-w-lg p-6 shadow-md max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#18181B]">Register Backend Application</h2>
              <button type="button" onClick={() => setShowCreateApp(false)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateApp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Application Name *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={appForm.name}
                  onChange={(e) => setAppForm({ ...appForm, name: e.target.value })}
                  placeholder="e.g. Orders Backend Service"
                  className="dp-input w-full px-3.5 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Environment</label>
                  <select
                    value={appForm.environment}
                    onChange={(e) => setAppForm({ ...appForm, environment: e.target.value })}
                    className="dp-input w-full px-3 py-2 text-sm"
                  >
                    <option value="Development">Development</option>
                    <option value="Staging">Staging</option>
                    <option value="Production">Production</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Error Threshold (%)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={appForm.errorThreshold}
                    onChange={(e) => setAppForm({ ...appForm, errorThreshold: e.target.value })}
                    className="dp-input w-full px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Service URL (optional)</label>
                <input
                  type="url"
                  value={appForm.url}
                  onChange={(e) => setAppForm({ ...appForm, url: e.target.value })}
                  placeholder="https://api.example.com"
                  className="dp-input w-full px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={appForm.description}
                  onChange={(e) => setAppForm({ ...appForm, description: e.target.value })}
                  placeholder="Core REST API service"
                  className="dp-input w-full px-3.5 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCreateApp(false)} className="dp-btn-secondary px-4 py-2 text-xs">Cancel</button>
                <button type="submit" disabled={submitting} className="dp-btn-primary px-4 py-2 text-xs">{submitting ? 'Creating...' : 'Create Application'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {createdKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4">
          <div className="dp-card w-full max-w-lg p-6 shadow-md">
            <div className="flex items-center gap-3 mb-3">
              <div className="p-2.5 rounded-md border border-[#D6D3D1] bg-[#EEEAE1] text-[#1D4ED8]">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Save Your Application API Key</h2>
                <p className="text-xs text-[#71717A]">
                  Shown once for <strong>{createdKeyModal.name}</strong>.
                </p>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-md border border-[#D6D3D1] bg-[#EEEAE1] p-3">
              <code className="flex-1 text-xs font-mono text-[#18181B] break-all">{createdKeyModal.apiKey}</code>
              <button type="button" onClick={copyApiKey} className="dp-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs shrink-0">
                {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="mt-5 flex justify-end">
              <button type="button" onClick={() => setCreatedKeyModal(null)} className="dp-btn-secondary px-4 py-2 text-xs">Done</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(destructiveTarget)}
        title={`Confirm ${destructiveTarget?.method} Request`}
        message={`Running ${destructiveTarget?.method} against ${destructiveTarget?.url} sends a live state-changing HTTP request. Confirm execution?`}
        confirmLabel={`Run ${destructiveTarget?.method}`}
        danger={true}
        onConfirm={() => executeTargetCheck(destructiveTarget)}
        onCancel={() => setDestructiveTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTargetItem)}
        title={`Delete ${deleteTargetItem?.name}?`}
        message="This permanently removes this scheduled target and its check history."
        confirmLabel="Delete Monitor"
        loading={submitting}
        onConfirm={handleDeleteTargetItem}
        onCancel={() => setDeleteTargetItem(null)}
      />

      <ConfirmModal
        open={Boolean(deleteAppTarget)}
        title={`Delete ${deleteAppTarget?.name}?`}
        message="This permanently deletes the application along with its monitoring events and incident history."
        confirmLabel="Delete Application"
        loading={submitting}
        onConfirm={handleDeleteApp}
        onCancel={() => setDeleteAppTarget(null)}
      />
    </div>
  );
}
