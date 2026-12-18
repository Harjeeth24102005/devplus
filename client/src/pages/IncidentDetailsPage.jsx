import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, MessageSquarePlus, ShieldAlert, UserCheck } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import Badge from '../components/common/Badge';
import { ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatDateTime } from '../services/formatters';

export default function IncidentDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [detail, setDetail] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [investigationNotes, setInvestigationNotes] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadDetail = useCallback(async () => {
    try {
      const { data } = await api.get(`/incidents/${id}`);
      setDetail(data.data);
      setInvestigationNotes(data.data.incident.investigationNotes || '');
      setResolutionNotes(data.data.incident.resolutionNotes || '');
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Incident not found');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
    api.get('/team/users').then(({ data }) => setUsers(data.data || [])).catch(() => {});
  }, [loadDetail]);

  const applyUpdate = async (patch, successMessage = 'Incident updated') => {
    setSaving(true);
    try {
      await api.patch(`/incidents/${id}`, patch);
      toast.success(successMessage);
      await loadDetail();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to update incident');
    } finally {
      setSaving(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    await applyUpdate({ note: note.trim() }, 'Investigation note added to timeline');
    setNote('');
  };

  const handleSaveNotes = async (e) => {
    e.preventDefault();
    await applyUpdate(
      { investigationNotes, resolutionNotes },
      'Investigation & resolution notes saved',
    );
  };

  const handleResolve = async () => {
    await applyUpdate(
      {
        status: 'Resolved',
        resolutionNotes: resolutionNotes.trim() || 'Issue verified and resolved by engineering.',
      },
      'Incident marked as Resolved',
    );
  };

  if (loading) return <LoadingSpinner label="Loading incident investigation..." />;
  if (error && !detail) return <ErrorBanner message={error} onRetry={loadDetail} />;
  if (!detail) return null;

  const { incident, activities } = detail;
  const sourceName = incident.application?.name || incident.monitoringTarget?.name || 'Monitored Service';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => navigate('/incidents')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Incidents
          </button>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-xs font-mono px-2.5 py-1 rounded border border-[#D6D3D1] bg-[#EEEAE1] text-[#1D4ED8] font-bold">
              {incident.incidentCode}
            </span>
            <h1 className="text-2xl font-bold text-[#18181B]">{incident.title}</h1>
            <Badge value={incident.severity} />
            <Badge value={incident.status} />
            {incident.autoRecovered && (
              <span className="text-[11px] font-semibold text-[#15803D] border border-[#15803D]/30 bg-[#15803D]/8 px-2 py-0.5 rounded">
                Auto-recovered
              </span>
            )}
          </div>
          <p className="text-xs text-[#71717A] mt-2">
            Service: <strong className="text-[#18181B]">{sourceName}</strong> · Target/Endpoint:{' '}
            <code className="text-[#1D4ED8]">{incident.endpoint}</code> · Error Rate:{' '}
            <strong className="text-[#B91C1C] tabular-nums">{incident.errorRate ?? 0}%</strong>
          </p>
        </div>

        {incident.status !== 'Resolved' && (
          <button
            type="button"
            disabled={saving}
            onClick={handleResolve}
            className="rounded-md bg-[#15803D] hover:bg-[#166534] text-white px-4 py-2 text-xs font-semibold inline-flex items-center gap-2 shrink-0 disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            Mark as Resolved
          </button>
        )}
      </div>

      {incident.triggerReason && (
        <div className="rounded-md border border-[#B91C1C]/35 bg-[#B91C1C]/8 p-4 flex items-start gap-3 text-xs text-[#18181B]">
          <ShieldAlert className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
          <div>
            <strong className="block font-semibold text-[#B91C1C]">Trigger Condition</strong>
            <p className="mt-0.5 leading-relaxed text-[#52525B]">{incident.triggerReason}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          <section className="dp-card p-5 space-y-4">
            <h2 className="text-base font-bold text-[#18181B]">Triage & Assignment</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">Status</label>
                <select
                  value={incident.status}
                  disabled={saving}
                  onChange={(e) => applyUpdate({ status: e.target.value }, `Status changed to ${e.target.value}`)}
                  className="dp-input w-full px-3 py-2 text-xs"
                >
                  <option value="Open">Open</option>
                  <option value="Investigating">Investigating</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">Severity</label>
                <select
                  value={incident.severity}
                  disabled={saving}
                  onChange={(e) => applyUpdate({ severity: e.target.value }, `Severity updated to ${e.target.value}`)}
                  className="dp-input w-full px-3 py-2 text-xs"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                  Assigned Developer
                </label>
                <select
                  value={incident.assignedDeveloper?._id || ''}
                  disabled={saving}
                  onChange={(e) => applyUpdate({ assignedDeveloper: e.target.value || null }, 'Developer assignment updated')}
                  className="dp-input w-full px-3 py-2 text-xs"
                >
                  <option value="">Unassigned</option>
                  {users.map((person) => (
                    <option key={person._id} value={person._id}>
                      {person.name} ({person.email})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#D6D3D1] text-xs text-[#71717A]">
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Created: {formatDateTime(incident.createdAt)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Updated: {formatDateTime(incident.updatedAt)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5" />
                <span>Resolved: {incident.resolvedAt ? formatDateTime(incident.resolvedAt) : 'Not yet'}</span>
              </div>
            </div>
          </section>

          <section className="dp-card p-5 space-y-4">
            <h2 className="text-base font-bold text-[#18181B]">Investigation & Resolution Notes</h2>
            <form onSubmit={handleSaveNotes} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                  Investigation Summary
                </label>
                <textarea
                  rows={3}
                  value={investigationNotes}
                  onChange={(e) => setInvestigationNotes(e.target.value)}
                  placeholder="Document root cause findings, affected dependencies, or logs observed..."
                  className="dp-input w-full px-3.5 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1">
                  Resolution Details
                </label>
                <textarea
                  rows={3}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Describe the fix applied and verification steps..."
                  className="dp-input w-full px-3.5 py-2 text-xs"
                />
              </div>

              <button type="submit" disabled={saving} className="dp-btn-primary px-4 py-2 text-xs disabled:opacity-50">
                Save Notes
              </button>
            </form>

            <form onSubmit={handleAddNote} className="pt-4 border-t border-[#D6D3D1] space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                Post Timeline Update
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add an update to the activity log..."
                  className="dp-input flex-1 px-3.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={saving || !note.trim()}
                  className="dp-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-40"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  Add Note
                </button>
              </div>
            </form>
          </section>

          {incident.relatedEvents?.length > 0 && (
            <section className="dp-card p-5">
              <h2 className="text-base font-bold text-[#18181B] mb-3">
                Related Error Events ({incident.relatedEvents.length})
              </h2>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {incident.relatedEvents.map((ev) => (
                  <div key={ev._id} className="rounded border border-[#D6D3D1] p-2.5 text-xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-[#B91C1C] font-bold mr-2">{ev.statusCode}</span>
                      <span className="font-mono text-[#18181B]">{ev.method} {ev.endpoint}</span>
                      <p className="text-[#71717A] truncate mt-0.5">{ev.message}</p>
                    </div>
                    <span className="text-[11px] text-[#71717A] shrink-0 tabular-nums">{ev.responseTime} ms</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <section className="lg:col-span-5 dp-card p-5 h-fit">
          <h2 className="text-base font-bold text-[#18181B] mb-4">Incident Activity History</h2>
          <div className="space-y-4">
            {activities.map((item) => (
              <div key={item._id} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1D4ED8] mt-1.5" />
                  <span className="w-px flex-1 bg-[#D6D3D1] mt-1" />
                </div>
                <div className="pb-4 min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold capitalize text-[#1D4ED8]">
                      {item.action.replaceAll('_', ' ')}
                    </span>
                    <span className="text-[11px] text-[#71717A]">{formatDateTime(item.createdAt)}</span>
                  </div>
                  <p className="text-xs text-[#18181B] mt-1 leading-relaxed">{item.description}</p>
                  {item.user?.name && (
                    <p className="text-[11px] text-[#71717A] mt-1">By {item.user.name}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
