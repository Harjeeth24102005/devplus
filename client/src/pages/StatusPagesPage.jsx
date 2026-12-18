import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, ExternalLink, Globe, Plus, Server, Trash2 } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';

export default function StatusPagesPage() {
  const toast = useToast();
  const [pages, setPages] = useState([]);
  const [targets, setTargets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const [form, setForm] = useState({
    title: '',
    description: '',
    slug: '',
    isPublic: true,
    targetIds: [],
  });

  const loadData = useCallback(async () => {
    try {
      const [pageRes, targetRes] = await Promise.all([
        api.get('/status-pages'),
        api.get('/monitoring'),
      ]);
      setPages(pageRes.data.data || []);
      setTargets(targetRes.data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load status pages');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleTargetSelection = (id) => {
    setForm((prev) => ({
      ...prev,
      targetIds: prev.targetIds.includes(id)
        ? prev.targetIds.filter((item) => item !== id)
        : [...prev.targetIds, id],
    }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/status-pages', {
        title: form.title,
        description: form.description,
        ...(form.slug.trim() ? { slug: form.slug.trim().toLowerCase() } : {}),
        isPublic: form.isPublic,
        targetIds: form.targetIds,
      });
      toast.success('Status page created');
      setForm({ title: '', description: '', slug: '', isPublic: true, targetIds: [] });
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to create status page');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePublic = async (page) => {
    try {
      await api.put(`/status-pages/${page._id}`, { isPublic: !page.isPublic });
      toast.success(page.isPublic ? 'Public access disabled' : 'Public access enabled');
      await loadData();
    } catch {
      toast.error('Unable to update status page');
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/status-pages/${id}`);
      toast.success('Status page deleted');
      await loadData();
    } catch {
      toast.error('Unable to delete status page');
    }
  };

  const copyUrl = async (page) => {
    const publicUrl = `${window.location.origin}/status/${page.slug}`;
    await navigator.clipboard.writeText(publicUrl);
    setCopiedId(page._id);
    setTimeout(() => setCopiedId(null), 2000);
    toast.success('Public status URL copied');
  };

  if (loading) return <LoadingSpinner label="Loading status pages..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#18181B]">Public Status Pages</h1>
        <p className="text-sm text-[#71717A] mt-0.5">
          Publish read-only availability and active incident summaries for explicitly selected services.
        </p>
      </div>

      <InfoTip
        title="Privacy Guaranteed"
        text="Public status pages only display selected service names, availability status, uptime history, and public incident titles. API secrets, headers, and private keys are never exposed."
      />

      <ErrorBanner message={error} onRetry={loadData} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleCreate} className="lg:col-span-5 dp-card p-5 space-y-4 h-fit">
          <h2 className="text-base font-bold text-[#18181B] flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#1D4ED8]" />
            New Status Page
          </h2>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Page Title *</label>
            <input
              type="text"
              required
              minLength={2}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Public Service Status"
              className="dp-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Custom URL Slug (optional)</label>
            <input
              type="text"
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
              placeholder="service-status"
              className="dp-input w-full px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Live availability of customer-facing services."
              className="dp-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1.5">
              Select Services to Publish ({form.targetIds.length})
            </label>
            {targets.length === 0 ? (
              <p className="text-xs text-[#71717A]">
                Add monitoring targets in <Link to="/monitoring" className="text-[#1D4ED8] hover:underline">Unified Targets</Link> first.
              </p>
            ) : (
              <div className="max-h-40 overflow-y-auto space-y-1.5 rounded border border-[#D6D3D1] p-2.5 bg-[#EEEAE1]/40">
                {targets.map((t) => (
                  <label key={t._id} className="flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.targetIds.includes(t._id)}
                      onChange={() => toggleTargetSelection(t._id)}
                      className="accent-[#1D4ED8]"
                    />
                    <span className="font-medium truncate">{t.name}</span>
                    <span className="text-[10px] uppercase text-[#71717A]">({t.type})</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-[#18181B]">
            <input
              type="checkbox"
              checked={form.isPublic}
              onChange={(e) => setForm({ ...form, isPublic: e.target.checked })}
              className="accent-[#1D4ED8]"
            />
            Enable public access immediately
          </label>

          <button type="submit" disabled={submitting} className="dp-btn-primary w-full py-2 text-xs">
            {submitting ? 'Publishing...' : 'Create Status Page'}
          </button>
        </form>

        <section className="lg:col-span-7 dp-card p-5 space-y-4">
          <h2 className="text-base font-bold text-[#18181B] flex items-center gap-2">
            <Server className="w-4 h-4 text-[#1D4ED8]" />
            Your Status Pages ({pages.length})
          </h2>

          {pages.length === 0 ? (
            <EmptyState
              title="No status pages configured"
              description="Create a shareable status page to let users view real availability for selected services."
            />
          ) : (
            <div className="space-y-3">
              {pages.map((page) => (
                <div key={page._id} className="rounded-md border border-[#D6D3D1] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Globe className="w-4 h-4 text-[#1D4ED8]" />
                        <h3 className="text-sm font-bold text-[#18181B]">{page.title}</h3>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                            page.isPublic
                              ? 'border-[#15803D]/30 bg-[#15803D]/10 text-[#15803D]'
                              : 'border-[#D6D3D1] bg-[#EEEAE1] text-[#71717A]'
                          }`}
                        >
                          {page.isPublic ? 'Public' : 'Disabled'}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-[#71717A] mt-1">/status/{page.slug}</p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => copyUrl(page)} className="dp-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1">
                        {copiedId === page._id ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                        Copy URL
                      </button>
                      <Link
                        to={`/status/${page.slug}`}
                        target="_blank"
                        className="dp-btn-secondary p-1.5"
                        title="Open public status page"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleTogglePublic(page)}
                        className="dp-btn-secondary px-2.5 py-1 text-xs"
                      >
                        {page.isPublic ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(page._id)}
                        className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#B91C1C]"
                        aria-label={`Delete ${page.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {page.targetIds?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {page.targetIds.map((t) => (
                        <span key={t._id} className="text-[11px] rounded border border-[#D6D3D1] bg-[#EEEAE1] px-2 py-0.5 text-[#18181B]">
                          {t.name} ({t.healthStatus})
                        </span>
                      ))}
                    </div>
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
