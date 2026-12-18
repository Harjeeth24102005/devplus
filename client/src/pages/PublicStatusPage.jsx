import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Activity, AlertTriangle, CheckCircle2 } from 'lucide-react';
import api from '../services/api';
import Badge from '../components/common/Badge';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatDateTime } from '../services/formatters';

export default function PublicStatusPage() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    api.get(`/status-pages/public/${slug}`)
      .then((res) => {
        setData(res.data.data);
        setError('');
      })
      .catch((err) => {
        setError(err.response?.data?.message || 'Status page not found or disabled');
      })
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) return <LoadingSpinner fullScreen label="Loading service status..." />;

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#F5F2EB] text-[#18181B] flex items-center justify-center p-6">
        <div className="dp-card max-w-md w-full p-6">
          <ErrorBanner message={error || 'Public status page unavailable'} />
          <Link to="/" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
            Return to DevPulse
          </Link>
        </div>
      </div>
    );
  }

  const hasOutage = data.services.some((s) => s.healthStatus === 'Critical');
  const hasDegraded = data.services.some((s) => s.healthStatus === 'Degraded');

  return (
    <div className="min-h-screen bg-[#F5F2EB] text-[#18181B] py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="dp-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-[#1D4ED8] text-white flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#18181B]">{data.title}</h1>
              {data.description && <p className="text-xs text-[#71717A] mt-0.5">{data.description}</p>}
            </div>
          </div>

          <div className="shrink-0">
            {hasOutage ? (
              <span className="inline-flex items-center gap-1.5 rounded border border-[#B91C1C]/35 bg-[#B91C1C]/10 px-3 py-1.5 text-xs font-semibold text-[#B91C1C]">
                <AlertTriangle className="w-4 h-4" /> Service Disruption Detected
              </span>
            ) : hasDegraded ? (
              <span className="inline-flex items-center gap-1.5 rounded border border-[#B45309]/35 bg-[#B45309]/10 px-3 py-1.5 text-xs font-semibold text-[#B45309]">
                <AlertTriangle className="w-4 h-4" /> Partial Degradation
              </span>
            ) : data.services.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded border border-[#15803D]/35 bg-[#15803D]/10 px-3 py-1.5 text-xs font-semibold text-[#15803D]">
                <CheckCircle2 className="w-4 h-4" /> Operational
              </span>
            ) : null}
          </div>
        </header>

        {data.incidents?.length > 0 && (
          <section className="dp-card p-5 space-y-3 border-[#B91C1C]/40">
            <h2 className="text-sm font-bold text-[#B91C1C] uppercase tracking-wider">Active Incidents</h2>
            {data.incidents.map((inc) => (
              <div key={inc._id} className="rounded border border-[#D6D3D1] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[#18181B]">{inc.title}</strong>
                  <Badge value={inc.status} />
                </div>
                <p className="text-[#71717A] mt-1">Reported {formatDateTime(inc.createdAt)}</p>
              </div>
            ))}
          </section>
        )}

        <section className="dp-card p-5 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#18181B]">Monitored Services</h2>
          {data.services.length === 0 ? (
            <EmptyState title="No services published" description="The page owner has not assigned any monitoring targets to this status page yet." />
          ) : (
            <div className="divide-y divide-[#D6D3D1]">
              {data.services.map((svc) => (
                <div key={svc._id} className="py-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="text-sm font-bold text-[#18181B]">{svc.name}</span>
                      <span className="ml-2 text-[11px] uppercase text-[#71717A]">{svc.type}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {svc.uptimePercent !== null && (
                        <span className="text-xs font-mono text-[#71717A] tabular-nums">
                          {svc.uptimePercent}% uptime
                        </span>
                      )}
                      <Badge value={svc.healthStatus} />
                    </div>
                  </div>

                  {svc.recentHistory?.length > 0 && (
                    <div className="flex items-center gap-1" aria-label="Recent check availability bars">
                      {[...svc.recentHistory].reverse().map((chk, idx) => (
                        <span
                          key={idx}
                          title={`${chk.healthStatus} (${chk.responseTimeMs ?? '—'} ms)`}
                          className={`h-4 flex-1 max-w-[14px] rounded-xs ${
                            chk.available ? 'bg-[#15803D]' : 'bg-[#B91C1C]'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <footer className="text-center text-xs text-[#71717A]">
          Powered by DevPulse · Updated {formatDateTime(data.updatedAt)}
        </footer>
      </div>
    </div>
  );
}
