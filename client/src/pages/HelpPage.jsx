import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Box,
  Compass,
  Globe,
  HelpCircle,
  Lock,
  RotateCcw,
  Webhook,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const FAQ_ITEMS = [
  {
    q: 'Why does Website Checker report missing security headers or viewport tags?',
    a: 'Even when a website loads with HTTP 200, missing security headers (like HSTS, X-Content-Type-Options, Clickjacking X-Frame-Options, or CSP) or missing mobile viewport / HTML title tags are real configuration issues that weaken browser security and mobile usability.',
  },
  {
    q: 'Why are localhost or private IP URLs blocked?',
    a: 'For security against Server-Side Request Forgery (SSRF), DevPulse resolves DNS first and rejects loopback (127.0.0.1), private LAN IPs (10.x, 192.168.x), and cloud metadata endpoints (169.254.169.254).',
  },
  {
    q: 'Can Website Checker see inside my private backend code or database?',
    a: 'No. Website Checker only inspects publicly reachable pages. To catch internal API 500 errors or slow database endpoints, register an app under Apps & APIs and send POST /api/events from your backend.',
  },
  {
    q: 'How are incidents automatically opened and resolved?',
    a: 'For scheduled websites/APIs, failing N consecutive checks opens an incident once; when the endpoint passes again, DevPulse resolves that incident automatically. For backend telemetry apps, exceeding your configured error percentage threshold opens an incident.',
  },
];

export default function HelpPage() {
  const { updateLocalUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [restarting, setRestarting] = useState(false);

  const handleRestartTutorial = async () => {
    setRestarting(true);
    try {
      const { data } = await api.patch('/auth/tutorial', { restart: true });
      updateLocalUser(data.data);
      toast.success('Interactive tutorial restarted');
    } catch {
      toast.error('Unable to restart tutorial right now');
    } finally {
      setRestarting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">How DevPulse Works</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#18181B] mt-1">Guide & Architecture Explained</h1>
          <p className="text-sm text-[#71717A] mt-1">
            Understand exactly what DevPulse checks, why issues are flagged, and how to monitor your apps.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRestartTutorial}
          disabled={restarting}
          className="dp-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs self-start disabled:opacity-50"
        >
          <RotateCcw className="w-4 h-4" />
          {restarting ? 'Restarting...' : 'Restart Tutorial'}
        </button>
      </div>

      <section className="dp-card p-5 sm:p-6 space-y-2">
        <h2 className="text-base font-bold text-[#18181B] flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#1D4ED8]" />
          What is DevPulse Created For?
        </h2>
        <p className="text-sm text-[#52525B] leading-relaxed">
          Developers and site owners need one clear tool to answer two questions: <strong>&ldquo;Is my public website working, fast, and properly secured?&rdquo;</strong> and <strong>&ldquo;Are my backend APIs returning unexpected errors?&rdquo;</strong> DevPulse performs real network/HTTP/TLS checks and collects genuine backend events—never fake or simulated numbers.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <article className="dp-card p-5 space-y-2">
          <h3 className="text-sm font-bold text-[#18181B] flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#1D4ED8]" />
            1. What Website Checker Inspects
          </h3>
          <ul className="list-disc list-inside space-y-1 text-xs text-[#52525B] leading-relaxed">
            <li><strong>Availability & Redirects:</strong> Checks HTTP status (2xx/3xx/4xx/5xx) and follows safe public redirects.</li>
            <li><strong>TLS / HTTPS Certificate:</strong> Verifies trust chain, issuer, expiration date, or unencrypted HTTP warnings.</li>
            <li><strong>Security Headers:</strong> Audits HSTS, X-Content-Type-Options, X-Frame-Options, and Content-Security-Policy.</li>
            <li><strong>HTML & Links:</strong> Checks title, mobile viewport, mixed <code>http://</code> assets, compression, and internal links in parallel.</li>
          </ul>
          <button type="button" onClick={() => navigate('/scanner')} className="text-xs font-semibold text-[#1D4ED8] hover:underline pt-1">
            Open Website Checker →
          </button>
        </article>

        <article className="dp-card p-5 space-y-2">
          <h3 className="text-sm font-bold text-[#18181B] flex items-center gap-2">
            <Webhook className="w-4 h-4 text-[#1D4ED8]" />
            2. Scheduled API Endpoint Monitoring
          </h3>
          <p className="text-xs text-[#52525B] leading-relaxed">
            Under <strong>Apps & APIs</strong>, add any REST endpoint with its HTTP method, optional AES-256-GCM encrypted token, expected status code, and JSON field rules. A background cron worker checks endpoints automatically on your chosen interval.
          </p>
          <button type="button" onClick={() => navigate('/applications')} className="text-xs font-semibold text-[#1D4ED8] hover:underline pt-1">
            Open Apps & APIs →
          </button>
        </article>

        <article className="dp-card p-5 space-y-2">
          <h3 className="text-sm font-bold text-[#18181B] flex items-center gap-2">
            <Box className="w-4 h-4 text-[#1D4ED8]" />
            3. Backend Event Telemetry
          </h3>
          <p className="text-xs text-[#52525B] leading-relaxed">
            Register an app to generate a one-time API key (<code>x-api-key</code>) stored as a SHA-256 hash. Post real request/error events to <code>POST /api/events</code> to populate live <strong>Event Logs</strong> and trigger threshold incidents.
          </p>
        </article>

        <article className="dp-card p-5 space-y-2">
          <h3 className="text-sm font-bold text-[#18181B] flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#1D4ED8]" />
            4. Automated Incidents & SSRF Safety
          </h3>
          <p className="text-xs text-[#52525B] leading-relaxed">
            Repeated check failures or API error spikes automatically open an incident in <strong>Incidents</strong> (avoiding duplicates) and mark it resolved upon recovery. Every outbound URL/redirect is DNS-checked against private IP ranges.
          </p>
        </article>
      </div>

      <section className="dp-card p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-[#18181B] flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-[#1D4ED8]" />
          Frequently Asked Questions
        </h2>
        <div className="space-y-3">
          {FAQ_ITEMS.map((item) => (
            <div key={item.q} className="rounded-md border border-[#D6D3D1] bg-[#EEEAE1]/60 p-4">
              <h3 className="text-sm font-semibold text-[#18181B]">{item.q}</h3>
              <p className="text-xs text-[#52525B] mt-1.5 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="dp-card-subtle p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-xs text-[#52525B]">
          <Compass className="w-5 h-5 text-[#1D4ED8] shrink-0" />
          <span>Need the quick guided walkthrough again?</span>
        </div>
        <button type="button" onClick={handleRestartTutorial} disabled={restarting} className="dp-btn-secondary px-3.5 py-2 text-xs shrink-0">
          Restart Tutorial
        </button>
      </div>
    </div>
  );
}
