import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  GitCompare,
  Globe,
  Printer,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { STATUS_CONFIG, VERDICT_CONFIG, SECTION_ORDER, SEVERITY_RANK } from '../services/statusModel';
import ConfirmModal from '../components/common/ConfirmModal';
import FixSnippetsModal from '../components/scanner/FixSnippetsModal';
import Badge from '../components/common/Badge';
import { EmptyState, ErrorBanner, LoadingSpinner } from '../components/common/StateViews';
import { formatDateTime, formatRelativeTime } from '../services/formatters';

const PROGRESS_STEPS = [
  { id: 'dns', label: 'DNS' },
  { id: 'connecting', label: 'Connecting' },
  { id: 'certificate', label: 'Certificate' },
  { id: 'headers', label: 'Headers' },
  { id: 'html', label: 'HTML' },
  { id: 'crawl', label: 'Crawl' },
];

function StatusPill({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.NOT_VERIFIED;
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${cfg.badgeClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

function normalizeDisplayUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function validateClientUrl(raw) {
  const normalized = normalizeDisplayUrl(raw);
  if (!normalized) return 'Please enter a website URL (for example, example.com).';
  try {
    const u = new URL(normalized);
    if (!['http:', 'https:'].includes(u.protocol)) return 'Only HTTP and HTTPS URLs are allowed.';
    if (!u.hostname || (!u.hostname.includes('.') && u.hostname !== 'localhost')) {
      return 'Please enter a valid domain name (for example, example.com).';
    }
    return '';
  } catch {
    return 'Please enter a valid website URL (for example, example.com).';
  }
}

function CheckCard({ check, onShowFix }) {
  const [techOpen, setTechOpen] = useState(false);
  const [reproOpen, setReproOpen] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const hasFix = (check.status === 'ISSUE' || check.status === 'WARNING') && (check.fix || check.fixSnippets);

  const handleCopyCommand = async () => {
    if (!check.reproduceCommand) return;
    try {
      await navigator.clipboard.writeText(check.reproduceCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] p-4 space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <StatusPill status={check.status} />
            <h4 className="text-sm font-bold text-[#18181B]">{check.title}</h4>
            <span className="text-[11px] text-[#52525B] uppercase tracking-wide border border-[#D6D3D1] rounded px-1.5 py-0.5 bg-[#F5F2EB]">
              {check.severity}
            </span>
          </div>
          <p className="text-xs text-[#3F3F46] leading-relaxed">{check.plainExplanation}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {hasFix && (
            <button
              type="button"
              onClick={() => onShowFix(check)}
              className="inline-flex items-center gap-1 rounded border border-[#1D4ED8] bg-[#1D4ED8]/10 px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8]/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
              Show me how to fix
            </button>
          )}
        </div>
      </div>

      {check.whyItMatters && (
        <p className="text-xs text-[#52525B]">
          <strong className="text-[#18181B]">Why it matters: </strong>
          {check.whyItMatters}
        </p>
      )}
      {check.fix && (
        <p className="text-xs text-[#1E40AF]">
          <strong className="text-[#18181B]">How to fix: </strong>
          {check.fix}
        </p>
      )}

      <div className="flex items-center gap-3 pt-1 flex-wrap">
        <button
          type="button"
          aria-expanded={techOpen}
          onClick={() => setTechOpen((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#3F3F46] hover:text-[#1D4ED8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded px-1 py-0.5"
        >
          {techOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          Technical details
        </button>

        {check.reproduceCommand && (
          <button
            type="button"
            aria-expanded={reproOpen}
            onClick={() => setReproOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#3F3F46] hover:text-[#1D4ED8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded px-1 py-0.5"
          >
            <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
            Reproduce yourself
          </button>
        )}
      </div>

      {techOpen && (
        <div className="rounded border border-[#D6D3D1] bg-[#F5F2EB] p-3 text-xs space-y-1.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <span className="text-[#52525B]">Observed: </span>
              <span className="font-mono text-[#18181B] break-all">{check.observed || '—'}</span>
            </div>
            <div>
              <span className="text-[#52525B]">Expected: </span>
              <span className="text-[#18181B]">{check.expected || '—'}</span>
            </div>
          </div>
          <p className="text-[#3F3F46] break-all">
            <strong className="text-[#18181B]">Evidence: </strong>
            {check.evidence}
          </p>
          <p className="text-[11px] text-[#52525B]">
            Method: <strong className="text-[#18181B]">{check.method || 'parsed'}</strong> · Target:{' '}
            <span className="font-mono">{check.target}</span> · Checked:{' '}
            {check.checkedAt ? formatDateTime(check.checkedAt) : '—'}
          </p>
          {check.rawHeaders?.length > 0 && (
            <div className="pt-1">
              <span className="text-[11px] font-semibold text-[#18181B] block">Raw response headers:</span>
              <pre className="mt-1 rounded border border-[#D6D3D1] bg-[#FFFFFF] p-2 font-mono text-[11px] text-[#18181B] overflow-x-auto whitespace-pre-wrap">
                {check.rawHeaders.join('\n')}
              </pre>
            </div>
          )}
        </div>
      )}

      {reproOpen && check.reproduceCommand && (
        <div className="rounded border border-[#D6D3D1] bg-[#18181B] p-3 text-xs text-[#F5F2EB] font-mono flex items-center justify-between gap-2">
          <code className="break-all">{check.reproduceCommand}</code>
          <button
            type="button"
            onClick={handleCopyCommand}
            aria-label="Copy curl command"
            className="shrink-0 inline-flex items-center gap-1 rounded border border-[#52525B] bg-[#27272A] px-2 py-1 text-[11px] font-sans text-white hover:bg-[#3F3F46] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
          >
            {copiedCmd ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedCmd ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
    </div>
  );
}

function CollapsibleSection({ title, checks, defaultOpen, children, onShowFix }) {
  const [open, setOpen] = useState(defaultOpen);
  const issueCount = checks.filter((c) => c.status === 'ISSUE').length;
  const warningCount = checks.filter((c) => c.status === 'WARNING').length;
  const notVerCount = checks.filter((c) => c.status === 'NOT_VERIFIED').length;

  useEffect(() => {
    setOpen(defaultOpen);
  }, [defaultOpen]);

  return (
    <section className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 bg-[#F5F2EB] hover:bg-[#EEEAE1] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D4ED8]"
      >
        <div className="flex items-center gap-2.5 flex-wrap">
          <h3 className="text-sm font-bold text-[#18181B]">{title}</h3>
          <span className="text-xs text-[#52525B]">({checks.length} checks)</span>
          {issueCount > 0 && <Badge value="ISSUE" className="text-[11px]" />}
          {warningCount > 0 && <Badge value="WARNING" className="text-[11px]" />}
          {notVerCount > 0 && <Badge value="NOT_VERIFIED" className="text-[11px]" />}
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-[#3F3F46] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#3F3F46] shrink-0" />
        )}
      </button>

      {open && (
        <div className="p-4 space-y-3 border-t border-[#D6D3D1]">
          {children}
          {checks.map((chk) => (
            <CheckCard key={chk.id} check={chk} onShowFix={onShowFix} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function WebsiteScannerPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [urlInput, setUrlInput] = useState(searchParams.get('url') || '');
  const [urlInlineError, setUrlInlineError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [activeScan, setActiveScan] = useState(null);
  const [fixModalCheck, setFixModalCheck] = useState(null);
  const [showDiff, setShowDiff] = useState(false);

  const [history, setHistory] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const sseRef = useRef(null);
  const pollRef = useRef(null);

  const stopLiveListeners = useCallback(() => {
    if (sseRef.current) {
      sseRef.current.close();
      sseRef.current = null;
    }
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLiveListeners(), [stopLiveListeners]);

  const loadHistory = useCallback(async (page = 1, q = '') => {
    setLoadingHistory(true);
    try {
      const params = { page, limit: 10 };
      if (q.trim()) params.search = q.trim();
      const { data } = await api.get('/scans', { params });
      const items = data.data || [];
      setHistory(items);
      setPagination(data.pagination || { page: 1, pages: 1, total: items.length });
      if (!activeScan && items.length > 0 && !searchParams.get('url') && !searchParams.get('scanId')) {
        setActiveScan(items[0]);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load scan history');
    } finally {
      setLoadingHistory(false);
    }
  }, [activeScan, searchParams]);

  const watchScanUntilDone = useCallback((scanId) => {
    stopLiveListeners();
    setScanning(true);

    const finalizeScan = (doc) => {
      stopLiveListeners();
      setScanning(false);
      setProgress(null);
      setActiveScan(doc);
      loadHistory(1, search);
    };

    const startPollingFallback = () => {
      if (pollRef.current) return;
      pollRef.current = setInterval(async () => {
        try {
          const { data } = await api.get(`/scans/${scanId}`);
          const doc = data.data;
          if (!doc) return;
          if (doc.progress) setProgress(doc.progress);
          if (doc.status === 'done' || doc.status === 'failed') {
            if (doc.status === 'failed') {
              setError(doc.errorMessage || 'Website scan failed');
            }
            finalizeScan(doc);
          }
        } catch {
          stopLiveListeners();
          setScanning(false);
        }
      }, 600);
    };

    const token = localStorage.getItem('devpulse_token');
    if (typeof EventSource !== 'undefined' && token) {
      try {
        const baseUrl = api.defaults.baseURL || '/api';
        const es = new EventSource(`${baseUrl}/scans/${scanId}/events?token=${encodeURIComponent(token)}`);
        sseRef.current = es;
        es.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data);
            if (payload.type === 'progress' && payload.progress) {
              setProgress(payload.progress);
            } else if (payload.type === 'done' && payload.data) {
              toast.success('Website scan completed');
              finalizeScan(payload.data);
            } else if (payload.type === 'failed') {
              setError(payload.message || 'Scan failed');
              finalizeScan(payload.data || null);
            }
          } catch {
            // Ignore unparseable SSE ping
          }
        };
        es.onerror = () => {
          es.close();
          sseRef.current = null;
          startPollingFallback();
        };
        return;
      } catch {
        // Fallback to polling below
      }
    }

    startPollingFallback();
  }, [loadHistory, search, stopLiveListeners, toast]);

  const runScanForUrl = useCallback(async (targetRaw) => {
    const inlineErr = validateClientUrl(targetRaw);
    setUrlInlineError(inlineErr);
    if (inlineErr) return;

    const cleanUrl = normalizeDisplayUrl(targetRaw);
    setUrlInput(cleanUrl);
    setScanning(true);
    setError('');
    setProgress({ stage: 'dns', message: 'Submitting website check...', percent: 5 });

    try {
      const { data } = await api.post('/scans', { url: cleanUrl, maxPages: 25 });
      const returnedDoc = data.data;
      const scanId = data.scanId || returnedDoc?._id;

      // Support synchronous completed mock responses seamlessly (as well as async queued docs)
      if (!returnedDoc?.status || returnedDoc.status === 'done') {
        setActiveScan(returnedDoc);
        setScanning(false);
        setProgress(null);
        toast.success('Website scan completed');
        await loadHistory(1, search);
      } else if (scanId) {
        watchScanUntilDone(scanId);
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Unable to scan website URL';
      setError(msg);
      toast.error(msg);
      setScanning(false);
      setProgress(null);
    }
  }, [loadHistory, search, toast, watchScanUntilDone]);

  useEffect(() => {
    const scanIdParam = searchParams.get('scanId');
    const urlParam = searchParams.get('url');
    if (scanIdParam) {
      api.get(`/scans/${scanIdParam}`).then(({ data }) => {
        if (data.data) setActiveScan(data.data);
      }).catch(() => {});
      loadHistory(1, '');
    } else if (urlParam) {
      setSearchParams({}, { replace: true });
      runScanForUrl(urlParam);
    } else {
      loadHistory(1, '');
    }
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    runScanForUrl(urlInput);
  };

  const handleRetryScan = async () => {
    if (!activeScan?._id) return;
    setError('');
    setScanning(true);
    setProgress({ stage: 'dns', message: 'Retrying failed checks...', percent: 10 });
    try {
      const { data } = await api.post(`/scans/${activeScan._id}/retry`);
      const scanId = data.scanId || data.data?._id;
      if (data.data?.status === 'done') {
        setActiveScan(data.data);
        setScanning(false);
        setProgress(null);
      } else if (scanId) {
        watchScanUntilDone(scanId);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Retry failed');
      setScanning(false);
      setProgress(null);
    }
  };

  const handleCopyReportLink = async () => {
    if (!activeScan?._id) return;
    const shareUrl = `${window.location.origin}/scanner?scanId=${activeScan._id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Report link copied');
    } catch {
      toast.error('Unable to copy link');
    }
  };

  const handleExport = async (format) => {
    if (!activeScan?._id) return;
    try {
      const res = await api.get(`/scans/${activeScan._id}/export`, {
        params: { format },
        responseType: 'blob',
      });
      const blobUrl = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = blobUrl;
      const ext = format === 'pdf' ? 'pdf' : format === 'md' ? 'md' : 'json';
      a.download = `devpulse-scan-${activeScan._id}.${ext}`;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      toast.error('Export failed');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/scans/${deleteTarget._id}`);
      toast.success('Scan report deleted');
      if (activeScan?._id === deleteTarget._id) setActiveScan(null);
      setDeleteTarget(null);
      await loadHistory(pagination.page, search);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to delete scan report');
    } finally {
      setDeleting(false);
    }
  };

  const report = activeScan?.report || null;
  const validation = activeScan?.validation || { ok: true, errors: [] };
  const checks = report?.checks || [];
  const summary = report?.summary || null;

  const groupedChecks = useMemo(() => {
    const map = {};
    for (const sec of SECTION_ORDER) map[sec] = [];
    for (const chk of checks) {
      const key = SECTION_ORDER.includes(chk.category) ? chk.category : 'SEO and HTML';
      map[key].push(chk);
    }
    return map;
  }, [checks]);

  const fixFirstItems = useMemo(() => (
    checks
      .filter((c) => c.status === 'ISSUE' || c.status === 'WARNING')
      .sort((a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9))
      .slice(0, 3)
  ), [checks]);

  const notVerifiedItems = useMemo(
    () => checks.filter((c) => c.status === 'NOT_VERIFIED'),
    [checks],
  );

  // Previous scan for the exact same URL for "Compare with previous scan" diff
  const previousScanForUrl = useMemo(() => {
    if (!activeScan) return null;
    const currentUrl = activeScan.url || activeScan.websiteUrl;
    return history.find(
      (item) => item._id !== activeScan._id && (item.url || item.websiteUrl) === currentUrl && item.report?.checks,
    ) || null;
  }, [activeScan, history]);

  const diffResult = useMemo(() => {
    if (!report?.checks || !previousScanForUrl?.report?.checks) return null;
    const prevMap = new Map(previousScanForUrl.report.checks.map((c) => [c.id, c]));
    const newIssues = [];
    const fixedIssues = [];
    const unchanged = [];

    for (const cur of report.checks) {
      const prev = prevMap.get(cur.id);
      const curBad = cur.status === 'ISSUE' || cur.status === 'WARNING';
      const prevBad = prev && (prev.status === 'ISSUE' || prev.status === 'WARNING');
      if (curBad && !prevBad) newIssues.push(cur);
      else if (!curBad && prevBad) fixedIssues.push(cur);
      else unchanged.push(cur);
    }
    return { newIssues, fixedIssues, unchanged, previousDate: previousScanForUrl.createdAt || previousScanForUrl.startedAt };
  }, [previousScanForUrl, report]);

  const verdictInfo = report ? VERDICT_CONFIG[report.verdict] || VERDICT_CONFIG['Needs attention'] : null;
  const VerdictIcon = verdictInfo?.Icon;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#18181B]">Website Checker</h1>
        <p className="text-sm text-[#52525B] mt-1 max-w-3xl leading-relaxed">
          Check any public website URL for reachability, speed, TLS certificate security, security headers, HTML basics, and broken links — explained in plain language.
        </p>
      </div>

      {/* URL Input Card */}
      <section className="dp-card p-5 sm:p-6">
        <form onSubmit={handleSubmit} noValidate className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1 min-w-0">
            <label htmlFor="scanner-url" className="block text-xs font-semibold uppercase tracking-wider text-[#52525B] mb-1.5">
              Website URL
            </label>
            <div className="relative">
              <Globe className="w-4 h-4 text-[#52525B] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="scanner-url"
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (urlInlineError) setUrlInlineError('');
                }}
                placeholder="example.com or https://www.example.com"
                className="dp-input w-full pl-10 pr-4 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                aria-invalid={Boolean(urlInlineError)}
                aria-describedby={urlInlineError ? 'scanner-url-error' : undefined}
              />
            </div>
            {urlInlineError && (
              <p id="scanner-url-error" className="text-xs text-[#991B1B] mt-1.5 font-medium" role="alert">
                {urlInlineError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={scanning}
            className="dp-btn-primary inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            {scanning ? 'Checking...' : 'Scan Website'}
          </button>
        </form>
      </section>

      <ErrorBanner message={error} />

      {/* Live Scan Progress Tracker */}
      {scanning && (
        <section className="dp-card p-5 space-y-3" aria-live="polite">
          <div className="flex items-center justify-between text-xs font-semibold text-[#18181B]">
            <span>{progress?.message || 'Running website check...'}</span>
            <span>{progress?.percent ?? 15}%</span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {PROGRESS_STEPS.map((step, i) => {
              const curIdx = PROGRESS_STEPS.findIndex((s) => s.id === progress?.stage);
              const done = curIdx > i;
              const active = curIdx === i;
              return (
                <div
                  key={step.id}
                  className={`rounded border px-2 py-1.5 text-center text-[11px] font-semibold ${
                    done
                      ? 'border-[#15803D]/40 bg-[#15803D]/10 text-[#14532D]'
                      : active
                        ? 'border-[#1D4ED8] bg-[#1D4ED8]/10 text-[#1D4ED8]'
                        : 'border-[#D6D3D1] bg-[#F5F2EB] text-[#52525B]'
                  }`}
                >
                  {step.label}
                </div>
              );
            })}
          </div>
          <LoadingSpinner label="Inspecting live response..." />
        </section>
      )}

      {/* Report Self-Check Failed Banner (never hidden) */}
      {!scanning && activeScan && validation && validation.ok === false && (
        <div
          role="alert"
          className="rounded-md border border-[#B91C1C] bg-[#B91C1C]/10 p-4 text-xs text-[#991B1B] space-y-1.5"
        >
          <p className="font-bold flex items-center gap-2 text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Report self-check failed
          </p>
          <ul className="list-disc pl-5 space-y-0.5">
            {(validation.errors || []).map((errMsg, idx) => (
              <li key={idx}>{errMsg}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Full Progressive-Disclosure Report (v2 schema) */}
      {!scanning && activeScan && report && (
        <article className="dp-card p-5 sm:p-6 space-y-6 print:border-none print:shadow-none">
          {/* 1. Top Bar: URL, Scan Time, Actions, Verdict, Summary Buckets */}
          <div className="space-y-4 pb-5 border-b border-[#D6D3D1]">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">Scan Report</span>
                  <span className="text-[11px] font-mono text-[#52525B]">v{report.scannerVersion || '2.0.0'}</span>
                  {report.spa && (
                    <span className="text-[11px] font-medium rounded border border-[#1D4ED8]/30 bg-[#1D4ED8]/10 px-2 py-0.5 text-[#1E40AF]">
                      SPA ({report.renderMethod || 'parsed HTML'})
                    </span>
                  )}
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-[#18181B] mt-1 break-all flex items-center gap-2">
                  {report.url}
                  <a
                    href={report.finalUrl || report.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open checked website"
                    className="text-[#52525B] hover:text-[#1D4ED8] shrink-0"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </h2>
                <p className="text-xs text-[#52525B] mt-1">
                  Checked {formatDateTime(report.checkedAt || activeScan.createdAt)}
                  {report.finalUrl && report.finalUrl !== report.url ? ` · Final URL: ${report.finalUrl}` : ''}
                </p>
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-2 flex-wrap print:hidden">
                <button
                  type="button"
                  onClick={() => runScanForUrl(report.url)}
                  className="inline-flex items-center gap-1.5 rounded border border-[#D6D3D1] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#EEEAE1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Re-scan
                </button>
                <button
                  type="button"
                  onClick={handleCopyReportLink}
                  className="inline-flex items-center gap-1.5 rounded border border-[#D6D3D1] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#EEEAE1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copy report link
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('pdf')}
                  className="inline-flex items-center gap-1.5 rounded border border-[#1D4ED8] bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Export as PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('json')}
                  className="inline-flex items-center gap-1.5 rounded border border-[#D6D3D1] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#EEEAE1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  JSON
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('md')}
                  className="inline-flex items-center gap-1.5 rounded border border-[#D6D3D1] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#EEEAE1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Markdown
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded border border-[#D6D3D1] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#EEEAE1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  Print / PDF
                </button>
                {previousScanForUrl && (
                  <button
                    type="button"
                    onClick={() => setShowDiff((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded border border-[#1D4ED8] bg-[#1D4ED8]/10 px-2.5 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8]/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                  >
                    <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                    Compare with previous scan
                  </button>
                )}
              </div>
            </div>

            {/* Verdict Banner */}
            {verdictInfo && (
              <div className={`rounded-md border p-4 space-y-3 ${verdictInfo.bannerClass}`}>
                <div className="flex items-start gap-2.5">
                  <VerdictIcon className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="text-base font-bold">{report.verdict}</h3>
                    <p className="text-xs mt-0.5 leading-relaxed">{report.verdictSentence}</p>
                  </div>
                </div>

                {/* All Summary Buckets (always sum to total) */}
                {summary && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-2 border-t border-current/15 text-xs tabular-nums">
                    <div className="rounded bg-[#FFFFFF]/80 px-2.5 py-1.5 text-[#18181B]">
                      <span className="text-[11px] text-[#52525B] block">Total checks</span>
                      <strong>{summary.total}</strong>
                    </div>
                    <div className="rounded bg-[#FFFFFF]/80 px-2.5 py-1.5 text-[#991B1B]">
                      <span className="text-[11px] text-[#52525B] block">Issues</span>
                      <strong>{summary.issues}</strong>
                    </div>
                    <div className="rounded bg-[#FFFFFF]/80 px-2.5 py-1.5 text-[#92400E]">
                      <span className="text-[11px] text-[#52525B] block">Warnings</span>
                      <strong>{summary.warnings}</strong>
                    </div>
                    <div className="rounded bg-[#FFFFFF]/80 px-2.5 py-1.5 text-[#1E40AF]">
                      <span className="text-[11px] text-[#52525B] block">Info</span>
                      <strong>{summary.info}</strong>
                    </div>
                    <div className="rounded bg-[#FFFFFF]/80 px-2.5 py-1.5 text-[#14532D]">
                      <span className="text-[11px] text-[#52525B] block">Passed</span>
                      <strong>{summary.passed}</strong>
                    </div>
                    <div className="rounded bg-[#FFFFFF]/80 px-2.5 py-1.5 text-[#3F3F46]">
                      <span className="text-[11px] text-[#52525B] block">Not applicable</span>
                      <strong>{summary.notApplicable}</strong>
                    </div>
                    <div className="rounded bg-[#FFFFFF]/80 px-2.5 py-1.5 text-[#78350F]">
                      <span className="text-[11px] text-[#52525B] block">Not verified</span>
                      <strong>{summary.notVerified}</strong>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Scan Comparison Diff Panel */}
          {showDiff && diffResult && (
            <section className="rounded-md border border-[#1D4ED8]/40 bg-[#F5F2EB] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#18181B]">
                  Comparison vs previous scan ({formatRelativeTime(diffResult.previousDate)})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowDiff(false)}
                  className="text-xs text-[#1D4ED8] hover:underline"
                >
                  Hide diff
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded border border-[#B91C1C]/35 bg-[#FFFFFF] p-3">
                  <strong className="text-[#991B1B] block mb-1">New issues ({diffResult.newIssues.length})</strong>
                  {diffResult.newIssues.length === 0 ? (
                    <span className="text-[#52525B]">None</span>
                  ) : (
                    <ul className="space-y-1 text-[#18181B]">
                      {diffResult.newIssues.map((c) => <li key={c.id}>{c.title}</li>)}
                    </ul>
                  )}
                </div>
                <div className="rounded border border-[#15803D]/35 bg-[#FFFFFF] p-3">
                  <strong className="text-[#14532D] block mb-1">Fixed issues ({diffResult.fixedIssues.length})</strong>
                  {diffResult.fixedIssues.length === 0 ? (
                    <span className="text-[#52525B]">None</span>
                  ) : (
                    <ul className="space-y-1 text-[#18181B]">
                      {diffResult.fixedIssues.map((c) => <li key={c.id}>{c.title}</li>)}
                    </ul>
                  )}
                </div>
                <div className="rounded border border-[#D6D3D1] bg-[#FFFFFF] p-3">
                  <strong className="text-[#18181B] block mb-1">Unchanged ({diffResult.unchanged.length})</strong>
                  <span className="text-[#52525B]">{diffResult.unchanged.length} check(s) kept the same status.</span>
                </div>
              </div>
            </section>
          )}

          {/* Clear Issue / No-Issue Diagnosis Block */}
          {checks.filter((c) => c.status === 'ISSUE' || c.status === 'WARNING').length === 0 ? (
            notVerifiedItems.length === 0 && (
              <section className="rounded-md border border-[#15803D]/35 bg-[#15803D]/5 p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-bold text-[#14532D]">No issue</h3>
                  <p className="text-xs text-[#14532D]/90 mt-0.5">
                    No issues detected. The site is reachable, HTTPS/TLS is valid, HTML essentials are in place, and checked links succeeded. Optional server hardening notes (if any) are collapsed under Security headers.
                  </p>
                </div>
              </section>
            )
          ) : (
            <section className="space-y-3">
              <h3 className="text-sm font-bold text-[#18181B]">Fix first — Issues found &amp; how to solve them</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {fixFirstItems.map((item) => (
                  <div key={item.id} className="rounded-md border border-[#D6D3D1] bg-[#F5F2EB] p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <StatusPill status={item.status} />
                        <span className="text-[11px] uppercase font-semibold text-[#52525B]">{item.severity}</span>
                      </div>
                      <h4 className="text-sm font-bold text-[#18181B]">{item.title}</h4>
                      <p className="text-xs text-[#3F3F46] leading-relaxed">
                        <strong className="text-[#18181B]">Issue: </strong>
                        {item.plainExplanation}
                      </p>
                      {item.fix && (
                        <p className="text-xs text-[#1E40AF] leading-relaxed">
                          <strong className="text-[#18181B]">How to solve: </strong>
                          {item.fix}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setFixModalCheck(item)}
                      className="inline-flex items-center justify-center gap-1.5 rounded border border-[#1D4ED8] bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                    >
                      <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                      Show me how to fix
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* NVIDIA NIM Grounded AI & PII Summary (when executed) */}
          {report.aiVerification && (report.aiVerification.piiChecked || report.aiVerification.aiChecked) && (
            <section className="rounded-md border border-[#1D4ED8]/30 bg-[#FFFFFF] p-4 space-y-1.5 text-xs">
              <h3 className="text-sm font-bold text-[#18181B]">NVIDIA NIM Verification Summary</h3>
              {report.aiVerification.piiSummary && (
                <p className="text-[#3F3F46]">
                  <strong className="text-[#18181B]">GLiNER2 PII Scan: </strong>
                  {report.aiVerification.piiSummary}
                </p>
              )}
              {report.aiVerification.boltSummary && (
                <p className="text-[#3F3F46]">
                  <strong className="text-[#18181B]">Nemotron Diagnosis: </strong>
                  {report.aiVerification.boltSummary}
                </p>
              )}
              {report.aiVerification.solveSteps?.length > 0 && (
                <ul className="list-disc pl-5 text-[#1E40AF] space-y-0.5 pt-1">
                  {report.aiVerification.solveSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* Not Verified Section */}
          {notVerifiedItems.length > 0 && (
            <section className="rounded-md border border-[#92400E]/40 bg-[#EEEAE1] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-[#78350F]">
                  Not verified ({notVerifiedItems.length})
                </h3>
                <button
                  type="button"
                  onClick={handleRetryScan}
                  className="inline-flex items-center gap-1.5 rounded border border-[#1D4ED8] bg-[#FFFFFF] px-3 py-1 text-xs font-semibold text-[#1D4ED8] hover:bg-[#F5F2EB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Try again
                </button>
              </div>
              <ul className="space-y-1.5 text-xs text-[#18181B]">
                {notVerifiedItems.map((item) => (
                  <li key={item.id}>
                    <strong>{item.title}:</strong> {item.evidence || item.plainExplanation}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 3. Grouped Collapsible Sections (auto-expanded only when they contain ISSUE / WARNING / NOT_VERIFIED) */}
          <div className="space-y-3">
            {SECTION_ORDER.map((sectionTitle) => {
              const secChecks = groupedChecks[sectionTitle] || [];
              if (secChecks.length === 0) return null;
              const hasAttention = secChecks.some(
                (c) => c.status === 'ISSUE' || c.status === 'WARNING' || c.status === 'NOT_VERIFIED',
              );

              return (
                <CollapsibleSection
                  key={sectionTitle}
                  title={sectionTitle}
                  checks={secChecks}
                  defaultOpen={hasAttention}
                  onShowFix={setFixModalCheck}
                >
                  {sectionTitle === 'Availability and speed' && report.timings?.totalMedianMs !== undefined && report.timings?.totalMedianMs !== null && (
                    <div className="rounded border border-[#D6D3D1] bg-[#F5F2EB] p-3 text-xs grid grid-cols-2 sm:grid-cols-5 gap-2 tabular-nums">
                      <div><span className="text-[#52525B] block">Cold DNS</span><strong>{report.timings.dnsMs ?? '—'} ms</strong></div>
                      <div><span className="text-[#52525B] block">TCP Connect</span><strong>{report.timings.tcpMs ?? '—'} ms</strong></div>
                      <div><span className="text-[#52525B] block">TLS Handshake</span><strong>{report.timings.tlsMs ?? '—'} ms</strong></div>
                      <div><span className="text-[#52525B] block">TTFB (Median)</span><strong>{report.timings.ttfbMedianMs ?? report.timings.ttfbMs} ms</strong></div>
                      <div><span className="text-[#52525B] block">Total (Median)</span><strong>{report.timings.totalMedianMs} ms</strong></div>
                    </div>
                  )}

                  {sectionTitle === 'Security headers' && report.securityHeaders?.length > 0 && (
                    <div className="overflow-x-auto rounded border border-[#D6D3D1]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#D6D3D1] bg-[#EEEAE1] text-[11px] uppercase tracking-wider text-[#52525B]">
                            <th className="py-2 px-3">Setting</th>
                            <th className="py-2 px-3">Status</th>
                            <th className="py-2 px-3">Observed</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D6D3D1]">
                          {report.securityHeaders.map((hdr) => (
                            <tr key={hdr.key}>
                              <td className="py-2 px-3 font-medium text-[#18181B]">{hdr.name}</td>
                              <td className="py-2 px-3"><StatusPill status={hdr.status} /></td>
                              <td className="py-2 px-3 font-mono text-[11px] text-[#3F3F46] break-all">{hdr.observed}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {sectionTitle === 'Links' && report.crawl?.checkedLinks?.length > 0 && (
                    <div className="overflow-x-auto rounded border border-[#D6D3D1]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#D6D3D1] bg-[#EEEAE1] text-[11px] uppercase tracking-wider text-[#52525B]">
                            <th className="py-2 px-3">Page URL</th>
                            <th className="py-2 px-3">Status</th>
                            <th className="py-2 px-3">Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D6D3D1]">
                          {report.crawl.checkedLinks.map((lnk, idx) => (
                            <tr key={idx}>
                              <td className="py-2 px-3 font-mono text-[#18181B] break-all">{lnk.url}</td>
                              <td className="py-2 px-3">{lnk.statusCode || lnk.error || '—'}</td>
                              <td className="py-2 px-3 tabular-nums text-[#52525B]">{lnk.responseTime !== null ? `${lnk.responseTime} ms` : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CollapsibleSection>
              );
            })}
          </div>

          {/* 5. Footer Disclosure */}
          <footer className="pt-4 border-t border-[#D6D3D1] text-xs text-[#52525B]">
            {report.footerDisclosure ||
              'Single-point public check from one location. Headers can vary by CDN, region or User-Agent. Public scans cannot see private backend logs.'}
          </footer>
        </article>
      )}

      {/* Backward-Compatible Flat Fallback View if a scan record has no v2 .report subdocument */}
      {!scanning && activeScan && !report && (
        <section className="dp-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">Scan Report</span>
            <Badge value={activeScan.scanStatus} />
          </div>
          <h2 className="text-lg font-bold text-[#18181B] break-all">{activeScan.websiteUrl || activeScan.url}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="dp-card-subtle p-3.5">
              <span className="text-[#52525B] block">Response Time</span>
              <strong className="text-sm text-[#18181B]">
                {activeScan.responseTime !== null && activeScan.responseTime !== undefined ? `${activeScan.responseTime} ms` : 'Unavailable'}
              </strong>
            </div>
            <div className="dp-card-subtle p-3.5">
              <span className="text-[#52525B] block">TLS Status</span>
              <Badge value={activeScan.sslStatus} />
            </div>
            <div className="dp-card-subtle p-3.5">
              <span className="text-[#52525B] block">Internal Pages</span>
              <strong className="text-sm text-[#18181B]">
                {activeScan.successfulPages ?? 0}/{activeScan.pagesChecked ?? 0} OK
              </strong>
            </div>
          </div>
        </section>
      )}

      {/* Scan History */}
      <section className="dp-card p-5 space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#18181B]">Previous Website Scans</h2>
            <p className="text-xs text-[#52525B]">Select a report to view details or compare changes for that URL.</p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadHistory(1, search);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter history by URL..."
              aria-label="Filter scan history by URL"
              className="dp-input px-3 py-1.5 text-xs w-48"
            />
            <button type="submit" className="dp-btn-secondary px-3 py-1.5 text-xs">
              Filter
            </button>
          </form>
        </div>

        {loadingHistory ? (
          <LoadingSpinner label="Loading scan history..." />
        ) : history.length === 0 ? (
          <EmptyState
            icon={Globe}
            title="No website scans saved yet"
            description="Enter a public domain or URL above to run your first check."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#D6D3D1] text-[11px] uppercase tracking-wider text-[#52525B]">
                  <th className="py-2.5 pr-4">Website URL</th>
                  <th className="py-2.5 pr-4">Verdict</th>
                  <th className="py-2.5 pr-4">HTTP / Speed</th>
                  <th className="py-2.5 pr-4">Checked</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3D1]">
                {history.map((item) => (
                  <tr key={item._id} className={activeScan?._id === item._id ? 'bg-[#EEEAE1]/55' : 'hover:bg-[#EEEAE1]/30'}>
                    <td className="py-2.5 pr-4 font-semibold text-[#18181B] max-w-[260px] truncate">
                      {item.url || item.websiteUrl}
                    </td>
                    <td className="py-2.5 pr-4">
                      <Badge value={item.report?.verdict || item.scanStatus} />
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[#52525B] tabular-nums">
                      HTTP {item.httpStatusCode ?? 'Err'} · {item.responseTime !== null ? `${item.responseTime} ms` : '—'}
                    </td>
                    <td className="py-2.5 pr-4 text-[#52525B] whitespace-nowrap">
                      {formatRelativeTime(item.startedAt || item.createdAt)}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setActiveScan(item)}
                        className="text-xs font-semibold text-[#1D4ED8] hover:underline mr-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="text-[#991B1B] hover:underline inline-flex items-center gap-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded"
                        aria-label={`Delete scan for ${item.url || item.websiteUrl}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {pagination.pages > 1 && (
              <div className="flex items-center justify-between pt-3 text-xs text-[#52525B]">
                <span>Page {pagination.page} of {pagination.pages}</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pagination.page <= 1}
                    onClick={() => loadHistory(pagination.page - 1, search)}
                    className="dp-btn-secondary px-2.5 py-1 disabled:opacity-50 inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prev
                  </button>
                  <button
                    type="button"
                    disabled={pagination.page >= pagination.pages}
                    onClick={() => loadHistory(pagination.page + 1, search)}
                    className="dp-btn-secondary px-2.5 py-1 disabled:opacity-50 inline-flex items-center gap-1"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <FixSnippetsModal check={fixModalCheck} onClose={() => setFixModalCheck(null)} />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Scan Report"
        description={`Delete stored scan history for "${deleteTarget?.url || deleteTarget?.websiteUrl}"?`}
        confirmLabel="Delete Report"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
