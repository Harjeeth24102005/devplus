import { useCallback, useEffect, useState } from 'react';
import { ListTree, Search } from 'lucide-react';
import api from '../services/api';
import Badge from '../components/common/Badge';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatDateTime } from '../services/formatters';

export default function TracesPage() {
  const [traces, setTraces] = useState([]);
  const [apps, setApps] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [applicationId, setApplicationId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTraces = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (applicationId) params.applicationId = applicationId;
      const { data } = await api.get('/traces', { params });
      const items = data.data?.items || [];
      setTraces(items);
      if (items.length > 0 && !selected) setSelected(items[0]);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load request traces');
    } finally {
      setLoading(false);
    }
  }, [search, applicationId]);

  useEffect(() => {
    api.get('/applications').then(({ data }) => setApps(data.data || [])).catch(() => {});
    loadTraces();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#18181B]">Request Tracing</h1>
        <p className="text-sm text-[#71717A] mt-0.5">
          Correlate multi-step backend requests when applications include a <code>traceId</code> in <code>POST /api/events</code>.
        </p>
      </div>

      <InfoTip
        title="Real Trace Ingestion Only"
        text="Trace timelines appear only when your connected applications submit events containing a traceId string."
      />

      <ErrorBanner message={error} onRetry={loadTraces} />

      <section className="dp-card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Trace ID or endpoint..."
            className="dp-input w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={applicationId}
          onChange={(e) => setApplicationId(e.target.value)}
          className="dp-input px-3 py-2 text-xs"
        >
          <option value="">All Applications</option>
          {apps.map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}
        </select>
        <button type="button" onClick={loadTraces} className="dp-btn-primary px-4 py-2 text-xs">
          Search Traces
        </button>
      </section>

      {loading ? (
        <LoadingSpinner label="Loading trace timelines..." />
      ) : traces.length === 0 ? (
        <section className="dp-card p-6">
          <EmptyState
            title="No request traces recorded yet"
            description="Pass a shared traceId string (for example 'tr_req_101') when sending POST /api/events to visualize request sequences here."
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 dp-card divide-y divide-[#D6D3D1] overflow-hidden h-fit">
            {traces.map((tr) => (
              <button
                key={tr._id}
                type="button"
                onClick={() => setSelected(tr)}
                className={`w-full text-left p-4 transition-colors ${
                  selected?._id === tr._id ? 'bg-[#EEEAE1]' : 'hover:bg-[#EEEAE1]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#1D4ED8] truncate">{tr.traceId}</span>
                  <Badge value={tr.hasErrors ? 'Critical' : 'Healthy'} />
                </div>
                <p className="text-xs font-medium text-[#18181B] mt-1 truncate">
                  {tr.applicationId?.name || 'Application'} · {tr.rootEndpoint}
                </p>
                <p className="text-[11px] text-[#71717A] mt-0.5 tabular-nums">
                  {tr.spans?.length || 0} span(s) · {tr.totalDurationMs} ms total · {formatDateTime(tr.updatedAt)}
                </p>
              </button>
            ))}
          </section>

          <section className="lg:col-span-7 dp-card p-5 space-y-4">
            {selected ? (
              <>
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#D6D3D1]">
                  <div>
                    <span className="text-[11px] font-mono text-[#1D4ED8]">TRACE ID: {selected.traceId}</span>
                    <h2 className="text-base font-bold text-[#18181B] mt-0.5 flex items-center gap-2">
                      <ListTree className="w-4 h-4 text-[#1D4ED8]" />
                      Request Sequence ({selected.spans?.length || 0} spans)
                    </h2>
                  </div>
                  <span className="text-xs font-mono font-bold text-[#18181B] tabular-nums">
                    Total: {selected.totalDurationMs} ms
                  </span>
                </div>

                <div className="space-y-3">
                  {(selected.spans || []).map((span, idx) => (
                    <div key={idx} className="rounded border border-[#D6D3D1] p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#18181B]">
                          #{idx + 1} · {span.method} {span.endpoint}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className={`font-mono font-bold ${span.statusCode >= 400 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                            HTTP {span.statusCode}
                          </span>
                          <span className="text-[#71717A] tabular-nums">{span.responseTime} ms</span>
                        </div>
                      </div>
                      {span.errorMessage && (
                        <p className={span.statusCode >= 400 ? 'text-[#B91C1C]' : 'text-[#71717A]'}>
                          {span.errorMessage}
                        </p>
                      )}
                      <p className="text-[10px] text-[#71717A]">{formatDateTime(span.timestamp)}</p>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
