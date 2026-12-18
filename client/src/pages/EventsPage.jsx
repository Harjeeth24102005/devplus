import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Filter, Search, X } from 'lucide-react';
import api from '../services/api';
import { useSocket } from '../hooks/useSocket';
import Badge from '../components/common/Badge';
import InfoTip from '../components/common/InfoTooltip';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatDateTime, shortId } from '../services/formatters';

export default function EventsPage() {
  const [applications, setApplications] = useState([]);
  const [events, setEvents] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedEvent, setSelectedEvent] = useState(null);

  const [filters, setFilters] = useState({
    search: '',
    applicationId: '',
    eventType: '',
    statusGroup: '',
    from: '',
    sortBy: 'timestamp',
    sortOrder: 'desc',
  });

  const loadEvents = useCallback(async (page = 1, activeFilters = filters) => {
    setLoading(true);
    try {
      const params = {
        page,
        limit: 15,
        sortBy: activeFilters.sortBy,
        sortOrder: activeFilters.sortOrder,
      };
      if (activeFilters.search.trim()) params.search = activeFilters.search.trim();
      if (activeFilters.applicationId) params.applicationId = activeFilters.applicationId;
      if (activeFilters.eventType) params.eventType = activeFilters.eventType;
      if (activeFilters.statusGroup) params.statusGroup = activeFilters.statusGroup;
      if (activeFilters.from) params.from = activeFilters.from;

      const { data } = await api.get('/events', { params });
      const list = Array.isArray(data.data) ? data.data : (data.data?.items || []);
      const pg = data.pagination || data.data?.pagination || { page: 1, limit: 15, total: list.length, pages: 1 };
      setEvents(list);
      setPagination(pg);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to fetch monitoring events');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    api.get('/applications').then(({ data }) => setApplications(data.data || [])).catch(() => {});
    loadEvents(1, filters);
  }, []);

  useSocket({
    'events:new': () => loadEvents(pagination.page, filters),
    'event:created': () => loadEvents(pagination.page, filters),
    'monitoring:check': () => loadEvents(pagination.page, filters),
  });

  const handleApply = (e) => {
    e.preventDefault();
    loadEvents(1, filters);
  };

  const handleReset = () => {
    const clean = {
      search: '',
      applicationId: '',
      eventType: '',
      statusGroup: '',
      from: '',
      sortBy: 'timestamp',
      sortOrder: 'desc',
    };
    setFilters(clean);
    loadEvents(1, clean);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#18181B]">Event Monitoring</h1>
        <p className="text-sm text-[#71717A] mt-0.5">
          Search, filter, and inspect HTTP request and error events ingested from your connected applications.
        </p>
      </div>

      <InfoTip
        title="About Events"
        text="Events are live monitoring records sent by your connected applications via POST /api/events. Optional traceId values group related requests in Request Traces."
      />

      <ErrorBanner message={error} onRetry={() => loadEvents(pagination.page)} />

      <section className="dp-card p-4">
        <form onSubmit={handleApply} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search endpoint, error message, trace ID, or Event ID..."
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              className="dp-input w-full pl-9 pr-3 py-2 text-xs"
            />
          </div>

          <select
            aria-label="Filter by application"
            value={filters.applicationId}
            onChange={(e) => setFilters({ ...filters, applicationId: e.target.value })}
            className="dp-input px-3 py-2 text-xs"
          >
            <option value="">All Applications</option>
            {applications.map((app) => (
              <option key={app._id} value={app._id}>{app.name}</option>
            ))}
          </select>

          <select
            aria-label="Filter by event type"
            value={filters.eventType}
            onChange={(e) => setFilters({ ...filters, eventType: e.target.value })}
            className="dp-input px-3 py-2 text-xs"
          >
            <option value="">All Event Types</option>
            <option value="success">Success</option>
            <option value="error">Error</option>
            <option value="slow_request">Slow Request</option>
            <option value="slow">Slow</option>
            <option value="warning">Warning</option>
          </select>

          <select
            aria-label="Filter by HTTP status"
            value={filters.statusGroup}
            onChange={(e) => setFilters({ ...filters, statusGroup: e.target.value })}
            className="dp-input px-3 py-2 text-xs"
          >
            <option value="">All HTTP Statuses</option>
            <option value="2xx">2xx Success</option>
            <option value="3xx">3xx Redirect</option>
            <option value="4xx">4xx Client Error</option>
            <option value="5xx">5xx Server Error</option>
          </select>

          <input
            type="date"
            aria-label="From date"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
            className="dp-input px-3 py-2 text-xs"
          />

          <select
            aria-label="Sort events"
            value={`${filters.sortBy}:${filters.sortOrder}`}
            onChange={(e) => {
              const [sortBy, sortOrder] = e.target.value.split(':');
              setFilters({ ...filters, sortBy, sortOrder });
            }}
            className="dp-input px-3 py-2 text-xs"
          >
            <option value="timestamp:desc">Newest first</option>
            <option value="timestamp:asc">Oldest first</option>
            <option value="responseTime:desc">Slowest first</option>
            <option value="statusCode:desc">Highest status code</option>
          </select>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="dp-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs"
            >
              <Filter className="w-3.5 h-3.5" />
              Apply
            </button>
            <button type="button" onClick={handleReset} className="dp-btn-secondary px-3 py-2 text-xs">
              Reset
            </button>
          </div>
        </form>
      </section>

      <section className="dp-card overflow-hidden">
        {loading ? (
          <LoadingSpinner label="Querying events..." />
        ) : events.length === 0 ? (
          <EmptyState
            title="No matching events"
            description="Adjust your search filters or send real events from your application backend using POST /api/events."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#D6D3D1] bg-[#EEEAE1] text-[11px] uppercase tracking-wider text-[#71717A]">
                  <th className="py-3 px-4">Event ID</th>
                  <th className="py-3 px-4">Application</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Endpoint</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Latency</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3D1]">
                {events.map((ev) => (
                  <tr
                    key={ev._id}
                    onClick={() => setSelectedEvent(ev)}
                    className="hover:bg-[#EEEAE1]/60 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-[#1D4ED8] whitespace-nowrap">{shortId(ev._id)}</td>
                    <td className="py-3 px-4 font-medium text-[#18181B] whitespace-nowrap">
                      {ev.application?.name || 'Unknown'}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#1D4ED8]">{ev.method || 'GET'}</td>
                    <td className="py-3 px-4 font-mono text-[#18181B]">{ev.endpoint}</td>
                    <td className="py-3 px-4"><Badge value={ev.eventType} /></td>
                    <td
                      className={`py-3 px-4 font-mono font-bold tabular-nums ${
                        ev.statusCode >= 500
                          ? 'text-[#B91C1C]'
                          : ev.statusCode >= 400
                            ? 'text-[#B45309]'
                            : 'text-[#15803D]'
                      }`}
                    >
                      {ev.statusCode}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-[#71717A] tabular-nums">{ev.responseTime} ms</td>
                    <td className="py-3 px-4 whitespace-nowrap text-[#71717A]">{formatDateTime(ev.timestamp || ev.createdAt)}</td>
                    <td className="py-3 px-4 text-[#71717A] max-w-[220px] truncate">{ev.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between px-4 py-3 border-t border-[#D6D3D1] text-xs text-[#71717A]">
          <span>
            Showing page <strong className="text-[#18181B]">{pagination.page}</strong> of{' '}
            <strong className="text-[#18181B]">{pagination.pages}</strong> ({pagination.total} total events)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => loadEvents(pagination.page - 1)}
              className="dp-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.pages}
              onClick={() => loadEvents(pagination.page + 1)}
              className="dp-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4">
          <div className="dp-card w-full max-w-xl p-6 shadow-md">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <span className="text-[11px] font-mono text-[#1D4ED8]">EVENT ID: {selectedEvent._id}</span>
                <h2 className="text-lg font-bold text-[#18181B] mt-1">
                  {selectedEvent.method} {selectedEvent.endpoint}
                </h2>
              </div>
              <button type="button" onClick={() => setSelectedEvent(null)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs mb-4">
              <div className="dp-card-subtle p-3">
                <span className="text-[#71717A] block">Application</span>
                <strong className="text-[#18181B] mt-1 block">{selectedEvent.application?.name}</strong>
              </div>
              <div className="dp-card-subtle p-3">
                <span className="text-[#71717A] block">Event Type</span>
                <div className="mt-1"><Badge value={selectedEvent.eventType} /></div>
              </div>
              <div className="dp-card-subtle p-3">
                <span className="text-[#71717A] block">Status Code</span>
                <strong className="text-[#18181B] font-mono mt-1 block">{selectedEvent.statusCode}</strong>
              </div>
              <div className="dp-card-subtle p-3">
                <span className="text-[#71717A] block">Response Time</span>
                <strong className="text-[#18181B] mt-1 block tabular-nums">{selectedEvent.responseTime} ms</strong>
              </div>
              <div className="dp-card-subtle p-3">
                <span className="text-[#71717A] block">Environment</span>
                <div className="mt-1"><Badge value={selectedEvent.environment} /></div>
              </div>
              <div className="dp-card-subtle p-3">
                <span className="text-[#71717A] block">Trace ID</span>
                <strong className="text-[#18181B] font-mono mt-1 block truncate">
                  {selectedEvent.traceId || 'None'}
                </strong>
              </div>
            </div>

            <div className="rounded-md border border-[#D6D3D1] bg-[#EEEAE1]/60 p-3.5 text-xs space-y-1.5">
              <span className="text-[#71717A] font-semibold uppercase tracking-wider block">Event Message</span>
              <p className="text-[#18181B] leading-relaxed">{selectedEvent.message}</p>
              <p className="text-[#71717A] text-[11px] pt-1">
                Recorded at {formatDateTime(selectedEvent.timestamp || selectedEvent.createdAt)}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
