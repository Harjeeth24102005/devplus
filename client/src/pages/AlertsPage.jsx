import { useCallback, useEffect, useState } from 'react';
import { BellRing, Check, Plus, Trash2 } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { useSocket } from '../hooks/useSocket';
import Badge from '../components/common/Badge';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatDateTime } from '../services/formatters';

const RULE_LABELS = {
  latency_above: 'Response Time Above (ms)',
  consecutive_failures: 'Consecutive Failed Checks',
  ssl_expiring: 'TLS Certificate Expiring Within (days)',
  api_error_rate: 'Application Error Rate Above (%)',
};

export default function AlertsPage() {
  const toast = useToast();
  const [rules, setRules] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [targets, setTargets] = useState([]);
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    ruleType: 'latency_above',
    targetId: '',
    applicationId: '',
    thresholdValue: 1500,
    sendEmail: false,
  });

  const loadData = useCallback(async () => {
    try {
      const [rulesRes, notifRes, tgtRes, appRes] = await Promise.all([
        api.get('/alerts/rules'),
        api.get('/alerts/notifications'),
        api.get('/monitoring'),
        api.get('/applications'),
      ]);
      setRules(rulesRes.data.data || []);
      setNotifications(notifRes.data.data || []);
      setTargets(tgtRes.data.data || []);
      setApps(appRes.data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load alert rules');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useSocket({
    'notification:created': loadData,
  });

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/alerts/rules', {
        name: form.name,
        ruleType: form.ruleType,
        targetId: form.ruleType === 'api_error_rate' ? null : form.targetId || null,
        applicationId: form.ruleType === 'api_error_rate' ? form.applicationId || null : null,
        thresholdValue: Number(form.thresholdValue),
        enabled: true,
        sendEmail: form.sendEmail,
      });
      toast.success('Alert rule created');
      setForm({ name: '', ruleType: 'latency_above', targetId: '', applicationId: '', thresholdValue: 1500, sendEmail: false });
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to create rule');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRule = async (rule) => {
    try {
      await api.put(`/alerts/rules/${rule._id}`, { enabled: !rule.enabled });
      toast.success(`Rule ${!rule.enabled ? 'enabled' : 'disabled'}`);
      await loadData();
    } catch {
      toast.error('Unable to update rule');
    }
  };

  const handleDeleteRule = async (id) => {
    try {
      await api.delete(`/alerts/rules/${id}`);
      toast.success('Alert rule deleted');
      await loadData();
    } catch {
      toast.error('Unable to delete rule');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch('/alerts/notifications/read-all');
      await loadData();
    } catch {
      toast.error('Unable to mark notifications read');
    }
  };

  if (loading) return <LoadingSpinner label="Loading alert rules and notifications..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#18181B]">Alerts & Custom Rules</h1>
        <p className="text-sm text-[#71717A] mt-0.5">
          Configure threshold triggers and review notification delivery history.
        </p>
      </div>

      <InfoTip
        title="Notification Delivery"
        text="Triggered rules always appear in your notification history. Email delivery via Nodemailer requires SMTP variables in server configuration and Email Alerts enabled in Settings."
      />

      <ErrorBanner message={error} onRetry={loadData} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create Rule */}
        <form onSubmit={handleCreate} className="lg:col-span-5 dp-card p-5 space-y-4 h-fit">
          <h2 className="text-base font-bold text-[#18181B] flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#1D4ED8]" />
            Create Alert Rule
          </h2>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Rule Name *</label>
            <input
              type="text"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Public API Slow Latency"
              className="dp-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Condition</label>
            <select
              value={form.ruleType}
              onChange={(e) => setForm({
                ...form,
                ruleType: e.target.value,
                thresholdValue: e.target.value === 'latency_above' ? 1500 : e.target.value === 'ssl_expiring' ? 14 : e.target.value === 'api_error_rate' ? 5 : 3,
              })}
              className="dp-input w-full px-3 py-2 text-sm"
            >
              {Object.entries(RULE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>

          {form.ruleType === 'api_error_rate' ? (
            <div>
              <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Scope (Application)</label>
              <select
                value={form.applicationId}
                onChange={(e) => setForm({ ...form, applicationId: e.target.value })}
                className="dp-input w-full px-3 py-2 text-sm"
              >
                <option value="">All Connected Applications</option>
                {apps.map((a) => (
                  <option key={a._id} value={a._id}>{a.name}</option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Scope (Website / API Target)</label>
              <select
                value={form.targetId}
                onChange={(e) => setForm({ ...form, targetId: e.target.value })}
                className="dp-input w-full px-3 py-2 text-sm"
              >
                <option value="">All Monitoring Targets</option>
                {targets.map((t) => (
                  <option key={t._id} value={t._id}>{t.name} ({t.type.toUpperCase()})</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase text-[#71717A] mb-1">Threshold Value *</label>
            <input
              type="number"
              min="1"
              required
              value={form.thresholdValue}
              onChange={(e) => setForm({ ...form, thresholdValue: e.target.value })}
              className="dp-input w-full px-3 py-2 text-sm tabular-nums"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-[#18181B]">
            <input
              type="checkbox"
              checked={form.sendEmail}
              onChange={(e) => setForm({ ...form, sendEmail: e.target.checked })}
              className="accent-[#1D4ED8]"
            />
            Also send email alert when triggered (when SMTP is configured)
          </label>

          <button type="submit" disabled={submitting} className="dp-btn-primary w-full py-2 text-xs">
            {submitting ? 'Creating...' : 'Save Alert Rule'}
          </button>
        </form>

        {/* Rules List + Notification History */}
        <div className="lg:col-span-7 space-y-6">
          <section className="dp-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[#18181B]">Configured Alert Rules ({rules.length})</h2>
            {rules.length === 0 ? (
              <EmptyState title="No alert rules yet" description="Create a threshold rule on the left to automate alert notifications." />
            ) : (
              <div className="divide-y divide-[#D6D3D1]">
                {rules.map((rule) => (
                  <div key={rule._id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[#18181B]">{rule.name}</span>
                        <Badge value={rule.enabled ? 'Active' : 'Paused'} />
                      </div>
                      <p className="text-xs text-[#71717A] mt-0.5">
                        {RULE_LABELS[rule.ruleType]}: <strong className="text-[#18181B] tabular-nums">{rule.thresholdValue}</strong> · Scope:{' '}
                        {rule.targetId?.name || rule.applicationId?.name || 'All'}
                        {rule.sendEmail ? ' · Email enabled' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleRule(rule)}
                        className="dp-btn-secondary px-2.5 py-1 text-xs"
                      >
                        {rule.enabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule._id)}
                        className="p-1.5 rounded border border-[#D6D3D1] text-[#71717A] hover:text-[#B91C1C]"
                        aria-label={`Delete ${rule.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="dp-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#18181B] flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#1D4ED8]" />
                Notification History ({notifications.length})
              </h2>
              {notifications.some((n) => !n.read) && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  Mark all read
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <EmptyState title="No notifications yet" description="Triggered alert rules and incident recoveries appear here." />
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {notifications.map((n) => (
                  <div
                    key={n._id}
                    className={`rounded border p-3 text-xs ${n.read ? 'border-[#D6D3D1] bg-[#FFFFFF]' : 'border-[#1D4ED8]/40 bg-[#EEEAE1]/50'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge value={n.severity} />
                        <span className="font-semibold text-[#18181B]">{n.title}</span>
                      </div>
                      <span className="text-[11px] text-[#71717A]">{formatDateTime(n.createdAt)}</span>
                    </div>
                    <p className="text-[#52525B] mt-1">{n.message}</p>
                    {n.emailSent && (
                      <span className="inline-block mt-1 text-[10px] font-medium text-[#15803D]">
                        Email sent
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
