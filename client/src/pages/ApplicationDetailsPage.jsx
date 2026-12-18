import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, KeyRound, PauseCircle, PlayCircle, RefreshCw, Save, Trash2 } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import Badge from '../components/common/Badge';
import ConfirmModal from '../components/common/ConfirmModal';
import { ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatDateTime, formatRelativeTime } from '../services/formatters';

export default function ApplicationDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [app, setApp] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    environment: 'Development',
    url: '',
    errorThreshold: 5,
    windowMinutes: 5,
    minRequestsForAlert: 5,
  });

  const [regenModalOpen, setRegenModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [revealedKey, setRevealedKey] = useState('');
  const [copied, setCopied] = useState(false);

  const loadApp = useCallback(async () => {
    try {
      const { data } = await api.get(`/applications/${id}`);
      const item = data.data;
      setApp(item);
      setForm({
        name: item.name,
        description: item.description || '',
        environment: item.environment,
        url: item.url || '',
        errorThreshold: item.errorThreshold,
        windowMinutes: item.windowMinutes,
        minRequestsForAlert: item.minRequestsForAlert ?? 5,
      });
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load application details');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadApp();
  }, [loadApp]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch(`/applications/${id}`, form);
      toast.success('Application configuration saved');
      await loadApp();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to save changes');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMonitoring = async () => {
    const nextStatus = app.monitoringStatus === 'Active' ? 'Paused' : 'Active';
    try {
      await api.patch(`/applications/${id}/monitoring`, { monitoringStatus: nextStatus });
      toast.success(`Monitoring ${nextStatus === 'Active' ? 'activated' : 'deactivated'}`);
      await loadApp();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to toggle monitoring');
    }
  };

  const handleRegenerateKey = async () => {
    setSaving(true);
    try {
      const { data } = await api.post(`/applications/${id}/regenerate-key`);
      setRevealedKey(data.data.apiKey);
      setRegenModalOpen(false);
      toast.success('API key regenerated');
      await loadApp();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to regenerate API key');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await api.delete(`/applications/${id}`);
      toast.success('Application deleted');
      navigate('/applications');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to delete application');
      setSaving(false);
    }
  };

  const copyText = async (text) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast.success('Copied to clipboard');
  };

  if (loading) return <LoadingSpinner label="Loading application settings..." />;
  if (error && !app) return <ErrorBanner message={error} onRetry={loadApp} />;
  if (!app) return null;

  const keyPlaceholder = revealedKey || 'dp_live_your_api_key_here';
  const nodeSnippet = `await fetch('${window.location.origin.replace(':5173', ':5000')}/api/events', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': '${keyPlaceholder}',
  },
  body: JSON.stringify({
    eventType: 'error',
    endpoint: '/api/orders',
    method: 'POST',
    statusCode: 500,
    responseTime: 1250,
    traceId: 'tr_req_901',
    message: 'Request processing failed',
  }),
});`;

  const curlSnippet = `curl -X POST http://localhost:5000/api/events \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${keyPlaceholder}" \\
  -d '{"eventType":"error","endpoint":"/api/orders","method":"POST","statusCode":500,"responseTime":1250,"traceId":"tr_req_901","message":"Request failed"}'`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => navigate('/applications')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Applications
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold text-[#18181B]">{app.name}</h1>
            <Badge value={app.environment} />
            <Badge value={app.monitoringStatus} />
          </div>
          <p className="text-xs text-[#71717A] mt-1">
            Created {formatDateTime(app.createdAt)} · Last event {formatRelativeTime(app.lastEventAt)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleMonitoring}
            className="dp-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            {app.monitoringStatus === 'Active' ? (
              <>
                <PauseCircle className="w-4 h-4 text-[#B45309]" />
                Pause Monitoring
              </>
            ) : (
              <>
                <PlayCircle className="w-4 h-4 text-[#15803D]" />
                Activate Monitoring
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setDeleteModalOpen(true)}
            className="rounded-md border border-[#B91C1C]/40 bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#B91C1C]/8 inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSave} className="lg:col-span-7 dp-card p-6 space-y-4">
          <h2 className="text-base font-bold text-[#18181B]">Configuration & Thresholds</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                Application Name
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="dp-input w-full px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                Environment
              </label>
              <select
                value={form.environment}
                onChange={(e) => setForm({ ...form, environment: e.target.value })}
                className="dp-input w-full px-3 py-2 text-sm"
              >
                <option value="Development">Development</option>
                <option value="Staging">Staging</option>
                <option value="Production">Production</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
              Application URL
            </label>
            <input
              type="url"
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              className="dp-input w-full px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="dp-input w-full px-3.5 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#D6D3D1]">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                Error Threshold (%)
              </label>
              <input
                type="number"
                min="1"
                max="100"
                value={form.errorThreshold}
                onChange={(e) => setForm({ ...form, errorThreshold: Number(e.target.value) })}
                className="dp-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                Window (minutes)
              </label>
              <input
                type="number"
                min="1"
                max="1440"
                value={form.windowMinutes}
                onChange={(e) => setForm({ ...form, windowMinutes: Number(e.target.value) })}
                className="dp-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                Min Requests
              </label>
              <input
                type="number"
                min="1"
                max="1000"
                value={form.minRequestsForAlert}
                onChange={(e) => setForm({ ...form, minRequestsForAlert: Number(e.target.value) })}
                className="dp-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="dp-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>

        <section className="lg:col-span-5 dp-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
              <h2 className="text-base font-bold text-[#18181B]">API Key & Integration</h2>
            </div>
            <button
              type="button"
              onClick={() => setRegenModalOpen(true)}
              className="dp-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Regenerate
            </button>
          </div>

          <div className="rounded-md border border-[#D6D3D1] bg-[#EEEAE1] p-3 text-xs">
            <span className="text-[#71717A] block">Stored Key Preview (Hashed with SHA-256)</span>
            <code className="font-mono text-[#18181B] mt-1 block">{app.apiKeyPreview}</code>
          </div>

          {revealedKey && (
            <div className="rounded-md border border-[#15803D]/40 bg-[#15803D]/8 p-3 text-xs space-y-2">
              <span className="font-semibold text-[#15803D] block">New API Key (copy now — shown once)</span>
              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono text-[#18181B] break-all">{revealedKey}</code>
                <button type="button" onClick={() => copyText(revealedKey)} className="dp-btn-primary px-2.5 py-1 text-xs">
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-[#71717A] uppercase tracking-wider">Node.js Example</span>
              <button type="button" onClick={() => copyText(nodeSnippet)} className="text-xs text-[#1D4ED8] hover:underline font-medium">
                Copy Node.js
              </button>
            </div>
            <pre className="rounded border border-[#D6D3D1] bg-[#EEEAE1]/50 p-3 text-[11px] font-mono text-[#18181B] overflow-x-auto leading-relaxed">
              {nodeSnippet}
            </pre>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-[#71717A] uppercase tracking-wider">cURL Example</span>
              <button type="button" onClick={() => copyText(curlSnippet)} className="text-xs text-[#1D4ED8] hover:underline font-medium">
                Copy cURL
              </button>
            </div>
            <pre className="rounded border border-[#D6D3D1] bg-[#EEEAE1]/50 p-3 text-[11px] font-mono text-[#18181B] overflow-x-auto leading-relaxed">
              {curlSnippet}
            </pre>
          </div>
        </section>
      </div>

      <ConfirmModal
        open={regenModalOpen}
        title="Regenerate Application API Key?"
        message="Regenerating immediately invalidates the current API key. Services using the old key will receive 401 Unauthorized until updated."
        confirmLabel="Regenerate Key"
        danger={false}
        loading={saving}
        onConfirm={handleRegenerateKey}
        onCancel={() => setRegenModalOpen(false)}
      />

      <ConfirmModal
        open={deleteModalOpen}
        title={`Delete ${app.name}?`}
        message="This permanently deletes this application and all associated events and incidents."
        confirmLabel="Delete Application"
        loading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteModalOpen(false)}
      />
    </div>
  );
}
