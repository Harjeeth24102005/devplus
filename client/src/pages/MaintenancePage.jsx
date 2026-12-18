import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import Badge from '../components/common/Badge';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatDateTime } from '../services/formatters';

export default function MaintenancePage() {
  const toast = useToast();
  const [windows, setWindows] = useState([]);
  const [targets, setTargets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    title: '',
    description: '',
    targetIds: [],
    startTime: '',
    endTime: '',
    suppressAlerts: true,
  });

  const loadData = useCallback(async () => {
    try {
      const [winRes, tgtRes] = await Promise.all([
        api.get('/maintenance'),
        api.get('/monitoring'),
      ]);
      setWindows(winRes.data.data || []);
      setTargets(tgtRes.data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load maintenance windows');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleTarget = (id) => {
    setForm((prev) => ({
      ...prev,
      targetIds: prev.targetIds.includes(id)
        ? prev.targetIds.filter((i) => i !== id)
        : [...prev.targetIds, id],
    }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.targetIds.length) {
      toast.error('Select at least one monitoring target');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/maintenance', {
        ...form,
        startTime: new Date(form.startTime).toISOString(),
        endTime: new Date(form.endTime).toISOString(),
      });
      toast.success('Maintenance window scheduled');
      setForm({ title: '', description: '', targetIds: [], startTime: '', endTime: '', suppressAlerts: true });
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to schedule maintenance');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/maintenance/${id}`);
      toast.success('Maintenance window removed');
      await loadData();
    } catch {
      toast.error('Unable to delete maintenance window');
    }
  };

  if (loading) return <LoadingSpinner label="Loading maintenance windows..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#18181B]">Maintenance Windows</h1>
        <p className="text-sm text-[#71717A] mt-0.5">
          Schedule planned deployments or infrastructure downtime without triggering unnecessary failure incidents.
        </p>
      </div>

      <InfoTip
        title="Checks Still Recorded"
        text="During an active maintenance window with suppression enabled, DevPulse continues recording real check history while suppressing new incident creation and alert notifications."
      />

      <ErrorBanner message={error} onRetry={loadData} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleCreate} className="lg:col-span-5 dp-card p-5 space-y-4 h-fit">
          <h2 className="text-base font-bold text-[#18181B] flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#1D4ED8]" />
            Schedule Maintenance
          </h2>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Title *</label>
            <input
              type="text"
              required
              minLength={2}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Database Primary Upgrade"
              className="dp-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Start Time *</label>
              <input
                type="datetime-local"
                required
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="dp-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">End Time *</label>
              <input
                type="datetime-local"
                required
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="dp-input w-full px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1.5">
              Affected Monitoring Targets ({form.targetIds.length})
            </label>
            {targets.length === 0 ? (
              <p className="text-xs text-[#71717A]">Add monitoring targets first.</p>
            ) : (
              <div className="max-h-36 overflow-y-auto space-y-1.5 rounded border border-[#D6D3D1] p-2.5 bg-[#EEEAE1]/40">
                {targets.map((t) => (
                  <label key={t._id} className="flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.targetIds.includes(t._id)}
                      onChange={() => toggleTarget(t._id)}
                      className="accent-[#1D4ED8]"
                    />
                    <span className="truncate">{t.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="dp-input w-full px-3 py-2 text-xs"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-[#18181B]">
            <input
              type="checkbox"
              checked={form.suppressAlerts}
              onChange={(e) => setForm({ ...form, suppressAlerts: e.target.checked })}
              className="accent-[#1D4ED8]"
            />
            Suppress automated incidents and alerts during window
          </label>

          <button type="submit" disabled={submitting || targets.length === 0} className="dp-btn-primary w-full py-2 text-xs disabled:opacity-50">
            {submitting ? 'Scheduling...' : 'Schedule Maintenance Window'}
          </button>
        </form>

        <section className="lg:col-span-7 dp-card p-5 space-y-4">
          <h2 className="text-base font-bold text-[#18181B] flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#1D4ED8]" />
            Scheduled & Completed Windows ({windows.length})
          </h2>

          {windows.length === 0 ? (
            <EmptyState
              title="No maintenance windows scheduled"
              description="Schedule planned downtime here to keep incident records focused on unexpected failures."
            />
          ) : (
            <div className="space-y-3">
              {windows.map((w) => (
                <div key={w._id} className="rounded-md border border-[#D6D3D1] p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-[#18181B]">{w.title}</h3>
                        <Badge value={w.state} />
                      </div>
                      <p className="text-xs text-[#71717A] mt-1 tabular-nums">
                        {formatDateTime(w.startTime)} → {formatDateTime(w.endTime)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(w._id)}
                      className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#B91C1C]"
                      aria-label={`Delete ${w.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {w.description && <p className="text-xs text-[#52525B]">{w.description}</p>}

                  <div className="flex flex-wrap gap-1.5">
                    {(w.targetIds || []).map((t) => (
                      <span key={t._id} className="text-[11px] rounded border border-[#D6D3D1] bg-[#EEEAE1] px-2 py-0.5 text-[#18181B]">
                        {t.name}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
