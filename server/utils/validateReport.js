const { getFixInfo } = require('../config/fixes');

const STATUS = Object.freeze({
  PASS: 'PASS',
  ISSUE: 'ISSUE',
  WARNING: 'WARNING',
  INFO: 'INFO',
  NOT_APPLICABLE: 'NOT_APPLICABLE',
  NOT_VERIFIED: 'NOT_VERIFIED',
});

const ALLOWED_REFERRER_POLICIES = new Set([
  'no-referrer',
  'no-referrer-when-downgrade',
  'origin',
  'origin-when-cross-origin',
  'same-origin',
  'strict-origin',
  'strict-origin-when-cross-origin',
  'unsafe-url',
]);

const WEAK_REFERRER_POLICIES = new Set([
  'unsafe-url',
  'no-referrer-when-downgrade',
  'origin',
]);

const ALLOWED_COOP = new Set(['same-origin', 'same-origin-allow-popups', 'unsafe-none']);
const ALLOWED_COEP = new Set(['require-corp', 'credentialless', 'unsafe-none']);
const ALLOWED_CORP = new Set(['same-origin', 'same-site', 'cross-origin']);

const normalizeHeadersLower = (rawHeaders = {}) => {
  const out = {};
  for (const [k, v] of Object.entries(rawHeaders || {})) {
    out[String(k).toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v ?? '');
  }
  return out;
};

/**
 * Pure CSP directive parser. Returns map of directive -> tokens[].
 */
const parseCspDirectives = (cspValue = '') => {
  const directives = {};
  for (const part of String(cspValue).split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const pieces = trimmed.split(/\s+/);
    const name = pieces[0].toLowerCase();
    directives[name] = pieces.slice(1);
  }
  return directives;
};

/**
 * Pure evaluation function for a single security header rule against normalized headers & protocol.
 * Used BOTH when constructing the report AND inside validateReport() to guarantee 100% consistency.
 */
const evaluateSingleSecurityHeader = (key, rawHeaders = {}, isHttps = true) => {
  const h = normalizeHeadersLower(rawHeaders);
  const meta = getFixInfo(key);

  if (key === 'strict-transport-security') {
    const val = h['strict-transport-security'] || null;
    if (!isHttps) {
      return {
        key,
        name: meta?.friendlyName || 'Forces HTTPS (HSTS)',
        technicalName: meta?.technicalName || 'Strict-Transport-Security',
        tier: 'required',
        severity: 'medium',
        status: STATUS.NOT_APPLICABLE,
        observed: val || 'N/A (HTTP response)',
        expected: 'Evaluated on final HTTPS response only (max-age >= 15768000)',
        plainExplanation: 'This scan ended on plain HTTP, so HSTS is not evaluated here.',
        includeSubDomains: false,
        preload: false,
      };
    }
    if (!val) {
      return {
        key,
        name: meta?.friendlyName || 'Forces HTTPS (HSTS)',
        technicalName: meta?.technicalName || 'Strict-Transport-Security',
        tier: 'recommended',
        severity: 'low',
        status: STATUS.INFO,
        observed: 'Not set',
        expected: 'Optional hardening: max-age >= 15768000',
        plainExplanation: 'Strict-Transport-Security header is not configured (optional server hardening; does not break site functionality).',
        includeSubDomains: false,
        preload: false,
      };
    }
    const maxAgeMatch = /max-age\s*=\s*(\d+)/i.exec(val);
    const maxAge = maxAgeMatch ? Number(maxAgeMatch[1]) : null;
    const includeSubDomains = /includesubdomains/i.test(val);
    const preload = /\bpreload\b/i.test(val);

    if (maxAge === null || Number.isNaN(maxAge) || maxAge <= 0) {
      return {
        key,
        name: meta?.friendlyName || 'Forces HTTPS (HSTS)',
        technicalName: meta?.technicalName || 'Strict-Transport-Security',
        tier: 'required',
        severity: 'medium',
        status: STATUS.ISSUE,
        observed: val,
        expected: 'max-age >= 15768000',
        plainExplanation: maxAge === 0
          ? 'HSTS max-age=0 turns off HTTPS-only pinning.'
          : 'HSTS header does not include a valid numeric max-age value.',
        includeSubDomains,
        preload,
      };
    }
    if (maxAge < 15768000) {
      return {
        key,
        name: meta?.friendlyName || 'Forces HTTPS (HSTS)',
        technicalName: meta?.technicalName || 'Strict-Transport-Security',
        tier: 'required',
        severity: 'medium',
        status: STATUS.WARNING,
        observed: val,
        expected: 'max-age >= 15768000 (at least 6 months)',
        plainExplanation: `HSTS max-age is ${maxAge} seconds, which is below the recommended minimum of 15768000 seconds (6 months).`,
        includeSubDomains,
        preload,
      };
    }
    return {
      key,
      name: meta?.friendlyName || 'Forces HTTPS (HSTS)',
      technicalName: meta?.technicalName || 'Strict-Transport-Security',
      tier: 'required',
      severity: 'medium',
      status: STATUS.PASS,
      observed: val,
      expected: 'max-age >= 15768000',
      plainExplanation: `HTTPS pinning is enabled for ${maxAge}s (includeSubDomains: ${includeSubDomains ? 'yes' : 'no'}, preload: ${preload ? 'yes' : 'no'}).`,
      includeSubDomains,
      preload,
    };
  }

  if (key === 'x-content-type-options') {
    const val = h['x-content-type-options'] || null;
    if (!val) {
      return {
        key,
        name: meta?.friendlyName || 'Blocks content-type guessing (X-Content-Type-Options)',
        technicalName: meta?.technicalName || 'X-Content-Type-Options',
        tier: 'recommended',
        severity: 'low',
        status: STATUS.INFO,
        observed: 'Not set',
        expected: 'Optional hardening: nosniff',
        plainExplanation: 'X-Content-Type-Options header is not configured (optional server hardening).',
      };
    }
    if (val.trim().toLowerCase() !== 'nosniff') {
      return {
        key,
        name: meta?.friendlyName || 'Blocks content-type guessing (X-Content-Type-Options)',
        technicalName: meta?.technicalName || 'X-Content-Type-Options',
        tier: 'required',
        severity: 'low',
        status: STATUS.ISSUE,
        observed: val,
        expected: 'nosniff',
        plainExplanation: `Observed "${val}" instead of "nosniff". Browsers only recognize "nosniff".`,
      };
    }
    return {
      key,
      name: meta?.friendlyName || 'Blocks content-type guessing (X-Content-Type-Options)',
      technicalName: meta?.technicalName || 'X-Content-Type-Options',
      tier: 'required',
      severity: 'low',
      status: STATUS.PASS,
      observed: val,
      expected: 'nosniff',
      plainExplanation: 'Header is set to "nosniff", preventing MIME-type sniffing.',
    };
  }

  if (key === 'clickjacking-protection') {
    const xfoRaw = h['x-frame-options'] || '';
    const xfoUpper = xfoRaw.trim().toUpperCase();
    const cspRaw = h['content-security-policy'] || '';
    const directives = parseCspDirectives(cspRaw);
    const faTokens = directives['frame-ancestors'] || null;
    const faValue = faTokens ? faTokens.join(' ') : '';

    const xfoPass = xfoUpper === 'DENY' || xfoUpper === 'SAMEORIGIN';
    const xfoAllowFrom = /^ALLOW-FROM\b/i.test(xfoUpper);
    const faPass = Boolean(faTokens && faTokens.length > 0 && !faTokens.includes('*') && !faTokens.some((t) => /^http:/i.test(t)));

    const observed = [
      xfoRaw ? `X-Frame-Options: ${xfoRaw}` : null,
      faTokens ? `CSP frame-ancestors: ${faValue}` : null,
    ].filter(Boolean).join(' | ') || 'Not set';

    if (xfoPass || faPass) {
      const mechanisms = [];
      if (xfoPass) mechanisms.push(`X-Frame-Options (${xfoUpper})`);
      if (faPass) mechanisms.push(`CSP frame-ancestors (${faValue})`);
      return {
        key,
        name: meta?.friendlyName || 'Prevents your site being embedded in other sites (clickjacking protection)',
        technicalName: meta?.technicalName || 'X-Frame-Options / CSP frame-ancestors',
        tier: 'required',
        severity: 'medium',
        status: STATUS.PASS,
        observed,
        expected: 'X-Frame-Options (DENY or SAMEORIGIN) or CSP frame-ancestors',
        plainExplanation: `Protected by ${mechanisms.join(' and ')}.`,
      };
    }

    if (xfoAllowFrom) {
      return {
        key,
        name: meta?.friendlyName || 'Prevents your site being embedded in other sites (clickjacking protection)',
        technicalName: meta?.technicalName || 'X-Frame-Options / CSP frame-ancestors',
        tier: 'required',
        severity: 'medium',
        status: STATUS.WARNING,
        observed,
        expected: 'X-Frame-Options (DENY or SAMEORIGIN) or CSP frame-ancestors',
        plainExplanation: 'X-Frame-Options uses ALLOW-FROM, which is obsolete and ignored by modern browsers. Use CSP frame-ancestors instead.',
      };
    }

    if (xfoRaw || faTokens) {
      return {
        key,
        name: meta?.friendlyName || 'Prevents your site being embedded in other sites (clickjacking protection)',
        technicalName: meta?.technicalName || 'X-Frame-Options / CSP frame-ancestors',
        tier: 'required',
        severity: 'medium',
        status: STATUS.ISSUE,
        observed,
        expected: 'X-Frame-Options (DENY or SAMEORIGIN) or restrictive CSP frame-ancestors',
        plainExplanation: 'Clickjacking protection header value is invalid or too permissive.',
      };
    }

    return {
      key,
      name: meta?.friendlyName || 'Prevents your site being embedded in other sites (clickjacking protection)',
      technicalName: meta?.technicalName || 'X-Frame-Options / CSP frame-ancestors',
      tier: 'recommended',
      severity: 'low',
      status: STATUS.INFO,
      observed: 'Not set',
      expected: 'Optional hardening: X-Frame-Options (DENY/SAMEORIGIN) or CSP frame-ancestors',
      plainExplanation: 'Clickjacking frame-restriction header is not configured (optional server hardening).',
    };
  }

  if (key === 'content-security-policy') {
    const cspRaw = h['content-security-policy'] || '';
    const cspRoRaw = h['content-security-policy-report-only'] || '';

    if (!cspRaw && cspRoRaw) {
      const roDirs = parseCspDirectives(cspRoRaw);
      return {
        key,
        name: meta?.friendlyName || 'Controls which scripts and resources can run (CSP)',
        technicalName: meta?.technicalName || 'Content-Security-Policy',
        tier: 'recommended',
        severity: 'high',
        status: STATUS.WARNING,
        observed: `Report-Only: ${cspRoRaw.slice(0, 400)}`,
        expected: 'Enforced Content-Security-Policy header',
        plainExplanation: `Found Content-Security-Policy-Report-Only (${Object.keys(roDirs).length} directives), so the policy is not being enforced.`,
        directives: roDirs,
        reportOnlyPresent: true,
      };
    }

    if (!cspRaw) {
      return {
        key,
        name: meta?.friendlyName || 'Controls which scripts and resources can run (CSP)',
        technicalName: meta?.technicalName || 'Content-Security-Policy',
        tier: 'recommended',
        severity: 'low',
        status: STATUS.INFO,
        observed: 'Not set',
        expected: "Optional hardening: Enforced Content-Security-Policy without wildcards or 'unsafe-eval'",
        plainExplanation: 'Content-Security-Policy is not configured (optional server hardening).',
        directives: {},
        reportOnlyPresent: false,
      };
    }

    const dirs = parseCspDirectives(cspRaw);
    const dirNames = Object.keys(dirs);
    if (dirNames.length === 0) {
      return {
        key,
        name: meta?.friendlyName || 'Controls which scripts and resources can run (CSP)',
        technicalName: meta?.technicalName || 'Content-Security-Policy',
        tier: 'recommended',
        severity: 'high',
        status: STATUS.WARNING,
        observed: cspRaw.slice(0, 400),
        expected: 'Valid CSP directives',
        plainExplanation: 'Content-Security-Policy header is present but contains no valid directives.',
        directives: dirs,
        reportOnlyPresent: Boolean(cspRoRaw),
      };
    }

    const scriptTokens = dirs['script-src'] || dirs['default-src'] || [];
    const hasUnsafeEval = scriptTokens.includes("'unsafe-eval'");
    const hasUnsafeInline = scriptTokens.includes("'unsafe-inline'");
    const hasWildcard = scriptTokens.includes('*') || (dirs['default-src'] || []).includes('*');

    if (hasUnsafeEval || hasWildcard || hasUnsafeInline) {
      const notes = [];
      if (hasWildcard) notes.push('wildcard * source');
      if (hasUnsafeEval) notes.push("'unsafe-eval'");
      if (hasUnsafeInline) notes.push("'unsafe-inline'");
      return {
        key,
        name: meta?.friendlyName || 'Controls which scripts and resources can run (CSP)',
        technicalName: meta?.technicalName || 'Content-Security-Policy',
        tier: 'recommended',
        severity: 'high',
        status: STATUS.WARNING,
        observed: cspRaw.slice(0, 400),
        expected: "Restrictive CSP without *, 'unsafe-eval', or 'unsafe-inline'",
        plainExplanation: `CSP enforces ${dirNames.length} directive(s), but permits ${notes.join(', ')}.${cspRoRaw ? ' A separate Report-Only policy is also present (not enforced).' : ''}`,
        directives: dirs,
        reportOnlyPresent: Boolean(cspRoRaw),
      };
    }

    return {
      key,
      name: meta?.friendlyName || 'Controls which scripts and resources can run (CSP)',
      technicalName: meta?.technicalName || 'Content-Security-Policy',
      tier: 'recommended',
      severity: 'high',
      status: STATUS.PASS,
      observed: cspRaw.slice(0, 400),
      expected: "Restrictive CSP directives without *, 'unsafe-eval', or 'unsafe-inline'",
      plainExplanation: `Enforcing Content-Security-Policy with ${dirNames.length} directive(s).${dirs['frame-ancestors'] ? ' Includes frame-ancestors.' : ''}`,
      directives: dirs,
      reportOnlyPresent: Boolean(cspRoRaw),
    };
  }

  if (key === 'referrer-policy') {
    const val = h['referrer-policy'] || null;
    if (!val) {
      return {
        key,
        name: meta?.friendlyName || 'Limits URL info shared with other sites (Referrer-Policy)',
        technicalName: 'Referrer-Policy',
        tier: 'recommended',
        severity: 'low',
        status: STATUS.INFO,
        observed: 'Not set',
        expected: 'Optional hardening: strict-origin-when-cross-origin',
        plainExplanation: 'Referrer-Policy is not configured (optional hardening; browser default applies).',
      };
    }
    const tokens = val.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    const effective = tokens[tokens.length - 1] || '';
    if (!ALLOWED_REFERRER_POLICIES.has(effective)) {
      return {
        key,
        name: meta?.friendlyName || 'Limits URL info shared with other sites (Referrer-Policy)',
        technicalName: 'Referrer-Policy',
        tier: 'recommended',
        severity: 'low',
        status: STATUS.WARNING,
        observed: val,
        expected: 'Valid Referrer-Policy token (e.g. strict-origin-when-cross-origin)',
        plainExplanation: `Unrecognized Referrer-Policy value "${effective}".`,
      };
    }
    if (WEAK_REFERRER_POLICIES.has(effective)) {
      return {
        key,
        name: meta?.friendlyName || 'Limits URL info shared with other sites (Referrer-Policy)',
        technicalName: 'Referrer-Policy',
        tier: 'recommended',
        severity: 'low',
        status: STATUS.WARNING,
        observed: val,
        expected: 'strict-origin-when-cross-origin, strict-origin, same-origin, or no-referrer',
        plainExplanation: `Policy "${effective}" can leak full URL or origin details across HTTP/HTTPS boundaries.`,
      };
    }
    return {
      key,
      name: meta?.friendlyName || 'Limits URL info shared with other sites (Referrer-Policy)',
      technicalName: 'Referrer-Policy',
      tier: 'recommended',
      severity: 'low',
      status: STATUS.PASS,
      observed: val,
      expected: 'strict-origin-when-cross-origin (or stricter)',
      plainExplanation: `Referrer-Policy is validly configured as "${effective}".`,
    };
  }

  if (key === 'permissions-policy') {
    const val = h['permissions-policy'] || null;
    if (!val) {
      return {
        key,
        name: meta?.friendlyName || 'Restricts camera, microphone, and browser APIs (Permissions-Policy)',
        technicalName: 'Permissions-Policy',
        tier: 'recommended',
        severity: 'low',
        status: STATUS.INFO,
        observed: 'Not set',
        expected: 'Optional hardening: camera=(), microphone=(), geolocation=()',
        plainExplanation: 'Permissions-Policy is not configured (optional server hardening).',
      };
    }
    const validSyntax = /[a-z0-9-]+\s*=\s*\([^)]*\)/i.test(val);
    if (!validSyntax) {
      return {
        key,
        name: meta?.friendlyName || 'Restricts camera, microphone, and browser APIs (Permissions-Policy)',
        technicalName: 'Permissions-Policy',
        tier: 'recommended',
        severity: 'low',
        status: STATUS.WARNING,
        observed: val.slice(0, 300),
        expected: 'Feature directives formatted as feature=(allowlist)',
        plainExplanation: 'Permissions-Policy header value does not match standard feature=(...) syntax.',
      };
    }
    return {
      key,
      name: meta?.friendlyName || 'Restricts camera, microphone, and browser APIs (Permissions-Policy)',
      technicalName: 'Permissions-Policy',
      tier: 'recommended',
      severity: 'low',
      status: STATUS.PASS,
      observed: val.slice(0, 300),
      expected: 'Feature directives formatted as feature=(allowlist)',
      plainExplanation: 'Permissions-Policy restricts browser APIs with valid syntax.',
    };
  }

  // Advanced tier: COOP, COEP, CORP -> missing => INFO ("Not set"), NEVER PASS!
  const advancedMap = {
    'cross-origin-opener-policy': {
      set: ALLOWED_COOP,
      name: meta?.friendlyName || 'Isolates browser window from other tabs (COOP)',
      technicalName: 'Cross-Origin-Opener-Policy',
      expected: 'same-origin | same-origin-allow-popups | unsafe-none',
    },
    'cross-origin-embedder-policy': {
      set: ALLOWED_COEP,
      name: meta?.friendlyName || 'Requires permission for embedded cross-site files (COEP)',
      technicalName: 'Cross-Origin-Embedder-Policy',
      expected: 'require-corp | credentialless | unsafe-none',
    },
    'cross-origin-resource-policy': {
      set: ALLOWED_CORP,
      name: meta?.friendlyName || 'Controls which sites can embed your assets (CORP)',
      technicalName: 'Cross-Origin-Resource-Policy',
      expected: 'same-origin | same-site | cross-origin',
    },
  };

  if (advancedMap[key]) {
    const spec = advancedMap[key];
    const val = h[key] || null;
    if (!val) {
      return {
        key,
        name: spec.name,
        technicalName: spec.technicalName,
        tier: 'advanced',
        severity: 'low',
        status: STATUS.INFO,
        observed: 'Not set',
        expected: spec.expected,
        plainExplanation: `Not set (${spec.technicalName} is an optional advanced cross-origin header).`,
      };
    }
    const token = val.split(';')[0].trim().toLowerCase();
    if (!spec.set.has(token)) {
      return {
        key,
        name: spec.name,
        technicalName: spec.technicalName,
        tier: 'advanced',
        severity: 'low',
        status: STATUS.WARNING,
        observed: val,
        expected: spec.expected,
        plainExplanation: `Unexpected ${spec.technicalName} value "${token}".`,
      };
    }
    return {
      key,
      name: spec.name,
      technicalName: spec.technicalName,
      tier: 'advanced',
      severity: 'low',
      status: STATUS.PASS,
      observed: val,
      expected: spec.expected,
      plainExplanation: `${spec.technicalName} is validly set to "${token}".`,
    };
  }

  return null;
};

const SECURITY_HEADER_KEYS = [
  'strict-transport-security',
  'x-content-type-options',
  'clickjacking-protection',
  'content-security-policy',
  'referrer-policy',
  'permissions-policy',
  'cross-origin-opener-policy',
  'cross-origin-embedder-policy',
  'cross-origin-resource-policy',
];

const evaluateSecurityHeadersPure = (rawHeaders = {}, isHttps = true) =>
  SECURITY_HEADER_KEYS.map((key) => evaluateSingleSecurityHeader(key, rawHeaders, isHttps));

/**
 * Compute all summary buckets using ONE reduce() so counts always sum to total.
 */
const computeSummaryFromChecks = (checks = []) =>
  checks.reduce(
    (acc, chk) => {
      acc.total += 1;
      if (chk.status === STATUS.ISSUE) acc.issues += 1;
      else if (chk.status === STATUS.WARNING) acc.warnings += 1;
      else if (chk.status === STATUS.INFO) acc.info += 1;
      else if (chk.status === STATUS.PASS) acc.passed += 1;
      else if (chk.status === STATUS.NOT_APPLICABLE) acc.notApplicable += 1;
      else if (chk.status === STATUS.NOT_VERIFIED) acc.notVerified += 1;
      return acc;
    },
    { total: 0, issues: 0, warnings: 0, info: 0, passed: 0, notApplicable: 0, notVerified: 0 },
  );

/**
 * Pure re-evaluation function for PASS checks to enforce report honesty.
 */
const reEvaluatePassCheck = (check, report) => {
  const obs = String(check.observed ?? '').trim();
  if (obs.toUpperCase() === 'MISSING' || obs.toUpperCase() === 'NOT SET' || obs.toUpperCase() === 'NOT_VERIFIED') {
    return STATUS.ISSUE;
  }

  if (check.category === 'Security headers') {
    const hdrKeyMap = {
      header_strict_transport_security: 'strict-transport-security',
      header_x_content_type_options: 'x-content-type-options',
      header_clickjacking_protection: 'clickjacking-protection',
      header_content_security_policy: 'content-security-policy',
      header_referrer_policy: 'referrer-policy',
      header_permissions_policy: 'permissions-policy',
      header_cross_origin_opener_policy: 'cross-origin-opener-policy',
      header_cross_origin_embedder_policy: 'cross-origin-embedder-policy',
      header_cross_origin_resource_policy: 'cross-origin-resource-policy',
    };
    const key = hdrKeyMap[check.id];
    if (key && report.rawResponseHeaders) {
      const isHttps = String(report.finalUrl || report.url || '').startsWith('https://');
      const evaluated = evaluateSingleSecurityHeader(key, report.rawResponseHeaders, isHttps);
      return evaluated?.status || STATUS.PASS;
    }
  }

  if (check.id === 'availability') {
    const code = report.httpStatusCode;
    return code >= 200 && code < 400 ? STATUS.PASS : STATUS.ISSUE;
  }

  if (check.id === 'http_https_redirect') {
    const status = report.redirects?.httpRedirectCheck?.statusCode;
    const loc = String(report.redirects?.httpRedirectCheck?.location || '');
    return (status === 301 || status === 308) && /^https:\/\//i.test(loc) ? STATUS.PASS : STATUS.ISSUE;
  }

  if (check.id === 'tls_certificate' && report.tls?.inspected) {
    if (!report.tls.authorized || report.tls.expired || report.tls.hostnameMatched === false) return STATUS.ISSUE;
    if (report.tls.daysLeft !== null && report.tls.daysLeft < 14) return STATUS.WARNING;
    if (report.tls.daysLeft !== null && report.tls.daysLeft < 30) return STATUS.INFO;
    return STATUS.PASS;
  }

  if (check.id === 'tls_protocol' && report.tls?.protocol) {
    const proto = String(report.tls.protocol).toUpperCase();
    return proto === 'TLSV1.2' || proto === 'TLSV1.3' ? STATUS.PASS : STATUS.WARNING;
  }

  if (check.id === 'img_alt' && report.crawlSummary?.totalImages === 0) {
    return STATUS.NOT_APPLICABLE;
  }

  return STATUS.PASS;
};

/**
 * Enforce all section 7 consistency invariants before saving or returning a scan report.
 */
const validateReport = (report) => {
  const errors = [];
  if (!report || typeof report !== 'object') {
    return { ok: false, errors: ['Report object is missing'] };
  }

  const checks = Array.isArray(report.checks) ? report.checks : [];
  const summary = report.summary || {};

  // 1. Bucket counts sum to checks.length
  const bucketSum =
    Number(summary.issues || 0)
    + Number(summary.warnings || 0)
    + Number(summary.info || 0)
    + Number(summary.passed || 0)
    + Number(summary.notApplicable || 0)
    + Number(summary.notVerified || 0);
  if (bucketSum !== checks.length || Number(summary.total) !== checks.length) {
    errors.push(`Summary bucket sum (${bucketSum}) / total (${summary.total}) does not match checks.length (${checks.length}).`);
  }

  // 2. Check evidence & checkedAt & MISSING/PASS rule & PASS re-evaluation
  for (const chk of checks) {
    if (!chk.evidence || String(chk.evidence).trim().length === 0) {
      errors.push(`Check "${chk.id}" is missing required evidence.`);
    }
    if (!chk.checkedAt || Number.isNaN(new Date(chk.checkedAt).getTime())) {
      errors.push(`Check "${chk.id}" is missing a valid checkedAt timestamp.`);
    }
    const obsUpper = String(chk.observed ?? '').trim().toUpperCase();
    if ((obsUpper === 'MISSING' || obsUpper === 'NOT SET') && chk.status === STATUS.PASS) {
      errors.push(`Check "${chk.id}" has observed "${chk.observed}" but was marked PASS.`);
    }
    if (chk.status === STATUS.PASS) {
      const reEvaluated = reEvaluatePassCheck(chk, report);
      if (reEvaluated !== STATUS.PASS) {
        errors.push(`Check "${chk.id}" marked PASS fails pure rule re-evaluation (got ${reEvaluated}).`);
      }
    }
  }

  // 3. Header table and checklist show the exact same status per header
  const headerTable = Array.isArray(report.securityHeaders) ? report.securityHeaders : [];
  for (const hdr of headerTable) {
    const checkId = `header_${hdr.key.replace(/[^a-z0-9]/g, '_')}`;
    const matchingCheck = checks.find((c) => c.id === checkId);
    if (matchingCheck && matchingCheck.status !== hdr.status) {
      errors.push(`Header "${hdr.key}" status mismatch: table shows ${hdr.status}, checklist shows ${matchingCheck.status}.`);
    }
  }

  // 4. Timings invariant: dns + tcp + tls <= ttfb <= total
  const timings = report.timings;
  if (timings) {
    const samples = Array.isArray(timings.samples) ? timings.samples : [];
    if (samples.length > 0) {
      for (const s of samples) {
        const prefixSum = Number(s.dnsMs || 0) + Number(s.tcpMs || 0) + Number(s.tlsMs || 0);
        if (s.ttfbMs !== null && s.ttfbMs !== undefined) {
          if (prefixSum - s.ttfbMs > 0.5) {
            errors.push(`Sample timing invariant failed: dns(${s.dnsMs})+tcp(${s.tcpMs})+tls(${s.tlsMs})=${prefixSum} > ttfb(${s.ttfbMs}).`);
          }
          if (s.totalMs !== null && s.totalMs !== undefined && s.ttfbMs - s.totalMs > 0.5) {
            errors.push(`Sample timing invariant failed: ttfb(${s.ttfbMs}) > total(${s.totalMs}).`);
          }
        }
      }
    } else if (timings.ttfbMs !== null && timings.ttfbMs !== undefined) {
      const prefixSum = Number(timings.dnsMs || 0) + Number(timings.tcpMs || 0) + Number(timings.tlsMs || 0);
      if (prefixSum - timings.ttfbMs > 0.5) {
        errors.push(`Timing invariant failed: dns+tcp+tls (${prefixSum}ms) > ttfb (${timings.ttfbMs}ms).`);
      }
      if (timings.totalMs !== null && timings.totalMs !== undefined && timings.ttfbMs - timings.totalMs > 0.5) {
        errors.push(`Timing invariant failed: ttfb (${timings.ttfbMs}ms) > total (${timings.totalMs}ms).`);
      }
    }

    if (
      timings.ttfbMedianMs !== null && timings.ttfbMedianMs !== undefined
      && timings.totalMedianMs !== null && timings.totalMedianMs !== undefined
      && timings.ttfbMedianMs - timings.totalMedianMs > 0.5
    ) {
      errors.push(`Median timing invariant failed: ttfbMedian (${timings.ttfbMedianMs}ms) > totalMedian (${timings.totalMedianMs}ms).`);
    }
  }

  // 5. TLS daysLeft matches validTo, and validFrom < validTo
  const tls = report.tls;
  if (tls && tls.inspected && tls.validFrom && tls.validTo) {
    const fromMs = new Date(tls.validFrom).getTime();
    const toMs = new Date(tls.validTo).getTime();
    if (!Number.isNaN(fromMs) && !Number.isNaN(toMs)) {
      if (fromMs >= toMs) {
        errors.push(`TLS certificate invariant failed: validFrom (${tls.validFrom}) must be earlier than validTo (${tls.validTo}).`);
      }
      const refNow = tls.checkedAt ? new Date(tls.checkedAt).getTime() : Date.now();
      const expectedDays = Math.floor((toMs - refNow) / 86400000);
      if (tls.daysLeft !== null && tls.daysLeft !== undefined) {
        const diff = Math.abs(tls.daysLeft - expectedDays);
        if ((tls.checkedAt && diff > 0) || diff > 1) {
          errors.push(`TLS daysLeft (${tls.daysLeft}) does not match validTo computation (${expectedDays}).`);
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
  };
};

module.exports = {
  STATUS,
  SECURITY_HEADER_KEYS,
  normalizeHeadersLower,
  parseCspDirectives,
  evaluateSingleSecurityHeader,
  evaluateSecurityHeadersPure,
  computeSummaryFromChecks,
  reEvaluatePassCheck,
  validateReport,
};
