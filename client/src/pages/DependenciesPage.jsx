import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, GitFork, Plus, Trash2 } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import Badge from '../components/common/Badge';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';

const CATEGORIES = [
  { value: 'frontend', label: 'Frontend' },
  { value: 'backend_api', label: 'Backend API' },
  { value: 'database', label: 'Database' },
  { value: 'auth_service', label: 'Auth Service' },
  { value: 'external_service', label: 'External Service' },
  { value: 'monitoring_target', label: 'Monitoring Target' },
];

export default function DependenciesPage() {
  const toast = useToast();
  const [dependencies, setDependencies] = useState([]);
  const [targets, setTargets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    sourceName: '',
    sourceCategory: 'backend_api',
    sourceTargetId: '',
    dependsOnName: '',
    dependsOnCategory: 'database',
    dependsOnTargetId: '',
    criticality: 'High',
    notes: '',
  });

  const loadData = useCallback(async () => {
    try {
      const [depRes, tgtRes] = await Promise.all([
        api.get('/dependencies'),
        api.get('/monitoring'),
      ]);
      setDependencies(depRes.data.data?.dependencies || []);
      setTargets(tgtRes.data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load dependencies');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/dependencies', {
        ...form,
        sourceTargetId: form.sourceTargetId || null,
        dependsOnTargetId: form.dependsOnTargetId || null,
      });
      toast.success('Service dependency added');
      setForm({
        sourceName: '',
        sourceCategory: 'backend_api',
        sourceTargetId: '',
        dependsOnName: '',
        dependsOnCategory: 'database',
        dependsOnTargetId: '',
        criticality: 'High',
        notes: '',
      });
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to add dependency');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/dependencies/${id}`);
      toast.success('Dependency removed');
      await loadData();
    } catch {
      toast.error('Unable to delete dependency');
    }
  };

  if (loading) return <LoadingSpinner label="Loading service dependency map..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#18181B]">Service Dependency Map</h1>
        <p className="text-sm text-[#71717A] mt-0.5">
          Define relationships across frontends, APIs, databases, and external providers to visualize downstream outage impact.
        </p>
      </div>

      <InfoTip
        title="How Impact Highlighting Works"
        text="Link an upstream dependency to a Monitoring Target. Whenever that target becomes Degraded or Critical, DevPulse flags downstream consumers with an impact warning and surfaces related incidents."
      />

      <ErrorBanner message={error} onRetry={loadData} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleCreate} className="lg:col-span-5 dp-card p-5 space-y-4 h-fit">
          <h2 className="text-base font-bold text-[#18181B] flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#1D4ED8]" />
            Define Dependency
          </h2>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Downstream Service *</label>
              <input
                type="text"
                required
                value={form.sourceName}
                onChange={(e) => setForm({ ...form, sourceName: e.target.value })}
                placeholder="e.g. Web Frontend"
                className="dp-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Category</label>
              <select
                value={form.sourceCategory}
                onChange={(e) => setForm({ ...form, sourceCategory: e.target.value })}
                className="dp-input w-full px-3 py-2 text-xs"
              >
                {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
              Link Downstream Target (optional)
            </label>
            <select
              value={form.sourceTargetId}
              onChange={(e) => setForm({ ...form, sourceTargetId: e.target.value })}
              className="dp-input w-full px-3 py-2 text-xs"
            >
              <option value="">None</option>
              {targets.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Depends On (Upstream) *</label>
              <input
                type="text"
                required
                value={form.dependsOnName}
                onChange={(e) => setForm({ ...form, dependsOnName: e.target.value })}
                placeholder="e.g. Core Backend API"
                className="dp-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Upstream Category</label>
              <select
                value={form.dependsOnCategory}
                onChange={(e) => setForm({ ...form, dependsOnCategory: e.target.value })}
                className="dp-input w-full px-3 py-2 text-xs"
              >
                {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
              Link Upstream Monitoring Target (optional)
            </label>
            <select
              value={form.dependsOnTargetId}
              onChange={(e) => setForm({ ...form, dependsOnTargetId: e.target.value })}
              className="dp-input w-full px-3 py-2 text-xs"
            >
              <option value="">None</option>
              {targets.map((t) => <option key={t._id} value={t._id}>{t.name} ({t.healthStatus})</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Criticality</label>
            <select
              value={form.criticality}
              onChange={(e) => setForm({ ...form, criticality: e.target.value })}
              className="dp-input w-full px-3 py-2 text-xs"
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>

          <button type="submit" disabled={submitting} className="dp-btn-primary w-full py-2 text-xs">
            {submitting ? 'Saving...' : 'Add Dependency Relationship'}
          </button>
        </form>

        <section className="lg:col-span-7 dp-card p-5 space-y-4">
          <h2 className="text-base font-bold text-[#18181B] flex items-center gap-2">
            <GitFork className="w-4 h-4 text-[#1D4ED8]" />
            Configured Dependency Graph ({dependencies.length})
          </h2>

          {dependencies.length === 0 ? (
            <EmptyState
              title="No dependencies configured"
              description="Define how your frontends, APIs, databases, and auth services depend on one another."
            />
          ) : (
            <div className="space-y-3">
              {dependencies.map((dep) => (
                <div
                  key={dep._id}
                  className={`rounded-md border p-4 space-y-2 ${
                    dep.impactWarning ? 'border-[#B91C1C]/45 bg-[#B91C1C]/5' : 'border-[#D6D3D1] bg-[#FFFFFF]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="font-bold text-[#18181B]">{dep.sourceName}</span>
                      <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#EEEAE1] border border-[#D6D3D1] text-[#71717A]">
                        {dep.sourceCategory.replace('_', ' ')}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      <span className="font-bold text-[#18181B]">{dep.dependsOnName}</span>
                      <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#EEEAE1] border border-[#D6D3D1] text-[#71717A]">
                        {dep.dependsOnCategory.replace('_', ' ')}
                      </span>
                      {dep.dependsOnTargetId && <Badge value={dep.dependsOnTargetId.healthStatus} />}
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge value={dep.criticality} />
                      <button
                        type="button"
                        onClick={() => handleDelete(dep._id)}
                        className="p-1 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#B91C1C]"
                        aria-label="Delete dependency"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {dep.impactWarning && (
                    <div className="flex items-start gap-2 text-xs text-[#B91C1C] font-medium pt-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{dep.impactWarning}</span>
                    </div>
                  )}

                  {dep.relatedIncidents?.length > 0 && (
                    <p className="text-[11px] text-[#B91C1C]">
                      Active incidents: {dep.relatedIncidents.map((i) => i.title).join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
