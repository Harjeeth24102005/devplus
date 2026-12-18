import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HeartPulse, RefreshCw } from 'lucide-react';
import api from '../services/api';
import { useSocket } from '../hooks/useSocket';
import Badge from '../components/common/Badge';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatRelativeTime } from '../services/formatters';

export default function ApplicationHealthPage() {
  const navigate = useNavigate();
  const [apps, setApps] = useState([]);
  const [targets, setTargets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHealth = useCallback(async () => {
    try {
      const [appRes, targetRes] = await Promise.all([
        api.get('/applications/health'),
        api.get('/monitoring').catch(() => ({ data: { data: [] } })),
      ]);
      setApps(appRes.data?.data || []);
      setTargets(targetRes.data?.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to evaluate service health');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  useSocket({
    'event:created': loadHealth,
    'incident:created': loadHealth,
    'incident:updated': loadHealth,
    'monitoring:check': loadHealth,
    'monitoring:recovered': loadHealth,
  });

  if (loading) return <LoadingSpinner label="Calculating live service health..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B]">Service Health</h1>
          <p className="text-sm text-[#71717A] mt-0.5">
            Health indicators calculated strictly from genuine monitoring checks, telemetry events, and thresholds.
          </p>
        </div>

        <button
          type="button"
          onClick={loadHealth}
          className="dp-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Recalculate
        </button>
      </div>

      <InfoTip
        title="No Misleading Green States"
        text="Targets and applications with paused monitoring or insufficient monitoring records always display Insufficient Data or Paused instead of Healthy."
      />

      <ErrorBanner message={error} onRetry={loadHealth} />

      {/* Unified Website & API Targets Health */}
      {targets.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#18181B]">
            Monitored Websites & API Endpoints ({targets.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {targets.map((target) => (
              <article
                key={target._id}
                onClick={() => navigate(`/monitoring/${target._id}`)}
                className="dp-card p-5 hover:border-[#1D4ED8] transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-[#18181B] truncate">{target.name}</h3>
                      <span className="text-[11px] font-semibold uppercase px-1.5 py-0.5 rounded border border-[#D6D3D1] bg-[#EEEAE1] text-[#18181B]">
                        {target.type}
                      </span>
                      {target.isPaused && <Badge value="Paused" />}
                    </div>
                    <p className="text-xs font-mono text-[#71717A] truncate mt-1">{target.url}</p>
                  </div>
                  <Badge value={target.healthStatus} />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-[#D6D3D1] text-xs">
                  <div>
                    <span className="text-[#71717A] block">HTTP Status</span>
                    <strong className="text-sm text-[#18181B] mt-0.5 block font-mono">
                      {target.lastStatusCode ?? '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#71717A] block">Latency</span>
                    <strong className="text-sm text-[#18181B] mt-0.5 block tabular-nums">
                      {target.lastResponseTimeMs !== null ? `${target.lastResponseTimeMs} ms` : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#71717A] block">TLS Status</span>
                    <strong className="text-sm text-[#18181B] mt-0.5 block">{target.lastSslStatus || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-[#71717A] block">Consec. Failures</span>
                    <strong className={`text-sm mt-0.5 block tabular-nums ${target.consecutiveFailures > 0 ? 'text-[#B91C1C]' : 'text-[#18181B]'}`}>
                      {target.consecutiveFailures} / {target.consecutiveFailureThreshold}
                    </strong>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Application Telemetry Health */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#18181B]">
          Connected Applications ({apps.length})
        </h2>
        {apps.length === 0 && targets.length === 0 ? (
          <section className="dp-card p-6">
            <EmptyState
              title="No monitored services yet"
              description="Add a Website/API target or register an application to track real-time health indicators."
            />
          </section>
        ) : apps.length === 0 ? (
          <section className="dp-card p-6">
            <EmptyState
              title="No connected applications registered"
              description="Register an application under Applications and ingest telemetry events to view application health."
            />
          </section>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {apps.map((app) => (
              <article
                key={app._id}
                onClick={() => navigate(`/applications/${app._id}`)}
                className="dp-card p-5 hover:border-[#1D4ED8] transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <HeartPulse className="w-4 h-4 text-[#1D4ED8]" />
                      <h3 className="text-base font-bold text-[#18181B]">{app.name}</h3>
                      <Badge value={app.environment} />
                      <Badge value={app.monitoringStatus} />
                    </div>
                    <p className="text-xs text-[#71717A] mt-1.5">{app.healthReason}</p>
                  </div>
                  <Badge value={app.healthStatus} />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-[#D6D3D1] text-xs">
                  <div>
                    <span className="text-[#71717A] block">Total Requests</span>
                    <strong className="text-sm text-[#18181B] mt-0.5 block tabular-nums">
                      {app.totalRequests.toLocaleString()}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#71717A] block">Error Rate</span>
                    <strong className={`text-sm mt-0.5 block tabular-nums ${app.errorPercentage > app.errorThreshold ? 'text-[#B91C1C]' : 'text-[#18181B]'}`}>
                      {app.errorPercentage}%
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#71717A] block">Avg Latency</span>
                    <strong className="text-sm text-[#18181B] mt-0.5 block tabular-nums">
                      {app.averageResponseTime} ms
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#71717A] block">Active Incidents</span>
                    <strong className={`text-sm mt-0.5 block tabular-nums ${app.activeIncidents > 0 ? 'text-[#B91C1C]' : 'text-[#18181B]'}`}>
                      {app.activeIncidents}
                    </strong>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-[11px] text-[#71717A]">
                  <span>Threshold: {app.errorThreshold}%</span>
                  <span>Last event: {formatRelativeTime(app.lastEventReceived)}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
