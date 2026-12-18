const dns = require('dns').promises;
const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const zlib = require('zlib');
const cheerio = require('cheerio');
const { validatePublicScanTarget } = require('./ssrfGuard');
const { getFixInfo } = require('../config/fixes');
const {
  STATUS,
  evaluateSecurityHeadersPure,
  computeSummaryFromChecks,
  validateReport,
} = require('./validateReport');
const nvidiaVerification = require('./nvidiaVerificationService');

const SCANNER_VERSION = '2.0.0';
const DEFAULT_TIMEOUT_MS = 10000;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB cap
const MAX_REDIRECTS = 5;
const DEFAULT_MAX_PAGES = 25;
const TIMING_SAMPLES = 3;
const FAST_THRESHOLD_MS = Number(process.env.SCAN_FAST_MS || 500);
const SLOW_THRESHOLD_MS = Number(process.env.SCAN_SLOW_MS || 1500);

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const NON_PAGE_EXTENSION_REGEX = /\.(?:png|jpe?g|gif|svg|webp|ico|css|js|mjs|map|pdf|zip|gz|tar|woff2?|ttf|eot|mp4|webm|mp3|wav|xml|txt|json)$/i;

const FOOTER_DISCLOSURE =
  'Single-point public check from one location. Headers can vary by CDN, region or User-Agent. Public scans cannot see private backend logs.';

const hrDiffMs = (endNs, startNs) => {
  if (!endNs || !startNs || endNs < startNs) return 0;
  return Number((Number(endNs - startNs) / 1e6).toFixed(1));
};

/**
 * Accept bare domains like "example.com" by prepending "https://".
 */
const normalizeInputUrl = (rawUrl) => {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

const categorizeResponseTime = (ms) => {
  if (ms === null || ms === undefined) return 'Unavailable';
  if (ms <= FAST_THRESHOLD_MS) return 'Fast';
  if (ms <= SLOW_THRESHOLD_MS) return 'Moderate';
  return 'Slow';
};

const classifyNetworkFailure = (err) => {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '');
  if (code === 'TOO_MANY_REDIRECTS') {
    return { errorCode: 'TOO_MANY_REDIRECTS', label: 'Too many redirects' };
  }
  if (err?.statusCode === 400 || /blocked|localhost|private|reserved|credentials|only http/i.test(msg)) {
    return { errorCode: 'BLOCKED_ADDRESS', label: 'Blocked or invalid address' };
  }
  if (code === 'ETIMEDOUT' || /timed out/i.test(msg)) {
    return { errorCode: 'TIMED_OUT', label: 'Timed out' };
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || /unable to resolve dns|no dns records/i.test(msg)) {
    return { errorCode: 'DNS_FAILED', label: 'DNS failed' };
  }
  return { errorCode: 'SITE_UNREACHABLE', label: 'Site unreachable' };
};

const isTextInspectableContentType = (contentType = '') => {
  const lower = String(contentType || '').toLowerCase();
  if (!lower) return true;
  return (
    lower.includes('text/')
    || lower.includes('application/xhtml+xml')
    || lower.includes('application/json')
    || lower.includes('application/xml')
    || lower.includes('+xml')
    || lower.includes('+json')
  );
};

const isHtmlContentType = (contentType = '') => {
  const lower = String(contentType || '').toLowerCase();
  return lower.includes('text/html') || lower.includes('application/xhtml+xml') || lower === '';
};

const extractCharset = (contentType = '') => {
  const match = /charset\s*=\s*["']?([a-z0-9._-]+)/i.exec(String(contentType));
  if (!match) return 'utf8';
  const c = match[1].toLowerCase();
  if (c === 'iso-8859-1' || c === 'latin1' || c === 'windows-1252') return 'latin1';
  if (c === 'utf-16le' || c === 'utf16le') return 'utf16le';
  return 'utf8';
};

const decompressBuffer = (rawBuffer, contentEncoding = '') => {
  if (!rawBuffer || rawBuffer.length === 0) return { buffer: rawBuffer, decompressionError: null };
  const enc = String(contentEncoding || '').trim().toLowerCase();
  if (!enc || enc === 'identity') {
    return { buffer: rawBuffer, decompressionError: null };
  }
  try {
    if (enc.includes('br')) {
      return { buffer: zlib.brotliDecompressSync(rawBuffer), decompressionError: null };
    }
    if (enc.includes('gzip') || enc.includes('x-gzip')) {
      return { buffer: zlib.gunzipSync(rawBuffer), decompressionError: null };
    }
    if (enc.includes('deflate')) {
      return { buffer: zlib.inflateSync(rawBuffer), decompressionError: null };
    }
    return { buffer: rawBuffer, decompressionError: null };
  } catch (err) {
    return { buffer: Buffer.alloc(0), decompressionError: `Failed to decompress ${enc} response: ${err.message}` };
  }
};

const formatRawHeaderPairs = (rawHeaders = []) => {
  if (!Array.isArray(rawHeaders)) return [];
  const pairs = [];
  for (let i = 0; i < rawHeaders.length; i += 2) {
    pairs.push(`${rawHeaders[i]}: ${rawHeaders[i + 1] ?? ''}`);
  }
  return pairs;
};

const pickSafeHeaders = (rawHeaders = {}) => {
  const safe = {};
  const allow = [
    'content-type',
    'content-encoding',
    'content-length',
    'server',
    'cache-control',
    'strict-transport-security',
    'x-frame-options',
    'x-content-type-options',
    'content-security-policy',
    'content-security-policy-report-only',
    'referrer-policy',
    'permissions-policy',
    'cross-origin-opener-policy',
    'cross-origin-resource-policy',
    'cross-origin-embedder-policy',
  ];
  for (const [k, v] of Object.entries(rawHeaders || {})) {
    const lk = String(k).toLowerCase();
    if (allow.includes(lk) && v) {
      safe[lk] = (Array.isArray(v) ? v.join(', ') : String(v)).slice(0, 600);
    }
  }
  return safe;
};

const parseRobotsDisallow = (robotsText = '') => {
  const disallowed = [];
  let applies = false;
  for (const rawLine of String(robotsText).split(/\r?\n/)) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();
    if (field === 'user-agent') {
      const ua = val.toLowerCase();
      applies = ua === '*' || ua.includes('devpulse');
    } else if (field === 'disallow' && applies && val) {
      disallowed.push(val);
    }
  }
  return disallowed;
};

const isPathDisallowed = (pathname, disallowList = []) =>
  disallowList.some((rule) => rule === '/' || pathname.startsWith(rule));

const extractInternalLinksWithSkipped = (html, baseUrl, maxPages = DEFAULT_MAX_PAGES, disallowList = []) => {
  if (!html || typeof html !== 'string') {
    return { links: [], skippedLinks: [], clientSideRoutes: [], totalDiscovered: 0, spaRoutesSkipped: 0 };
  }
  const base = new URL(baseUrl);
  const $ = cheerio.load(html);
  const seen = new Set();
  const seenHashRoutes = new Set();
  const links = [];
  const skippedLinks = [];
  const clientSideRoutes = [];
  let totalDiscovered = 0;

  $('a[href]').each((_, el) => {
    const rawHref = String($(el).attr('href') || '').trim();
    if (!rawHref || rawHref === '#') return;

    if (rawHref.startsWith('#/') || rawHref.startsWith('/#/')) {
      if (!seenHashRoutes.has(rawHref)) {
        seenHashRoutes.add(rawHref);
        clientSideRoutes.push(rawHref.slice(0, 300));
        if (skippedLinks.length < 30) {
          skippedLinks.push({ url: rawHref.slice(0, 300), reason: 'Client-side hash route (#/...) shares one URL and cannot be crawled separately' });
        }
      }
      return;
    }

    if (rawHref.startsWith('#')) return;

    const lower = rawHref.toLowerCase();
    if (lower.startsWith('mailto:') || lower.startsWith('tel:') || lower.startsWith('javascript:')) {
      if (skippedLinks.length < 30) {
        skippedLinks.push({ url: rawHref.slice(0, 300), reason: 'Non-HTTP link scheme skipped' });
      }
      return;
    }

    try {
      const resolved = new URL(rawHref, base);
      if (!['http:', 'https:'].includes(resolved.protocol)) {
        if (skippedLinks.length < 30) {
          skippedLinks.push({ url: resolved.toString().slice(0, 300), reason: `Unsupported protocol (${resolved.protocol})` });
        }
      } else if (resolved.origin !== base.origin) {
        if (skippedLinks.length < 30) {
          skippedLinks.push({ url: resolved.toString().slice(0, 300), reason: 'External origin restricted by same-origin crawl policy' });
        }
      } else if (resolved.hash && resolved.hash.startsWith('#/')) {
        if (!seenHashRoutes.has(resolved.hash)) {
          seenHashRoutes.add(resolved.hash);
          clientSideRoutes.push(resolved.toString().slice(0, 300));
          if (skippedLinks.length < 30) {
            skippedLinks.push({ url: resolved.toString().slice(0, 300), reason: 'Client-side hash route (#/...) shares one URL' });
          }
        }
      } else if (NON_PAGE_EXTENSION_REGEX.test(resolved.pathname)) {
        if (skippedLinks.length < 30) {
          skippedLinks.push({ url: resolved.toString().slice(0, 300), reason: 'Non-HTML asset extension skipped during page crawl' });
        }
      } else {
        resolved.hash = '';
        const normalized = resolved.toString();
        if (normalized !== base.toString() && !seen.has(normalized)) {
          seen.add(normalized);
          if (isPathDisallowed(resolved.pathname, disallowList)) {
            if (skippedLinks.length < 30) {
              skippedLinks.push({ url: normalized.slice(0, 300), reason: 'Disallowed by robots.txt policy' });
            }
          } else {
            totalDiscovered += 1;
            if (links.length < maxPages) {
              links.push(normalized);
            } else if (skippedLinks.length < 30) {
              skippedLinks.push({ url: normalized.slice(0, 300), reason: `Exceeded crawl limit of ${maxPages} pages` });
            }
          }
        }
      }
    } catch {
      if (skippedLinks.length < 30) {
        skippedLinks.push({ url: rawHref.slice(0, 300), reason: 'Malformed URL syntax' });
      }
    }
  });

  return {
    links,
    skippedLinks,
    clientSideRoutes,
    totalDiscovered,
    spaRoutesSkipped: clientSideRoutes.length,
  };
};

const extractInternalLinks = (html, baseUrl, maxPages = DEFAULT_MAX_PAGES) =>
  extractInternalLinksWithSkipped(html, baseUrl, maxPages).links;

/**
 * Inspect HTML using Cheerio + detect SPA root shell and mixed active/media HTTP resources.
 */
const inspectHtmlDocument = (rawHtml, baseUrl) => {
  const html = String(rawHtml || '').replace(/^\uFEFF/, '');
  const hasDoctype = /^(?:\s|<!--[\s\S]*?-->)*<!doctype\b/i.test(html);
  const $ = cheerio.load(html);

  const htmlEl = $('html').first();
  const hasHtml = htmlEl.length > 0;
  const htmlLang = String(htmlEl.attr('lang') || '').trim();
  const hasHead = $('head').length > 0;
  const hasBody = $('body').length > 0;

  let titleEl = $('head title').first();
  if (titleEl.length === 0) {
    titleEl = $('title').not('svg title').first();
  }
  const titleText = titleEl.length > 0 ? titleEl.text().replace(/\s+/g, ' ').trim() : '';

  let metaDescriptionContent = null;
  let hasMetaDescriptionTag = false;
  let viewportContent = null;
  let hasViewportTag = false;

  $('meta').each((_, el) => {
    const nameAttr = String($(el).attr('name') || '').trim().toLowerCase();
    const contentAttr = $(el).attr('content');
    if (nameAttr === 'description') {
      hasMetaDescriptionTag = true;
      if (typeof contentAttr === 'string' && contentAttr.trim().length > 0 && metaDescriptionContent === null) {
        metaDescriptionContent = contentAttr.replace(/\s+/g, ' ').trim();
      }
    } else if (nameAttr === 'viewport') {
      hasViewportTag = true;
      if (typeof contentAttr === 'string' && contentAttr.trim().length > 0 && viewportContent === null) {
        viewportContent = contentAttr.replace(/\s+/g, ' ').trim();
      }
    }
  });

  // Canonical link
  let canonicalHref = null;
  $('link[rel]').each((_, el) => {
    const rels = String($(el).attr('rel') || '').toLowerCase().split(/\s+/);
    if (rels.includes('canonical') && canonicalHref === null) {
      const href = String($(el).attr('href') || '').trim();
      if (href) canonicalHref = href;
    }
  });

  // Images: count img missing alt ATTRIBUTE (alt="" is valid decorative!)
  const base = new URL(baseUrl);
  const seenImg = new Set();
  const imageUrls = [];
  let totalImgCount = 0;
  let missingAltCount = 0;

  $('img').each((_, el) => {
    totalImgCount += 1;
    const alt = $(el).attr('alt');
    if (alt === undefined) {
      missingAltCount += 1;
    }
    const rawSrc = String($(el).attr('src') || '').trim();
    if (rawSrc && !rawSrc.startsWith('data:')) {
      try {
        const resolved = new URL(rawSrc, base);
        if (resolved.origin === base.origin && ['http:', 'https:'].includes(resolved.protocol)) {
          const clean = resolved.toString();
          if (!seenImg.has(clean) && imageUrls.length < 10) {
            seenImg.add(clean);
            imageUrls.push(clean);
          }
        }
      } catch {
        // Ignore unparseable image src
      }
    }
  });

  // Mixed content: script, link[rel=stylesheet], img, iframe, source, video, audio (NOT a[href])
  const mixedResources = [];
  $('script[src], link[href], img[src], iframe[src], source[src], video[src], audio[src]').each((_, el) => {
    const tagName = el.tagName?.toLowerCase() || '';
    if (tagName === 'link') {
      const rel = String($(el).attr('rel') || '').toLowerCase();
      if (!rel.includes('stylesheet')) return;
    }
    const attrVal = String($(el).attr('src') || $(el).attr('href') || '').trim();
    if (/^http:\/\//i.test(attrVal)) {
      mixedResources.push(`${tagName}: ${attrVal.slice(0, 150)}`);
    }
  });

  // SPA shell heuristic: near-empty root mount + script bundle tags
  const rootMounts = $('#root, #app, #__next, #__nuxt');
  const scriptSrcCount = $('script[src]').length;
  const visibleBodyClone = $('body').clone();
  visibleBodyClone.find('script, style, noscript').remove();
  const visibleText = visibleBodyClone.text().replace(/\s+/g, ' ').trim();
  const visibleTextLen = visibleText.length;
  const rootMountEmpty = rootMounts.length > 0 && rootMounts.text().trim().length <= 120;
  const spa = scriptSrcCount > 0 && (rootMountEmpty || visibleTextLen <= 120);

  return {
    hasDoctype,
    hasHtml,
    hasHead,
    hasBody,
    htmlLang,
    hasTitleTag: titleEl.length > 0,
    titleText,
    hasMetaDescriptionTag,
    metaDescriptionContent,
    hasViewportTag,
    viewportContent,
    canonicalHref,
    totalImgCount,
    missingAltCount,
    imageUrls,
    mixedResources,
    spa,
    visibleText: visibleText.slice(0, 3000),
  };
};

/**
 * Optional Playwright rendered DOM capture behind env flag ENABLE_RENDERED_CHECKS=true.
 */
const tryRenderedDomInspect = async (targetUrl, htmlUrlBase) => {
  if (process.env.ENABLE_RENDERED_CHECKS !== 'true') return null;
  try {
    const pw = await import('playwright').catch(() => null);
    if (!pw?.chromium) return null;
    const browser = await pw.chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 10000 });
      const renderedHtml = await page.content();
      return inspectHtmlDocument(renderedHtml, htmlUrlBase);
    } finally {
      await browser.close();
    }
  } catch {
    return null;
  }
};

/**
 * Single HTTP/HTTPS request pinned to validated IP with monotonic hrtime phases,
 * 10s timeout, 2MB body cap, compressed + decoded sizes, and getPeerCertificate(true) + checkServerIdentity.
 */
const performPinnedRequest = ({
  url,
  resolvedIp,
  family,
  method = 'GET',
  headers = {},
  body = '',
  timeoutMs = DEFAULT_TIMEOUT_MS,
  rejectUnauthorized = true,
  readBody = true,
  signal = null,
}) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    return reject(Object.assign(new Error('Check cancelled by user'), { code: 'ABORT_ERR' }));
  }

  const isHttps = url.protocol === 'https:';
  const transport = isHttps ? https : http;
  const startNs = process.hrtime.bigint();
  let lookupNs = null;
  let connectNs = null;
  let secureConnectNs = null;
  let responseNs = null;

  const pinnedLookup = (hostname, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    if (options && options.all) {
      return cb(null, [{ address: resolvedIp, family }]);
    }
    return cb(null, resolvedIp, family);
  };

  const mergedHeaders = {
    'User-Agent': 'DevPulse-Monitor/2.0 (+https://devpulse.local)',
    Accept: 'application/json, text/html, application/xhtml+xml;q=0.9, */*;q=0.8',
    'Accept-Encoding': 'gzip, deflate, br',
    ...headers,
  };

  const hasBody = Boolean(body) && !['GET', 'HEAD'].includes(method.toUpperCase());
  if (hasBody && !Object.keys(mergedHeaders).some((k) => k.toLowerCase() === 'content-length')) {
    mergedHeaders['Content-Length'] = Buffer.byteLength(body, 'utf8');
  }

  const requestOptions = {
    protocol: url.protocol,
    hostname: url.hostname,
    port: url.port || (isHttps ? 443 : 80),
    path: `${url.pathname || '/'}${url.search || ''}`,
    method,
    agent: false, // Force fresh socket per request so TCP/TLS & multi-sample measurements are genuine
    timeout: timeoutMs,
    lookup: pinnedLookup,
    headers: mergedHeaders,
  };

  if (isHttps) {
    if (!net.isIP(url.hostname)) {
      requestOptions.servername = url.hostname;
    }
    requestOptions.rejectUnauthorized = rejectUnauthorized;
  }

  let settled = false;
  let onAbort;

  const overallTimer = setTimeout(() => {
    if (!settled) {
      settled = true;
      req.destroy(Object.assign(new Error('Website request timed out'), { code: 'ETIMEDOUT' }));
    }
  }, timeoutMs + 500);

  const finish = (fn, arg) => {
    if (settled) return;
    settled = true;
    clearTimeout(overallTimer);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
    fn(arg);
  };

  const req = transport.request(requestOptions, (res) => {
    responseNs = process.hrtime.bigint();
    const contentType = String(res.headers['content-type'] || '').toLowerCase();
    const contentEncoding = String(res.headers['content-encoding'] || '').toLowerCase() || 'identity';
    const location = res.headers.location || null;

    let sslInfo = null;
    if (isHttps && res.socket && typeof res.socket.getPeerCertificate === 'function') {
      const cert = res.socket.getPeerCertificate(true);
      const hasCert = Boolean(cert && Object.keys(cert).length > 0);
      if (hasCert) {
        const authErr = res.socket.authorizationError || null;
        const issuer = cert.issuer?.O || cert.issuer?.CN || null;
        const subject = cert.subject?.CN || cert.subject?.O || null;
        const sans = cert.subjectaltname
          ? String(cert.subjectaltname).split(',').map((s) => s.trim()).filter(Boolean)
          : [];
        const protocol = typeof res.socket.getProtocol === 'function' ? res.socket.getProtocol() : null;
        const identityErr = tls.checkServerIdentity(url.hostname.replace(/^\[|\]$/g, ''), cert);
        const hostnameMatched = !identityErr
          && !String(authErr || '').includes('ALTNAME')
          && !String(authErr || '').includes('HOSTNAME');
        const selfSigned = String(authErr || '').includes('SELF_SIGNED')
          || (cert.issuer && cert.subject && JSON.stringify(cert.issuer) === JSON.stringify(cert.subject));

        sslInfo = {
          inspected: true,
          authorized: res.socket.authorized !== false && !identityErr,
          authorizationError: authErr || identityErr?.code || identityErr?.message || null,
          issuer,
          subject,
          sans,
          protocol,
          validFrom: cert.valid_from ? new Date(cert.valid_from) : null,
          validTo: cert.valid_to ? new Date(cert.valid_to) : null,
          selfSigned,
          hostnameMatched,
        };
      }
    }

    const buildTimings = (endNs) => {
      const tcpMs = connectNs ? hrDiffMs(connectNs, lookupNs || startNs) : 0;
      const tlsMs = isHttps && secureConnectNs && connectNs ? hrDiffMs(secureConnectNs, connectNs) : 0;
      const rawTtfb = hrDiffMs(responseNs, startNs);
      const rawTotal = hrDiffMs(endNs, startNs);
      const ttfbMs = Math.max(rawTtfb, Number((tcpMs + tlsMs).toFixed(1)));
      const totalMs = Math.max(rawTotal, ttfbMs);
      return {
        dnsMs: 0,
        tcpMs,
        tlsMs,
        ttfbMs,
        totalMs,
        // Backward compatible aliases
        dnsLookupMs: 0,
        tcpConnectMs: tcpMs,
        tlsHandshakeMs: isHttps ? tlsMs : null,
        totalResponseMs: totalMs,
      };
    };

    if (!readBody || method === 'HEAD' || !isTextInspectableContentType(contentType)) {
      const unsupportedContentType = Boolean(readBody && method !== 'HEAD' && !isTextInspectableContentType(contentType));
      res.resume();
      const endNs = process.hrtime.bigint();
      const timings = buildTimings(endNs);
      const headerLen = Number(res.headers['content-length']);
      const wireBytes = Number.isFinite(headerLen) ? headerLen : 0;
      return finish(resolve, {
        statusCode: res.statusCode,
        statusMessage: res.statusMessage || '',
        headers: res.headers,
        rawHeaders: res.rawHeaders || [],
        location,
        contentType,
        contentEncoding,
        responseTime: Math.round(timings.totalMs),
        timings,
        responseSizeBytes: wireBytes,
        compressedSizeBytes: wireBytes,
        decodedSizeBytes: wireBytes,
        unsupportedContentType,
        bodyTruncated: false,
        decompressionError: null,
        body: '',
        sslInfo,
      });
    }

    const chunks = [];
    let totalBytes = 0;
    let bodyTruncated = false;

    res.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes <= MAX_BODY_BYTES) {
        chunks.push(chunk);
      } else {
        bodyTruncated = true;
        res.destroy();
      }
    });

    const finalizeBody = () => {
      const endNs = process.hrtime.bigint();
      const timings = buildTimings(endNs);
      const rawBuffer = Buffer.concat(chunks);
      const { buffer: decodedBuf, decompressionError } = decompressBuffer(rawBuffer, contentEncoding);
      const charset = extractCharset(contentType);

      return finish(resolve, {
        statusCode: res.statusCode,
        statusMessage: res.statusMessage || '',
        headers: res.headers,
        rawHeaders: res.rawHeaders || [],
        location,
        contentType,
        contentEncoding,
        responseTime: Math.round(timings.totalMs),
        timings,
        responseSizeBytes: totalBytes,
        compressedSizeBytes: totalBytes,
        decodedSizeBytes: decodedBuf.length,
        unsupportedContentType: false,
        bodyTruncated,
        decompressionError,
        body: decompressionError ? '' : decodedBuf.toString(charset),
        sslInfo,
      });
    };

    res.on('end', finalizeBody);
    res.on('close', finalizeBody);
    res.on('error', (err) => finish(reject, err));
  });

  req.on('socket', (socket) => {
    socket.on('lookup', () => { lookupNs = process.hrtime.bigint(); });
    socket.on('connect', () => { connectNs = process.hrtime.bigint(); });
    socket.on('secureConnect', () => { secureConnectNs = process.hrtime.bigint(); });
  });

  onAbort = () => {
    req.destroy(Object.assign(new Error('Check cancelled by user'), { code: 'ABORT_ERR' }));
  };
  if (signal) signal.addEventListener('abort', onAbort, { once: true });

  req.on('timeout', () => {
    req.destroy(Object.assign(new Error('Connection timed out'), { code: 'ETIMEDOUT' }));
  });

  req.on('error', (err) => finish(reject, err));
  if (hasBody) req.write(body);
  req.end();
});

const isTlsCertificateError = (error) => {
  const code = String(error?.code || '');
  return (
    code.startsWith('CERT_')
    || code.startsWith('ERR_TLS_')
    || code.includes('SELF_SIGNED')
    || code.includes('UNABLE_TO_VERIFY')
    || code.includes('DEPTH_ZERO')
    || code.includes('HOSTNAME')
  );
};

/**
 * Manual hop-by-hop redirect follower (max 5 hops) with SSRF re-validation on every hop.
 */
const fetchWithSafeRedirects = async (rawUrl, deps, reqOpts = {}) => {
  let currentUrl = normalizeInputUrl(rawUrl);
  let redirects = 0;
  const redirectChain = [];
  let totalDnsMs = 0;
  let dnsMeasured = false;

  while (redirects <= MAX_REDIRECTS) {
    const parsedHost = new URL(currentUrl).hostname.replace(/^\[|\]$/g, '');
    const dnsStart = process.hrtime.bigint();
    const target = await deps.validateTarget(currentUrl);
    if (!net.isIP(parsedHost)) {
      totalDnsMs += hrDiffMs(process.hrtime.bigint(), dnsStart);
      dnsMeasured = true;
    }

    let response;
    let tlsError = null;

    try {
      response = await deps.requestFn({
        url: target.url,
        resolvedIp: target.resolvedIp,
        family: target.family,
        method: reqOpts.method || 'GET',
        headers: reqOpts.headers || {},
        body: reqOpts.body || '',
        timeoutMs: reqOpts.timeoutMs || DEFAULT_TIMEOUT_MS,
        rejectUnauthorized: true,
        readBody: reqOpts.readBody !== false,
        signal: reqOpts.signal || null,
      });
    } catch (err) {
      if (target.url.protocol === 'https:' && isTlsCertificateError(err)) {
        tlsError = err;
        try {
          response = await deps.requestFn({
            url: target.url,
            resolvedIp: target.resolvedIp,
            family: target.family,
            method: reqOpts.method || 'GET',
            headers: reqOpts.headers || {},
            body: reqOpts.body || '',
            timeoutMs: reqOpts.timeoutMs || DEFAULT_TIMEOUT_MS,
            rejectUnauthorized: false,
            readBody: reqOpts.readBody !== false,
            signal: reqOpts.signal || null,
          });
          if (response.sslInfo) {
            response.sslInfo.authorized = false;
            response.sslInfo.authorizationError = err.code || err.message;
          } else {
            response.sslInfo = {
              inspected: false,
              authorized: false,
              authorizationError: err.code || err.message,
              issuer: null,
              subject: null,
              sans: [],
              protocol: null,
              validFrom: null,
              validTo: null,
              selfSigned: String(err.code || '').includes('SELF_SIGNED'),
              hostnameMatched: !String(err.code || '').includes('ALTNAME') && !String(err.code || '').includes('HOSTNAME'),
            };
          }
        } catch {
          throw err;
        }
      } else {
        throw err;
      }
    }

    if (response.timings && dnsMeasured) {
      const dnsAdd = Number(totalDnsMs.toFixed(1));
      response.timings.dnsMs = dnsAdd;
      response.timings.dnsLookupMs = dnsAdd;
      response.timings.ttfbMs = Number(((response.timings.ttfbMs || 0) + dnsAdd).toFixed(1));
      response.timings.totalMs = Number(((response.timings.totalMs || 0) + dnsAdd).toFixed(1));
      response.timings.totalResponseMs = response.timings.totalMs;
      response.responseTime = Math.round(response.timings.totalMs);
    }

    if (REDIRECT_STATUSES.has(response.statusCode) && response.location && reqOpts.followRedirects !== false) {
      redirects += 1;
      if (redirects > MAX_REDIRECTS) {
        const err = new Error(`Redirect loop or chain exceeded maximum of ${MAX_REDIRECTS} hops.`);
        err.statusCode = 502;
        err.code = 'TOO_MANY_REDIRECTS';
        throw err;
      }
      const nextUrl = new URL(response.location, target.url).toString();
      redirectChain.push({
        url: target.url.toString(),
        from: target.url.toString(),
        to: nextUrl,
        status: response.statusCode,
        statusCode: response.statusCode,
        location: nextUrl,
      });
      currentUrl = nextUrl;
      continue;
    }

    return { target, response, tlsError, redirectChain };
  }

  const err = new Error('Maximum redirect limit reached.');
  err.statusCode = 400;
  throw err;
};

/**
 * Evaluate TLS using daysLeft = Math.floor((validTo - now) / 86400000) & tls.checkServerIdentity.
 */
const evaluateSsl = async (finalUrl, response) => {
  const checkedAt = new Date();

  if (finalUrl.protocol === 'http:') {
    return {
      sslStatus: 'Not Applicable (HTTP)',
      sslIssuer: null,
      sslExpiryDate: null,
      sslDetails: 'Website uses unencrypted HTTP instead of HTTPS.',
      tlsDetails: {
        inspected: false,
        trusted: null,
        hostnameMatched: null,
        selfSigned: null,
        expired: null,
        issuer: null,
        subject: null,
        sans: [],
        protocol: null,
        validFrom: null,
        validTo: null,
        daysLeft: null,
        daysRemaining: null,
        checkedAt,
        authorizationError: null,
        inspectionError: null,
      },
    };
  }

  if (response?.sslInfo) {
    const info = response.sslInfo;
    const validFrom = info.validFrom && !Number.isNaN(new Date(info.validFrom).getTime()) ? new Date(info.validFrom) : null;
    const validTo = info.validTo && !Number.isNaN(new Date(info.validTo).getTime()) ? new Date(info.validTo) : null;
    const daysLeft = validTo ? Math.floor((validTo.getTime() - checkedAt.getTime()) / 86400000) : null;
    const expired = daysLeft !== null ? daysLeft < 0 : String(info.authorizationError || '').includes('EXPIRED');
    const hostnameMatched = info.hostnameMatched !== undefined ? info.hostnameMatched : info.authorized;
    const selfSigned = Boolean(info.selfSigned);

    const tlsDetails = {
      inspected: info.inspected !== false,
      trusted: Boolean(info.authorized),
      hostnameMatched,
      selfSigned,
      expired,
      issuer: info.issuer || null,
      subject: info.subject || null,
      sans: Array.isArray(info.sans) ? info.sans : [],
      protocol: info.protocol || null,
      validFrom,
      validTo,
      daysLeft,
      daysRemaining: daysLeft,
      checkedAt,
      authorizationError: info.authorizationError || null,
      inspectionError: null,
    };

    if (!info.authorized || expired || hostnameMatched === false) {
      let reason = info.authorizationError
        ? `Certificate validation failed (${info.authorizationError}).`
        : 'TLS certificate is not trusted.';
      if (expired) reason = `SSL certificate expired${validTo ? ` on ${validTo.toISOString().slice(0, 10)}` : ''}.`;
      else if (selfSigned) reason = `Self-signed SSL certificate is not trusted by public CAs (${info.authorizationError || 'SELF_SIGNED'}).`;
      else if (hostnameMatched === false) reason = `Certificate hostname does not match ${finalUrl.hostname} (${info.authorizationError || 'HOSTNAME_MISMATCH'}).`;

      return {
        sslStatus: 'Invalid',
        sslIssuer: info.issuer || null,
        sslExpiryDate: validTo,
        sslDetails: reason,
        tlsDetails,
      };
    }

    if (daysLeft !== null && daysLeft < 30) {
      return {
        sslStatus: 'Expiring Soon',
        sslIssuer: info.issuer || null,
        sslExpiryDate: validTo,
        sslDetails: `SSL certificate expires in ${daysLeft} day(s) (${validTo.toISOString().slice(0, 10)}).`,
        tlsDetails,
      };
    }

    return {
      sslStatus: 'Valid',
      sslIssuer: info.issuer || null,
      sslExpiryDate: validTo,
      sslDetails: validTo
        ? `Trusted HTTPS certificate issued by ${info.issuer || 'CA'} (${daysLeft} days left, expires ${validTo.toISOString().slice(0, 10)}).`
        : 'Trusted HTTPS TLS handshake succeeded.',
      tlsDetails,
    };
  }

  return {
    sslStatus: 'Unavailable',
    sslIssuer: null,
    sslExpiryDate: null,
    sslDetails: 'TLS peer certificate could not be inspected from the connection.',
    tlsDetails: {
      inspected: false,
      trusted: null,
      hostnameMatched: null,
      selfSigned: null,
      expired: null,
      issuer: null,
      subject: null,
      sans: [],
      protocol: null,
      validFrom: null,
      validTo: null,
      daysLeft: null,
      daysRemaining: null,
      checkedAt,
      authorizationError: null,
      inspectionError: 'TLS peer certificate unavailable from transport socket.',
    },
  };
};

const computeMedianMinMax = (values = []) => {
  const nums = values.filter((v) => v !== null && v !== undefined && Number.isFinite(v)).sort((a, b) => a - b);
  if (nums.length === 0) return { median: null, min: null, max: null };
  const mid = Math.floor(nums.length / 2);
  const median = nums.length % 2 === 1 ? nums[mid] : Number(((nums[mid - 1] + nums[mid]) / 2).toFixed(1));
  return { median, min: nums[0], max: nums[nums.length - 1] };
};

const checkSingleInternalUrl = async (linkUrl, deps, { sslInvalid, signal }) => {
  try {
    const firstTarget = await deps.validateTarget(linkUrl);
    let res = await deps.requestFn({
      url: firstTarget.url,
      resolvedIp: firstTarget.resolvedIp,
      family: firstTarget.family,
      method: 'HEAD',
      timeoutMs: 5000,
      rejectUnauthorized: !sslInvalid,
      readBody: false,
      signal,
    });
    if (res.statusCode === 405 || res.statusCode === 501) {
      res = await deps.requestFn({
        url: firstTarget.url,
        resolvedIp: firstTarget.resolvedIp,
        family: firstTarget.family,
        method: 'GET',
        timeoutMs: 5000,
        rejectUnauthorized: !sslInvalid,
        readBody: false,
        signal,
      });
    }

    let finalUrl = linkUrl;
    let redirected = false;
    if (REDIRECT_STATUSES.has(res.statusCode) && res.location) {
      redirected = true;
      const followed = await fetchWithSafeRedirects(linkUrl, deps, {
        method: 'HEAD',
        timeoutMs: 5000,
        readBody: false,
        signal,
      }).catch(() => null);
      if (followed?.response) {
        res = followed.response;
        finalUrl = followed.target.url.toString();
      }
    }

    const ok = res.statusCode < 400;
    return {
      url: linkUrl,
      finalUrl,
      statusCode: res.statusCode,
      statusMessage: res.statusMessage || '',
      ok,
      redirected,
      responseTime: res.responseTime,
      error: ok ? '' : `HTTP ${res.statusCode}${res.statusMessage ? ` ${res.statusMessage}` : ''}`,
    };
  } catch (linkErr) {
    if (linkErr.code === 'ABORT_ERR') throw linkErr;
    return {
      url: linkUrl,
      finalUrl: '',
      statusCode: null,
      statusMessage: '',
      ok: false,
      redirected: false,
      responseTime: null,
      error: linkErr.code || linkErr.message || 'Request failed',
    };
  }
};

/**
 * Helper to create a strictly compliant Check object.
 */
const makeCheck = ({
  id,
  title,
  category,
  status,
  severity = 'low',
  observed,
  expected,
  evidence,
  rawHeaders = [],
  method,
  plainExplanation,
  whyItMatters,
  fix = '',
  fixKey = null,
  reproduceCommand = '',
  target,
}) => {
  const fixMeta = fixKey ? getFixInfo(fixKey) : null;
  return {
    id,
    title,
    category,
    status,
    severity: fixMeta?.severity || severity,
    observed: String(observed ?? ''),
    expected: String(expected ?? ''),
    evidence: String(evidence || observed || 'No additional evidence recorded.'),
    rawHeaders,
    method,
    plainExplanation,
    whyItMatters: fixMeta?.whyItMatters || whyItMatters,
    fix: fix || fixMeta?.fix || '',
    fixKey: fixMeta ? fixKey : null,
    fixSnippets: fixMeta?.snippets || null,
    cautionNote: fixMeta?.cautionNote || '',
    reproduceCommand,
    checkedAt: new Date(),
    target,
  };
};

const computeVerdictAndSentence = (summary) => {
  if (summary.notVerified > 0) {
    return {
      verdict: 'Partially verified',
      verdictSentence: `${summary.notVerified} check(s) could not be completed (${summary.issues} issue(s), ${summary.warnings} warning(s) found so far).`,
    };
  }
  if (summary.issues > 0 || summary.warnings > 0) {
    const parts = [];
    if (summary.issues > 0) parts.push(`${summary.issues} issue${summary.issues === 1 ? '' : 's'}`);
    if (summary.warnings > 0) parts.push(`${summary.warnings} warning${summary.warnings === 1 ? '' : 's'}`);
    return {
      verdict: 'Issues found',
      verdictSentence: `Found ${parts.join(' and ')}. Review what each issue is and how to solve it below.`,
    };
  }
  return {
    verdict: 'No issue',
    verdictSentence: 'No issue detected. All checked availability, TLS, page essentials, and links passed cleanly.',
  };
};

const buildLegacyCompatFields = (report, extra = {}) => {
  const scanStatus = !report.isAvailable
    ? 'Unreachable'
    : (report.httpStatusCode >= 500 || report.tls?.status === 'Invalid' || report.summary.issues > 0)
      ? (report.httpStatusCode >= 500 || report.tls?.status === 'Invalid' ? 'Critical' : 'Warning')
      : report.summary.warnings > 0
        ? 'Warning'
        : 'Healthy';

  const detectedIssues = report.checks
    .filter((c) => c.status === STATUS.ISSUE)
    .map((c) => `${c.title}: ${c.plainExplanation}`);

  const recommendations = report.checks
    .filter((c) => (c.status === STATUS.ISSUE || c.status === STATUS.WARNING) && c.fix)
    .map((c) => c.fix);

  return {
    url: report.url,
    websiteUrl: report.url,
    finalUrl: report.finalUrl,
    scanStatus,
    isAvailable: report.isAvailable,
    httpStatusCode: report.httpStatusCode,
    httpStatusMessage: report.httpStatusMessage,
    responseTime: report.timings?.totalMedianMs ?? null,
    responseCategory: categorizeResponseTime(report.timings?.totalMedianMs ?? null),
    sslStatus: report.tls?.sslStatus || 'Unavailable',
    sslIssuer: report.tls?.issuer || null,
    sslExpiryDate: report.tls?.validTo || null,
    sslDetails: report.tls?.details || '',
    responseHeaders: report.rawResponseHeaders || {},
    pagesChecked: report.crawl?.pagesChecked ?? 0,
    brokenLinks: report.crawl?.brokenLinks ?? 0,
    successfulPages: report.crawl?.successfulPages ?? 0,
    checkedLinks: report.crawl?.checkedLinks || [],
    skippedLinks: report.crawl?.skippedLinks || [],
    detectedIssues,
    recommendations,
    ...extra,
  };
};

/**
 * Full website check engine adhering strictly to Sections 1-8.
 */
const scanWebsite = async (rawInputUrl, options = {}, customDeps = {}) => {
  const rawUrl = normalizeInputUrl(rawInputUrl);
  const maxPages = Math.min(DEFAULT_MAX_PAGES, Math.max(1, Number(options.maxPages) || DEFAULT_MAX_PAGES));
  const latencyThresholdMs = Number(options.latencyThresholdMs || SLOW_THRESHOLD_MS);
  const sampleCount = Math.min(3, Math.max(1, Number(options.samples || TIMING_SAMPLES)));
  const emitProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};

  const deps = {
    validateTarget: customDeps.validateTarget || validatePublicScanTarget,
    requestFn: customDeps.requestFn || performPinnedRequest,
  };

  emitProgress('dns', 'Validating URL and resolving DNS safely...', 10);
  // Throws 400 directly on SSRF/blocked address or invalid syntax; DNS failure returns NOT_VERIFIED structured report or throws based on caller?
  // Note: validateTarget throws 400 for blocked/invalid; catch DNS errors cleanly below if desired
  let initialTarget;
  try {
    initialTarget = await deps.validateTarget(rawUrl);
  } catch (preErr) {
    const { errorCode, label } = classifyNetworkFailure(preErr);
    if (errorCode === 'BLOCKED_ADDRESS') {
      throw preErr;
    }
    // DNS resolution failed -> NOT_VERIFIED checks & Partially verified report!
    const checkedAt = new Date();
    const checks = [
      makeCheck({
        id: 'availability',
        title: 'Website Reachability (DNS)',
        category: 'Availability and speed',
        status: STATUS.NOT_VERIFIED,
        severity: 'high',
        observed: label,
        expected: 'Resolvable public IPv4/IPv6 DNS record',
        evidence: preErr.message,
        method: 'raw response header',
        plainExplanation: `Domain name could not be resolved (${preErr.message}).`,
        whyItMatters: 'Visitors cannot open your website if its domain name fails DNS lookup.',
        fix: 'Verify DNS A/AAAA records and nameserver configuration.',
        reproduceCommand: `nslookup ${(() => { try { return new URL(rawUrl).hostname; } catch { return rawUrl; } })()}`,
        target: rawUrl,
      }),
      ...['tls_certificate', 'http_https_redirect', 'header_strict_transport_security', 'html_title', 'internal_links'].map((id) =>
        makeCheck({
          id,
          title: id.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()),
          category: id.startsWith('tls') ? 'Security certificate' : id.startsWith('header') ? 'Security headers' : id.startsWith('html') ? 'SEO and HTML' : 'Availability and speed',
          status: STATUS.NOT_VERIFIED,
          severity: 'medium',
          observed: 'NOT_VERIFIED',
          expected: 'Completed check',
          evidence: `Skipped because DNS resolution failed: ${preErr.message}`,
          method: 'raw response header',
          plainExplanation: 'Could not run because the domain name failed DNS resolution.',
          whyItMatters: 'Checks cannot inspect a server without an IP address.',
          target: rawUrl,
        }),
      ),
    ];
    const summary = computeSummaryFromChecks(checks);
    const { verdict, verdictSentence } = computeVerdictAndSentence(summary);
    const report = {
      url: rawUrl,
      finalUrl: rawUrl,
      checkedAt,
      scannerVersion: SCANNER_VERSION,
      isAvailable: false,
      httpStatusCode: null,
      httpStatusMessage: '',
      contentType: '',
      spa: false,
      renderMethod: 'parsed HTML',
      verdict,
      verdictSentence,
      summary,
      checks,
      securityHeaders: [],
      rawResponseHeaders: {},
      rawHeaderPairs: [],
      timings: { dnsMs: null, tcpMs: null, tlsMs: null, ttfbMs: null, totalMs: null, samples: [] },
      tls: { inspected: false, sslStatus: 'Unavailable', details: preErr.message },
      redirects: { count: 0, chain: [], httpRedirectCheck: null },
      crawl: { pagesChecked: 0, successfulPages: 0, brokenLinks: 0, checkedLinks: [], skippedLinks: [], clientSideRoutes: [], spaRoutesSkipped: 0 },
      crawlSummary: { totalImages: 0 },
      footerDisclosure: FOOTER_DISCLOSURE,
    };
    const validation = validateReport(report);
    return {
      ...buildLegacyCompatFields(report, { errorCode, errorMessage: preErr.message }),
      report,
      validation,
      scannerVersion: SCANNER_VERSION,
    };
  }

  emitProgress('connecting', `Connecting to ${initialTarget.hostname}...`, 25);

  let finalTarget;
  let homepageResponse;
  let redirectChain = [];

  try {
    const result = await fetchWithSafeRedirects(rawUrl, deps, {
      timeoutMs: options.timeoutMs || DEFAULT_TIMEOUT_MS,
      signal: options.signal || null,
    });
    finalTarget = result.target;
    homepageResponse = result.response;
    redirectChain = result.redirectChain || [];
  } catch (err) {
    if (err.code === 'ABORT_ERR') throw err;
    const { errorCode, label } = classifyNetworkFailure(err);
    if (err.statusCode === 400 && errorCode === 'BLOCKED_ADDRESS') {
      throw err;
    }

    const isLoop = err.code === 'TOO_MANY_REDIRECTS';
    const checkedAt = new Date();
    const checks = [
      makeCheck({
        id: 'availability',
        title: isLoop ? 'Redirect Chain Limit' : 'Website Reachability',
        category: 'Availability and speed',
        status: isLoop ? STATUS.ISSUE : STATUS.NOT_VERIFIED,
        severity: 'high',
        observed: isLoop ? `>${MAX_REDIRECTS} redirects` : label,
        expected: 'Reachable HTTP/HTTPS response within 5 redirects and 10s',
        evidence: err.message,
        method: 'raw response header',
        plainExplanation: err.message,
        whyItMatters: 'If visitors cannot reach the site cleanly, browsers display a connection or redirect error.',
        fix: isLoop ? 'Fix circular redirects between URLs, HTTP/HTTPS, or www/non-www.' : 'Verify web server process, firewall rules, and network connectivity.',
        reproduceCommand: `curl -iL --max-redirs 5 "${rawUrl}"`,
        target: rawUrl,
      }),
    ];

    for (const [id, title, cat] of [
      ['tls_certificate', 'HTTPS Certificate Validity', 'Security certificate'],
      ['header_strict_transport_security', 'Forces HTTPS (HSTS)', 'Security headers'],
      ['header_x_content_type_options', 'Blocks content-type guessing (X-Content-Type-Options)', 'Security headers'],
      ['header_clickjacking_protection', 'Prevents your site being embedded in other sites (clickjacking protection)', 'Security headers'],
      ['html_title', 'Page Title (<title>)', 'SEO and HTML'],
      ['internal_links', 'Internal Link Crawl', 'Links'],
    ]) {
      checks.push(
        makeCheck({
          id,
          title,
          category: cat,
          status: STATUS.NOT_VERIFIED,
          severity: 'medium',
          observed: 'NOT_VERIFIED',
          expected: 'Completed check',
          evidence: `Target failed before check could execute: ${err.message}`,
          method: 'raw response header',
          plainExplanation: `Not verified because the connection failed (${label}).`,
          whyItMatters: 'This check depends on receiving an HTTP response first.',
          target: rawUrl,
        }),
      );
    }

    const summary = computeSummaryFromChecks(checks);
    const { verdict, verdictSentence } = computeVerdictAndSentence(summary);
    const report = {
      url: rawUrl,
      finalUrl: rawUrl,
      checkedAt,
      scannerVersion: SCANNER_VERSION,
      isAvailable: false,
      httpStatusCode: null,
      httpStatusMessage: '',
      contentType: '',
      spa: false,
      renderMethod: 'parsed HTML',
      verdict,
      verdictSentence,
      summary,
      checks,
      securityHeaders: [],
      rawResponseHeaders: {},
      rawHeaderPairs: [],
      timings: { dnsMs: null, tcpMs: null, tlsMs: null, ttfbMs: null, totalMs: null, samples: [] },
      tls: { inspected: false, sslStatus: 'Unavailable', details: err.message },
      redirects: { count: redirectChain.length, chain: redirectChain, httpRedirectCheck: null },
      crawl: { pagesChecked: 0, successfulPages: 0, brokenLinks: 0, checkedLinks: [], skippedLinks: [], clientSideRoutes: [], spaRoutesSkipped: 0 },
      crawlSummary: { totalImages: 0 },
      footerDisclosure: FOOTER_DISCLOSURE,
    };
    const validation = validateReport(report);
    return {
      ...buildLegacyCompatFields(report, { errorCode, errorMessage: err.message }),
      report,
      validation,
      scannerVersion: SCANNER_VERSION,
    };
  }

  // Run additional timing samples (samples 2 & 3) on the final target when healthy reachability succeeds
  const samples = [];
  const s1Timings = homepageResponse.timings || { dnsMs: 0, tcpMs: 0, tlsMs: 0, ttfbMs: homepageResponse.responseTime ?? 0, totalMs: homepageResponse.responseTime ?? 0 };
  samples.push({
    sampleIndex: 1,
    dnsMs: Number(s1Timings.dnsMs ?? 0),
    tcpMs: Number(s1Timings.tcpMs ?? s1Timings.tcpConnectMs ?? 0),
    tlsMs: Number(s1Timings.tlsMs ?? s1Timings.tlsHandshakeMs ?? 0),
    ttfbMs: Number(s1Timings.ttfbMs ?? s1Timings.totalMs ?? 0),
    totalMs: Number(s1Timings.totalMs ?? s1Timings.totalResponseMs ?? homepageResponse.responseTime ?? 0),
  });

  if (!customDeps.requestFn || options.multiSample === true) {
    for (let i = 2; i <= sampleCount; i += 1) {
      try {
        const extra = await deps.requestFn({
          url: finalTarget.url,
          resolvedIp: finalTarget.resolvedIp,
          family: finalTarget.family,
          method: 'GET',
          timeoutMs: options.timeoutMs || DEFAULT_TIMEOUT_MS,
          rejectUnauthorized: homepageResponse.sslInfo?.authorized !== false,
          readBody: true,
          signal: options.signal || null,
        });
        const t = extra.timings || {};
        samples.push({
          sampleIndex: i,
          dnsMs: 0,
          tcpMs: Number(t.tcpMs ?? t.tcpConnectMs ?? 0),
          tlsMs: Number(t.tlsMs ?? t.tlsHandshakeMs ?? 0),
          ttfbMs: Number(t.ttfbMs ?? extra.responseTime ?? 0),
          totalMs: Number(t.totalMs ?? extra.responseTime ?? 0),
        });
      } catch {
        // Ignore transient failure on follow-up latency sample; sample 1 remains valid
      }
    }
  }

  const ttfbStats = computeMedianMinMax(samples.map((s) => s.ttfbMs));
  const totalStats = computeMedianMinMax(samples.map((s) => s.totalMs));
  const timings = {
    dnsMs: samples[0].dnsMs,
    tcpMs: samples[0].tcpMs,
    tlsMs: samples[0].tlsMs,
    ttfbMs: ttfbStats.median,
    ttfbMedianMs: ttfbStats.median,
    ttfbMinMs: ttfbStats.min,
    ttfbMaxMs: ttfbStats.max,
    totalMs: totalStats.median,
    totalMedianMs: totalStats.median,
    totalMinMs: totalStats.min,
    totalMaxMs: totalStats.max,
    coldSample: samples[0],
    samples,
    compressedSizeBytes: homepageResponse.compressedSizeBytes ?? homepageResponse.responseSizeBytes ?? 0,
    decodedSizeBytes: homepageResponse.decodedSizeBytes ?? Buffer.byteLength(homepageResponse.body || '', 'utf8'),
    contentEncoding: homepageResponse.contentEncoding || 'identity',
  };

  const finalUrlStr = finalTarget.url.toString();
  const httpStatusCode = homepageResponse.statusCode;
  const httpStatusMessage = homepageResponse.statusMessage || '';
  const isAvailable = httpStatusCode >= 200 && httpStatusCode < 400;
  const isHttps = finalTarget.url.protocol === 'https:';
  const rawHeaderPairs = formatRawHeaderPairs(homepageResponse.rawHeaders);

  const checks = [];

  // ---------------------------------------------------------------------------
  // 1. AVAILABILITY & SPEED CHECKS
  // ---------------------------------------------------------------------------
  checks.push(
    makeCheck({
      id: 'availability',
      title: 'Website Availability & HTTP Status',
      category: 'Availability and speed',
      status: isAvailable ? STATUS.PASS : STATUS.ISSUE,
      severity: 'high',
      observed: `HTTP ${httpStatusCode} ${httpStatusMessage}`.trim(),
      expected: 'HTTP 200-399 reachable response',
      evidence: `${redirectChain.length} redirect(s) -> ${finalUrlStr} returned HTTP ${httpStatusCode} (${homepageResponse.compressedSizeBytes ?? 0}B wire, ${homepageResponse.decodedSizeBytes ?? 0}B decoded, encoding=${timings.contentEncoding}).`,
      rawHeaders: rawHeaderPairs.slice(0, 12),
      method: 'raw response header',
      plainExplanation: isAvailable
        ? `Your site responded with HTTP ${httpStatusCode}${redirectChain.length ? ` after ${redirectChain.length} redirect(s)` : ''}.`
        : `Your server returned error status HTTP ${httpStatusCode}.`,
      whyItMatters: 'Search engines and visitors treat 4xx/5xx responses as broken or unavailable pages.',
      fix: isAvailable ? '' : `Investigate why ${finalUrlStr} returned HTTP ${httpStatusCode}.`,
      reproduceCommand: `curl -iL "${rawUrl}"`,
      target: finalUrlStr,
    }),
  );

  // Separate check: HTTP -> HTTPS redirect probe on port 80
  let httpRedirectCheck = null;
  const httpProbeUrl = options.httpRedirectProbeUrl
    || ((!finalTarget.url.port || finalTarget.url.port === '443' || finalTarget.url.port === '80')
      ? `http://${finalTarget.url.hostname}/`
      : null);

  if (httpProbeUrl) {
    try {
      const probeTarget = await deps.validateTarget(httpProbeUrl);
      const probeRes = await deps.requestFn({
        url: probeTarget.url,
        resolvedIp: probeTarget.resolvedIp,
        family: probeTarget.family,
        method: 'GET',
        timeoutMs: 5000,
        readBody: false,
        signal: options.signal || null,
      });
      const loc = String(probeRes.location || '');
      const redirectsToHttps = (probeRes.statusCode === 301 || probeRes.statusCode === 308) && /^https:\/\//i.test(loc);
      const tempRedirectToHttps = (probeRes.statusCode === 302 || probeRes.statusCode === 307) && /^https:\/\//i.test(loc);
      httpRedirectCheck = {
        probedUrl: httpProbeUrl,
        statusCode: probeRes.statusCode,
        location: loc,
      };
      checks.push(
        makeCheck({
          id: 'http_https_redirect',
          title: 'HTTP to HTTPS Automatic Redirect',
          category: 'Availability and speed',
          status: redirectsToHttps ? STATUS.PASS : tempRedirectToHttps ? STATUS.WARNING : STATUS.ISSUE,
          severity: 'high',
          observed: loc ? `HTTP ${probeRes.statusCode} -> ${loc}` : `HTTP ${probeRes.statusCode} (no Location header)`,
          expected: 'HTTP 301 or 308 redirecting to https://',
          evidence: `Direct request to ${httpProbeUrl} (redirects disabled) returned HTTP ${probeRes.statusCode}${loc ? ` with Location: ${loc}` : ''}.`,
          method: 'raw response header',
          plainExplanation: redirectsToHttps
            ? `Unencrypted HTTP requests automatically upgrade via permanent ${probeRes.statusCode} redirect.`
            : tempRedirectToHttps
              ? `HTTP upgrades using temporary ${probeRes.statusCode}; prefer permanent 301 or 308.`
              : `HTTP did not return a 301/308 redirect to HTTPS (returned ${probeRes.statusCode}).`,
          whyItMatters: 'People typing your domain without https:// land on unencrypted HTTP unless redirected to HTTPS.',
          fixKey: redirectsToHttps ? null : 'http_https_redirect',
          reproduceCommand: `curl -I "${httpProbeUrl}"`,
          target: httpProbeUrl,
        }),
      );
    } catch (probeErr) {
      httpRedirectCheck = { probedUrl: httpProbeUrl, statusCode: null, location: '', error: probeErr.message };
      checks.push(
        makeCheck({
          id: 'http_https_redirect',
          title: 'HTTP to HTTPS Automatic Redirect',
          category: 'Availability and speed',
          status: STATUS.NOT_VERIFIED,
          severity: 'medium',
          observed: 'NOT_VERIFIED',
          expected: 'HTTP 301 or 308 redirecting to https://',
          evidence: `Could not reach ${httpProbeUrl}: ${probeErr.message}`,
          method: 'raw response header',
          plainExplanation: `Port 80 check failed to connect (${probeErr.message}), so HTTP->HTTPS redirect was not verified.`,
          whyItMatters: 'Visitors typing the bare domain often connect on HTTP first.',
          reproduceCommand: `curl -I "${httpProbeUrl}"`,
          target: httpProbeUrl,
        }),
      );
    }
  } else {
    checks.push(
      makeCheck({
        id: 'http_https_redirect',
        title: 'HTTP to HTTPS Automatic Redirect',
        category: 'Availability and speed',
        status: STATUS.NOT_APPLICABLE,
        severity: 'low',
        observed: `Custom port :${finalTarget.url.port}`,
        expected: 'Standard port 80 HTTP redirect check',
        evidence: 'Skipped port 80 probe on custom non-standard port endpoint.',
        method: 'raw response header',
        plainExplanation: 'Endpoint runs on a custom port, so standard port 80 HTTP redirect does not apply.',
        whyItMatters: 'Standard web browsers only attempt port 80 implicitly.',
        target: finalUrlStr,
      }),
    );
  }

  // Response time check (3 samples)
  const respStatus = timings.totalMedianMs > latencyThresholdMs ? STATUS.WARNING : STATUS.PASS;
  checks.push(
    makeCheck({
      id: 'response_time',
      title: `Page Load Latency (${samples.length} sample${samples.length === 1 ? '' : 's'})`,
      category: 'Availability and speed',
      status: respStatus,
      severity: 'medium',
      observed: `${timings.totalMedianMs} ms median (min ${timings.totalMinMs} / max ${timings.totalMaxMs})`,
      expected: `Median total response <= ${latencyThresholdMs} ms`,
      evidence: `Cold DNS ${timings.dnsMs}ms, TCP ${timings.tcpMs}ms, TLS ${timings.tlsMs}ms, TTFB median ${timings.ttfbMedianMs}ms, Total median ${timings.totalMedianMs}ms across ${samples.length} sample(s).`,
      method: 'raw response header',
      plainExplanation: respStatus === STATUS.PASS
        ? `Page responded in ${timings.totalMedianMs} ms median from this scanner location.`
        : `Page took ${timings.totalMedianMs} ms median, slower than ${latencyThresholdMs} ms threshold.`,
      whyItMatters: 'Slow Time-To-First-Byte delays every script and image on the page.',
      fix: respStatus === STATUS.PASS ? '' : 'Enable CDN/HTTP caching, check upstream queries, and keep gzip/Brotli compression enabled.',
      reproduceCommand: `curl -o /dev/null -s -w "dns:%{time_namelookup}s connect:%{time_connect}s tls:%{time_appconnect}s ttfb:%{time_starttransfer}s total:%{time_total}s\\n" "${finalUrlStr}"`,
      target: finalUrlStr,
    }),
  );

  // Oversized body truncation disclosure
  if (homepageResponse.bodyTruncated) {
    checks.push(
      makeCheck({
        id: 'body_size_limit',
        title: 'HTML Body Size Within 2 MB Inspection Cap',
        category: 'Availability and speed',
        status: STATUS.WARNING,
        severity: 'low',
        observed: `>${(MAX_BODY_BYTES / (1024 * 1024)).toFixed(0)} MB (truncated at 2 MB)`,
        expected: 'HTML document <= 2 MB',
        evidence: 'Transfer exceeded 2 MB safety limit; inspection stopped cleanly to protect scanner memory.',
        method: 'raw response header',
        plainExplanation: 'The page payload is larger than 2 MB, so only the first 2 MB was inspected.',
        whyItMatters: 'Huge HTML documents take longer to download and parse on mobile connections.',
        fix: 'Trim inline scripts/data URIs and keep the initial HTML payload compact.',
        reproduceCommand: `curl -sI "${finalUrlStr}" | grep -i content-length`,
        target: finalUrlStr,
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // 2. SECURITY CERTIFICATE (TLS)
  // ---------------------------------------------------------------------------
  emitProgress('certificate', 'Verifying SSL/TLS certificate chain and protocol...', 45);
  const ssl = await evaluateSsl(finalTarget.url, homepageResponse);
  const tlsData = ssl.tlsDetails;

  let tlsCertStatus = STATUS.PASS;
  if (!isHttps) tlsCertStatus = STATUS.NOT_APPLICABLE;
  else if (!tlsData.inspected) tlsCertStatus = STATUS.NOT_VERIFIED;
  else if (!tlsData.trusted || tlsData.expired || tlsData.hostnameMatched === false) tlsCertStatus = STATUS.ISSUE;
  else if (tlsData.daysLeft !== null && tlsData.daysLeft < 14) tlsCertStatus = STATUS.WARNING;
  else if (tlsData.daysLeft !== null && tlsData.daysLeft < 30) tlsCertStatus = STATUS.INFO;

  checks.push(
    makeCheck({
      id: 'tls_certificate',
      title: 'SSL/TLS Certificate & Hostname Match',
      category: 'Security certificate',
      status: tlsCertStatus,
      severity: 'high',
      observed: !isHttps
        ? 'HTTP (no TLS)'
        : !tlsData.inspected
          ? 'NOT_VERIFIED'
          : `${ssl.sslStatus} (${tlsData.daysLeft ?? '?'} days left)`,
      expected: 'Trusted, unexpired certificate matching hostname with >= 30 days remaining',
      evidence: `Issuer: ${tlsData.issuer || 'N/A'}, Subject: ${tlsData.subject || 'N/A'}, SANs: ${(tlsData.sans || []).slice(0, 6).join(' | ') || 'N/A'}, Valid: ${tlsData.validFrom ? tlsData.validFrom.toISOString().slice(0, 10) : 'N/A'} -> ${tlsData.validTo ? tlsData.validTo.toISOString().slice(0, 10) : 'N/A'}, Protocol: ${tlsData.protocol || 'N/A'}${tlsData.authorizationError ? `, Error: ${tlsData.authorizationError}` : ''}.`,
      method: 'TLS socket',
      plainExplanation: !isHttps
        ? 'Site loaded over plain HTTP, so no TLS certificate was present.'
        : tlsCertStatus === STATUS.ISSUE
          ? ssl.sslDetails
          : tlsCertStatus === STATUS.WARNING
            ? `Certificate expires very soon (${tlsData.daysLeft} days left). Renew immediately.`
            : tlsCertStatus === STATUS.INFO
              ? `Certificate expires in ${tlsData.daysLeft} days; plan renewal soon.`
              : ssl.sslDetails,
      whyItMatters: 'Browsers block visitors with a full-screen warning if a certificate expires, fails trust, or does not match the domain.',
      fix: tlsCertStatus === STATUS.PASS || tlsCertStatus === STATUS.NOT_APPLICABLE || tlsCertStatus === STATUS.INFO
        ? ''
        : 'Install or renew a trusted certificate covering this hostname (for example via Let’s Encrypt or your hosting provider).',
      reproduceCommand: `echo | openssl s_client -servername ${finalTarget.url.hostname} -connect ${finalTarget.url.hostname}:${finalTarget.url.port || 443} 2>/dev/null | openssl x509 -noout -issuer -subject -dates`,
      target: finalUrlStr,
    }),
  );

  // TLS protocol version check (< TLS 1.2 => WARNING)
  let protoStatus = STATUS.PASS;
  const protoUpper = String(tlsData.protocol || '').toUpperCase();
  if (!isHttps) protoStatus = STATUS.NOT_APPLICABLE;
  else if (!protoUpper) protoStatus = STATUS.NOT_VERIFIED;
  else if (protoUpper !== 'TLSV1.2' && protoUpper !== 'TLSV1.3') protoStatus = STATUS.WARNING;

  checks.push(
    makeCheck({
      id: 'tls_protocol',
      title: 'TLS Encryption Version',
      category: 'Security certificate',
      status: protoStatus,
      severity: 'medium',
      observed: !isHttps ? 'HTTP (no TLS)' : (tlsData.protocol || 'NOT_VERIFIED'),
      expected: 'TLSv1.2 or TLSv1.3',
      evidence: `Negotiated socket TLS protocol: ${tlsData.protocol || 'unavailable'}.`,
      method: 'TLS socket',
      plainExplanation: !isHttps
        ? 'Not applicable because site did not use HTTPS.'
        : protoStatus === STATUS.PASS
          ? `Connection negotiated modern ${tlsData.protocol}.`
          : protoStatus === STATUS.WARNING
            ? `Negotiated outdated ${tlsData.protocol}. Upgrade server TLS to TLSv1.2/TLSv1.3.`
            : 'Could not determine negotiated TLS protocol.',
      whyItMatters: 'TLS 1.0 and 1.1 have known cryptographic weaknesses and are rejected by modern browsers.',
      fix: protoStatus === STATUS.WARNING ? 'Enable TLSv1.2 and TLSv1.3 and disable TLSv1.0/1.1 in your web server or CDN settings.' : '',
      reproduceCommand: `openssl s_client -servername ${finalTarget.url.hostname} -connect ${finalTarget.url.hostname}:${finalTarget.url.port || 443} < /dev/null 2>&1 | grep -i protocol`,
      target: finalUrlStr,
    }),
  );

  // ---------------------------------------------------------------------------
  // 3. SECURITY HEADERS
  // ---------------------------------------------------------------------------
  emitProgress('headers', 'Inspecting HTTP security headers...', 60);
  const securityHeaders = evaluateSecurityHeadersPure(homepageResponse.headers, isHttps);

  for (const hdr of securityHeaders) {
    const checkId = `header_${hdr.key.replace(/[^a-z0-9]/g, '_')}`;
    const curlKey = hdr.key === 'clickjacking-protection' ? 'x-frame-options\\|content-security-policy' : hdr.key;
    checks.push(
      makeCheck({
        id: checkId,
        title: hdr.name,
        category: 'Security headers',
        status: hdr.status,
        severity: hdr.severity,
        observed: hdr.observed,
        expected: hdr.expected,
        evidence: `${hdr.technicalName}: observed="${hdr.observed}" (${hdr.plainExplanation})`,
        rawHeaders: rawHeaderPairs.filter((p) =>
          p.toLowerCase().startsWith(hdr.key.split('-')[0])
          || (hdr.key === 'clickjacking-protection' && (/^x-frame-options:/i.test(p) || /^content-security-policy:/i.test(p)))
          || (hdr.key === 'content-security-policy' && /^content-security-policy/i.test(p)),
        ),
        method: 'raw response header',
        plainExplanation: hdr.plainExplanation,
        whyItMatters: '',
        fix: hdr.status === STATUS.PASS || hdr.status === STATUS.NOT_APPLICABLE ? '' : undefined,
        fixKey: hdr.key,
        reproduceCommand: `curl -sI "${finalUrlStr}" | grep -i "${curlKey}"`,
        target: finalUrlStr,
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // 4. HTML & SEO QUALITY + SPA HANDLING
  // ---------------------------------------------------------------------------
  emitProgress('html', 'Parsing HTML document & SEO checks...', 75);
  let htmlFacts = null;
  let spa = false;
  let renderMethod = 'parsed HTML';

  const canParseHtml = !homepageResponse.decompressionError
    && !homepageResponse.unsupportedContentType
    && isHtmlContentType(homepageResponse.contentType)
    && typeof homepageResponse.body === 'string'
    && homepageResponse.body.trim().length > 0
    && httpStatusCode < 500;

  if (homepageResponse.decompressionError || !canParseHtml) {
    const reason = homepageResponse.decompressionError
      ? homepageResponse.decompressionError
      : homepageResponse.unsupportedContentType
        ? `Content-Type "${homepageResponse.contentType}" is not an HTML document.`
        : 'HTML payload unavailable for parsing.';
    const status = homepageResponse.decompressionError || isHtmlContentType(homepageResponse.contentType)
      ? STATUS.NOT_VERIFIED
      : STATUS.NOT_APPLICABLE;

    for (const [id, title] of [
      ['html_doctype', 'HTML5 DOCTYPE Declaration'],
      ['html_lang', 'Page Language (html lang)'],
      ['html_title', 'Page Title (<title>)'],
      ['meta_description', 'Meta Description (Search Snippet)'],
      ['meta_viewport', 'Mobile Viewport Meta Tag'],
      ['canonical_url', 'Canonical Link Tag'],
      ['img_alt', 'Image Alternative Text (alt attribute)'],
      ['broken_images', 'Same-Origin Image Assets'],
      ['mixed_content', 'No Insecure HTTP Resources on HTTPS Page'],
    ]) {
      checks.push(
        makeCheck({
          id,
          title,
          category: 'SEO and HTML',
          status,
          severity: 'low',
          observed: status === STATUS.NOT_APPLICABLE ? 'Non-HTML response' : 'NOT_VERIFIED',
          expected: 'Inspectable HTML document',
          evidence: reason,
          method: 'parsed HTML',
          plainExplanation: reason,
          whyItMatters: 'HTML checks require an inspectable HTML response.',
          target: finalUrlStr,
        }),
      );
    }
  } else {
    htmlFacts = inspectHtmlDocument(homepageResponse.body, finalUrlStr);
    spa = htmlFacts.spa;

    if (spa && process.env.ENABLE_RENDERED_CHECKS === 'true') {
      const rendered = await tryRenderedDomInspect(finalUrlStr, finalUrlStr);
      if (rendered) {
        htmlFacts = rendered;
        renderMethod = 'rendered DOM';
      }
    }

    checks.push(
      makeCheck({
        id: 'html_doctype',
        title: 'HTML5 DOCTYPE Declaration',
        category: 'SEO and HTML',
        status: htmlFacts.hasDoctype ? STATUS.PASS : STATUS.INFO,
        severity: 'low',
        observed: htmlFacts.hasDoctype ? '<!DOCTYPE html> present' : 'Not set',
        expected: '<!DOCTYPE html> at top of HTML document',
        evidence: `Checked start of ${renderMethod}: hasDoctype=${htmlFacts.hasDoctype}.`,
        method: renderMethod,
        plainExplanation: htmlFacts.hasDoctype ? 'HTML5 DOCTYPE declaration is present.' : 'Document lacks <!DOCTYPE html> (optional HTML standard polish).',
        whyItMatters: 'Ensures consistent layout rendering across all browsers.',
        fix: htmlFacts.hasDoctype ? '' : 'Place <!DOCTYPE html> on line 1 of your HTML response.',
        reproduceCommand: `curl -s "${finalUrlStr}" | head -n 5`,
        target: finalUrlStr,
      }),
    );

    checks.push(
      makeCheck({
        id: 'html_lang',
        title: 'Page Language (html lang)',
        category: 'SEO and HTML',
        status: htmlFacts.htmlLang ? STATUS.PASS : STATUS.INFO,
        severity: 'low',
        observed: htmlFacts.htmlLang || 'Not set',
        expected: '<html lang="..."> attribute',
        evidence: `Observed <html lang="${htmlFacts.htmlLang || ''}"> in ${renderMethod}.`,
        method: renderMethod,
        plainExplanation: htmlFacts.htmlLang ? `Language attribute set to "${htmlFacts.htmlLang}".` : '<html> element has no lang attribute (optional accessibility note).',
        whyItMatters: 'Screen readers and translation tools rely on html lang to pronounce text accurately.',
        fix: htmlFacts.htmlLang ? '' : 'Add lang="en" (or your primary language code) to the <html> tag.',
        reproduceCommand: `curl -s "${finalUrlStr}" | grep -i "<html"`,
        target: finalUrlStr,
      }),
    );

    checks.push(
      makeCheck({
        id: 'html_title',
        title: 'Page Title (<title>)',
        category: 'SEO and HTML',
        status: htmlFacts.titleText ? STATUS.PASS : STATUS.ISSUE,
        severity: 'medium',
        observed: htmlFacts.titleText ? htmlFacts.titleText.slice(0, 120) : 'MISSING',
        expected: 'Non-empty <title> element',
        evidence: htmlFacts.titleText ? `Parsed <title>: "${htmlFacts.titleText.slice(0, 140)}"` : `No non-empty <title> element found in ${renderMethod}.`,
        method: renderMethod,
        plainExplanation: htmlFacts.titleText ? `Found title "${htmlFacts.titleText.slice(0, 70)}".` : 'Page is missing a non-empty <title> element.',
        whyItMatters: 'Browser tabs, bookmarks, and search engine results use the page title.',
        fix: htmlFacts.titleText ? '' : 'Add a concise descriptive <title> inside <head>.',
        reproduceCommand: `curl -s "${finalUrlStr}" | grep -i "<title>"`,
        target: finalUrlStr,
      }),
    );

    checks.push(
      makeCheck({
        id: 'meta_description',
        title: 'Meta Description (Search Snippet)',
        category: 'SEO and HTML',
        status: htmlFacts.metaDescriptionContent ? STATUS.PASS : STATUS.INFO,
        severity: 'low',
        observed: htmlFacts.metaDescriptionContent ? htmlFacts.metaDescriptionContent.slice(0, 140) : 'Not set',
        expected: 'Optional <meta name="description">',
        evidence: htmlFacts.metaDescriptionContent ? `Parsed content="${htmlFacts.metaDescriptionContent.slice(0, 150)}"` : `No <meta name="description"> with non-empty content in ${renderMethod}.`,
        method: renderMethod,
        plainExplanation: htmlFacts.metaDescriptionContent ? 'Meta description is present.' : 'No meta description tag set (optional SEO note).',
        whyItMatters: 'Helps search engines show an accurate preview summary beneath your link.',
        fix: htmlFacts.metaDescriptionContent ? '' : 'Add <meta name="description" content="Concise page summary"> inside <head>.',
        reproduceCommand: `curl -s "${finalUrlStr}" | grep -i 'name="description"'`,
        target: finalUrlStr,
      }),
    );

    checks.push(
      makeCheck({
        id: 'meta_viewport',
        title: 'Mobile Viewport Meta Tag',
        category: 'SEO and HTML',
        status: htmlFacts.viewportContent ? STATUS.PASS : STATUS.ISSUE,
        severity: 'medium',
        observed: htmlFacts.viewportContent ? htmlFacts.viewportContent.slice(0, 120) : 'MISSING',
        expected: '<meta name="viewport" content="width=device-width, initial-scale=1">',
        evidence: htmlFacts.viewportContent ? `Parsed viewport: "${htmlFacts.viewportContent}"` : `No <meta name="viewport"> found in ${renderMethod}.`,
        method: renderMethod,
        plainExplanation: htmlFacts.viewportContent ? `Viewport configured (${htmlFacts.viewportContent}).` : 'Missing mobile viewport meta tag; mobile browsers may zoom out incorrectly.',
        whyItMatters: 'Required for responsive layouts on phones and tablets.',
        fix: htmlFacts.viewportContent ? '' : 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> inside <head>.',
        reproduceCommand: `curl -s "${finalUrlStr}" | grep -i viewport`,
        target: finalUrlStr,
      }),
    );

    checks.push(
      makeCheck({
        id: 'canonical_url',
        title: 'Canonical Link Tag',
        category: 'SEO and HTML',
        status: htmlFacts.canonicalHref ? STATUS.PASS : STATUS.INFO,
        severity: 'low',
        observed: htmlFacts.canonicalHref || 'Not set',
        expected: 'Optional <link rel="canonical" href="..."> for SEO deduplication',
        evidence: htmlFacts.canonicalHref ? `Found canonical URL: ${htmlFacts.canonicalHref}` : 'No <link rel="canonical"> tag present.',
        method: renderMethod,
        plainExplanation: htmlFacts.canonicalHref ? `Canonical URL points to ${htmlFacts.canonicalHref}.` : 'No canonical link tag set (informational).',
        whyItMatters: 'Tells search engines which URL version is authoritative when query parameters exist.',
        fix: htmlFacts.canonicalHref ? '' : 'Optionally add <link rel="canonical" href="..."> if the page is reachable at multiple URLs.',
        reproduceCommand: `curl -s "${finalUrlStr}" | grep -i canonical`,
        target: finalUrlStr,
      }),
    );

    // Zero images -> BOTH img_alt & broken_images are NOT_APPLICABLE consistently!
    if (htmlFacts.totalImgCount === 0) {
      checks.push(
        makeCheck({
          id: 'img_alt',
          title: 'Image Alternative Text (alt attribute)',
          category: 'SEO and HTML',
          status: STATUS.NOT_APPLICABLE,
          severity: 'low',
          observed: '0 images on page',
          expected: 'All informative <img> elements have an alt attribute',
          evidence: `Inspected ${renderMethod}: 0 <img> elements found.`,
          method: renderMethod,
          plainExplanation: 'No <img> elements were found on this page, so alt-text check is not applicable.',
          whyItMatters: 'Screen readers read image alt text aloud for visually impaired visitors.',
          target: finalUrlStr,
        }),
      );
      checks.push(
        makeCheck({
          id: 'broken_images',
          title: 'Same-Origin Image Assets',
          category: 'SEO and HTML',
          status: STATUS.NOT_APPLICABLE,
          severity: 'low',
          observed: '0 images on page',
          expected: 'Same-origin images load with HTTP < 400',
          evidence: `Inspected ${renderMethod}: 0 <img> elements found.`,
          method: renderMethod,
          plainExplanation: 'No <img> elements were found on this page.',
          whyItMatters: 'Broken images degrade user trust and layout.',
          target: finalUrlStr,
        }),
      );
    } else {
      checks.push(
        makeCheck({
          id: 'img_alt',
          title: 'Image Alternative Text (alt attribute)',
          category: 'SEO and HTML',
          status: htmlFacts.missingAltCount === 0 ? STATUS.PASS : STATUS.INFO,
          severity: 'low',
          observed: `${htmlFacts.totalImgCount - htmlFacts.missingAltCount}/${htmlFacts.totalImgCount} include alt`,
          expected: 'Every <img> has an alt attribute (alt="" is valid for decorative images)',
          evidence: `${htmlFacts.totalImgCount} <img> found, ${htmlFacts.missingAltCount} missing alt attribute.`,
          method: renderMethod,
          plainExplanation: htmlFacts.missingAltCount === 0
            ? `All ${htmlFacts.totalImgCount} images define an alt attribute.`
            : `${htmlFacts.missingAltCount} of ${htmlFacts.totalImgCount} image(s) lack an alt attribute (accessibility enhancement note).`,
          whyItMatters: 'Screen readers read alt text for visitors who cannot see the image.',
          fix: htmlFacts.missingAltCount === 0 ? '' : 'Add descriptive alt="..." text to content images, or alt="" for purely decorative graphics.',
          target: finalUrlStr,
        }),
      );

      if (htmlFacts.imageUrls.length > 0) {
        const imgResults = await Promise.all(
          htmlFacts.imageUrls.map((imgUrl) => checkSingleInternalUrl(imgUrl, deps, { sslInvalid: ssl.sslStatus === 'Invalid', signal: options.signal })),
        );
        const brokenImgs = imgResults.filter((r) => !r.ok);
        checks.push(
          makeCheck({
            id: 'broken_images',
            title: 'Same-Origin Image Assets',
            category: 'SEO and HTML',
            status: brokenImgs.length === 0 ? STATUS.PASS : STATUS.ISSUE,
            severity: 'medium',
            observed: `${imgResults.length - brokenImgs.length}/${imgResults.length} OK`,
            expected: 'Checked same-origin image URLs return HTTP < 400',
            evidence: brokenImgs.length === 0
              ? `Verified ${imgResults.length} same-origin image URL(s) returned HTTP < 400.`
              : `Broken image(s): ${brokenImgs.map((b) => `${b.url} (${b.error})`).join('; ')}`,
            method: renderMethod,
            plainExplanation: brokenImgs.length === 0
              ? `All ${imgResults.length} checked same-origin images loaded cleanly.`
              : `${brokenImgs.length} same-origin image asset(s) returned HTTP errors.`,
            whyItMatters: 'Missing image files appear as broken icons on the page.',
            fix: brokenImgs.length === 0 ? '' : 'Fix broken image file paths or upload missing static assets.',
            target: finalUrlStr,
          }),
        );
      } else {
        checks.push(
          makeCheck({
            id: 'broken_images',
            title: 'Same-Origin Image Assets',
            category: 'SEO and HTML',
            status: STATUS.INFO,
            severity: 'low',
            observed: `${htmlFacts.totalImgCount} external/data-URI image(s)`,
            expected: 'Same-origin image reachability check',
            evidence: 'Images use data URIs or external CDN hosts outside same-origin policy.',
            method: renderMethod,
            plainExplanation: 'Images on this page load from data URIs or external domains (not probed under same-origin rule).',
            whyItMatters: 'Only same-origin assets are probed directly without touching third-party origins.',
            target: finalUrlStr,
          }),
        );
      }
    }

    // Mixed content check on HTTPS pages
    if (!isHttps) {
      checks.push(
        makeCheck({
          id: 'mixed_content',
          title: 'No Insecure HTTP Resources on HTTPS Page',
          category: 'SEO and HTML',
          status: STATUS.NOT_APPLICABLE,
          severity: 'low',
          observed: 'HTTP page',
          expected: 'Applies to HTTPS pages',
          evidence: 'Mixed content applies only to pages served over HTTPS.',
          method: renderMethod,
          plainExplanation: 'Page itself is HTTP, so HTTPS mixed-content does not apply.',
          whyItMatters: 'Browsers block or warn on insecure scripts loaded inside HTTPS pages.',
          target: finalUrlStr,
        }),
      );
    } else {
      checks.push(
        makeCheck({
          id: 'mixed_content',
          title: 'No Insecure HTTP Resources on HTTPS Page',
          category: 'SEO and HTML',
          status: htmlFacts.mixedResources.length === 0 ? STATUS.PASS : STATUS.ISSUE,
          severity: 'high',
          observed: htmlFacts.mixedResources.length === 0 ? 'None found' : `${htmlFacts.mixedResources.length} insecure http:// asset(s)`,
          expected: '0 http:// references in script, stylesheet, img, iframe, source, video, audio',
          evidence: htmlFacts.mixedResources.length === 0
            ? `Scanned script/stylesheet/media elements in ${renderMethod}; zero http:// resources found.`
            : `Mixed resources found: ${htmlFacts.mixedResources.slice(0, 5).join(', ')}`,
          method: renderMethod,
          plainExplanation: htmlFacts.mixedResources.length === 0
            ? 'All scripts, stylesheets, and embedded media use HTTPS or relative URLs.'
            : `Found ${htmlFacts.mixedResources.length} script, style, or media tag loading over plain http://.`,
          whyItMatters: 'Browsers block plain http:// scripts and frames on HTTPS pages and mark the padlock insecure.',
          fix: htmlFacts.mixedResources.length === 0 ? '' : 'Change all http:// asset URLs in scripts, stylesheets, images, video, and iframes to https://.',
          target: finalUrlStr,
        }),
      );
    }

    if (spa) {
      checks.push(
        makeCheck({
          id: 'spa_detection',
          title: 'Single-Page Application (SPA) Shell Detected',
          category: 'SEO and HTML',
          status: STATUS.INFO,
          severity: 'low',
          observed: renderMethod === 'rendered DOM' ? 'SPA rendered with Playwright' : 'SPA detected (raw HTML only)',
          expected: 'Informational disclosure for client-rendered SPAs',
          evidence: `Near-empty mount container with external JS bundle(s) in ${renderMethod}.`,
          method: renderMethod,
          plainExplanation: renderMethod === 'rendered DOM'
            ? 'Site uses client-side JavaScript rendering; HTML checks ran on the rendered DOM.'
            : 'Site appears to render content dynamically in the browser; raw HTML checks only see the initial shell.',
          whyItMatters: 'Dynamic tags injected by JavaScript only appear after scripts execute.',
          target: finalUrlStr,
        }),
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 5. INTERNAL LINK CRAWL (cap 25, HEAD + GET fallback, SPA hash disclosure)
  // ---------------------------------------------------------------------------
  emitProgress('crawl', 'Checking internal links (up to 25 same-origin pages)...', 90);
  let checkedLinks = [];
  let skippedLinks = [];
  let clientSideRoutes = [];
  let totalDiscovered = 0;

  if (options.checkLinks === false) {
    checks.push(
      makeCheck({
        id: 'internal_links',
        title: 'Internal Link Health',
        category: 'Links',
        status: STATUS.NOT_APPLICABLE,
        severity: 'low',
        observed: 'Link crawl skipped by configuration',
        expected: 'Internal page links return HTTP < 400',
        evidence: 'Caller disabled internal link crawl (checkLinks=false).',
        method: 'parsed HTML',
        plainExplanation: 'Internal link crawling was skipped for this single-endpoint check.',
        whyItMatters: 'Broken internal links frustrate visitors and harm search indexing.',
        target: finalUrlStr,
      }),
    );
  } else if (!canParseHtml) {
    const isNonHtml = homepageResponse.unsupportedContentType || !isHtmlContentType(homepageResponse.contentType);
    checks.push(
      makeCheck({
        id: 'internal_links',
        title: 'Internal Link Health',
        category: 'Links',
        status: isNonHtml ? STATUS.NOT_APPLICABLE : STATUS.NOT_VERIFIED,
        severity: 'low',
        observed: isNonHtml ? 'Non-HTML response' : 'NOT_VERIFIED',
        expected: 'Crawlable HTML page',
        evidence: isNonHtml ? 'Internal link crawl applies only to HTML pages.' : 'Homepage HTML unavailable for link extraction.',
        method: 'parsed HTML',
        plainExplanation: isNonHtml ? 'Internal link crawl is not applicable for non-HTML files.' : 'Link crawl could not run because HTML was unavailable.',
        whyItMatters: 'Broken internal links harm navigation.',
        target: finalUrlStr,
      }),
    );
  } else {
    let disallowList = [];
    try {
      const robotsUrl = new URL('/robots.txt', finalTarget.url).toString();
      const robotsTarget = await deps.validateTarget(robotsUrl);
      const robotsRes = await deps.requestFn({
        url: robotsTarget.url,
        resolvedIp: robotsTarget.resolvedIp,
        family: robotsTarget.family,
        method: 'GET',
        timeoutMs: 3000,
        rejectUnauthorized: ssl.sslStatus !== 'Invalid',
        readBody: true,
        signal: options.signal || null,
      });
      if (robotsRes.statusCode >= 200 && robotsRes.statusCode < 300 && robotsRes.body) {
        disallowList = parseRobotsDisallow(robotsRes.body);
      }
    } catch {
      disallowList = [];
    }

    const extracted = extractInternalLinksWithSkipped(homepageResponse.body, finalUrlStr, maxPages, disallowList);
    totalDiscovered = extracted.totalDiscovered;
    skippedLinks = extracted.skippedLinks;
    clientSideRoutes = extracted.clientSideRoutes;

    const internalResults = await Promise.all(
      extracted.links.map((linkUrl) => checkSingleInternalUrl(linkUrl, deps, { sslInvalid: ssl.sslStatus === 'Invalid', signal: options.signal })),
    );

    checkedLinks = [
      {
        url: finalUrlStr,
        finalUrl: finalUrlStr,
        statusCode: httpStatusCode,
        statusMessage: httpStatusMessage,
        ok: isAvailable,
        redirected: redirectChain.length > 0,
        responseTime: timings.totalMedianMs,
        error: isAvailable ? '' : `HTTP ${httpStatusCode} ${httpStatusMessage}`.trim(),
      },
      ...internalResults,
    ];

    const brokenCount = checkedLinks.filter((l) => !l.ok).length;
    checks.push(
      makeCheck({
        id: 'internal_links',
        title: 'Internal Link Health',
        category: 'Links',
        status: brokenCount === 0 ? STATUS.PASS : STATUS.ISSUE,
        severity: 'medium',
        observed: `${checkedLinks.length - brokenCount}/${checkedLinks.length} links OK`,
        expected: 'All checked internal links return HTTP < 400',
        evidence: brokenCount === 0
          ? `Checked ${checkedLinks.length} internal URL(s) (discovered ${totalDiscovered} same-origin links, cap ${maxPages}); all returned HTTP < 400.`
          : `${brokenCount} broken link(s): ${checkedLinks.filter((l) => !l.ok).map((l) => `${l.url} (${l.error})`).join('; ')}`,
        method: 'raw response header',
        plainExplanation: brokenCount === 0
          ? `Checked ${checkedLinks.length} internal page(s) and found no broken links.`
          : `Found ${brokenCount} broken internal link(s) returning HTTP 4xx/5xx or connection errors.`,
        whyItMatters: 'Dead internal links frustrate visitors and waste search crawler budget.',
        fix: brokenCount === 0 ? '' : 'Update or redirect the broken URLs listed in the Links section.',
        target: finalUrlStr,
      }),
    );

    if (clientSideRoutes.length > 0) {
      checks.push(
        makeCheck({
          id: 'spa_hash_routes',
          title: 'Client-Side Hash Routes (#/...)',
          category: 'Links',
          status: STATUS.INFO,
          severity: 'low',
          observed: `${clientSideRoutes.length} client-side route(s)`,
          expected: 'Distinct crawlable URLs where SEO indexing is needed',
          evidence: `Detected hash routes: ${clientSideRoutes.slice(0, 8).join(', ')}`,
          method: renderMethod,
          plainExplanation: `${clientSideRoutes.length} pages share one URL and are not independently crawlable or indexable by search engines.`,
          whyItMatters: 'Hash URLs (#/about) are ignored by HTTP servers and rarely indexed separately by search engines.',
          fix: 'Use standard History API URLs (/about) with server-side fallback if public SEO indexing per view matters.',
          target: finalUrlStr,
        }),
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 5b. NVIDIA NIM PII & Grounded Verification (optional when keys configured)
  // ---------------------------------------------------------------------------
  let aiVerification = { piiChecked: false, aiChecked: false, piiSummary: null, boltStatus: null, boltSummary: null, solveSteps: [], decisionConfirmedDefect: null };
  const runAi =
    options.enableAi !== false
    && (customDeps.nvidiaDeps || process.env.NODE_ENV !== 'test')
    && (process.env.NVIDIA_API_KEY || process.env.NVIDIA_PII_API_KEY || customDeps.nvidiaDeps);

  if (runAi) {
    const nvidiaDeps = customDeps.nvidiaDeps || {};
    emitProgress('validating', 'Running NVIDIA GLiNER2 PII & Nemotron verification...', 94);

    if (htmlFacts?.visibleText) {
      const piiRes = await nvidiaVerification.scanPagePiiWithGliner2(htmlFacts.visibleText, nvidiaDeps);
      if (piiRes.checked) {
        aiVerification.piiChecked = true;
        aiVerification.piiSummary = piiRes.summary;
        const secretHits = piiRes.entities.filter((e) => ['api_key', 'api key', 'secret token', 'password', 'ssn'].includes(e.label));
        const contactHits = piiRes.entities.filter((e) => ['email', 'phone number'].includes(e.label));

        checks.push(
          makeCheck({
            id: 'pii_exposure',
            title: 'Public Sensitive Data & Credential Exposure (GLiNER2)',
            category: 'Security headers',
            status: secretHits.length > 0 ? STATUS.ISSUE : contactHits.length > 0 ? STATUS.INFO : STATUS.PASS,
            severity: secretHits.length > 0 ? 'high' : 'low',
            observed: secretHits.length > 0
              ? `${secretHits.length} potential secret/sensitive entity found`
              : contactHits.length > 0
                ? `${contactHits.length} public contact entity found`
                : 'No exposed secrets or PII',
            expected: 'No credentials, API keys, passwords, or unintended personal identifiers in public HTML text',
            evidence: piiRes.entities.length > 0
              ? `Verified entities in page text: ${piiRes.entities.slice(0, 5).map((e) => `${e.label} (${e.value.slice(0, 4)}***)`).join(', ')}`
              : 'GLiNER2 scan inspected visible page text and detected zero sensitive entities.',
            method: 'NVIDIA GLiNER2 PII',
            plainExplanation: secretHits.length > 0
              ? `Found ${secretHits.length} potential secret/credential string(s) exposed in public page text.`
              : contactHits.length > 0
                ? `Detected ${contactHits.length} public email/phone contact reference(s) (expected on contact/footer sections).`
                : 'No sensitive tokens, keys, or exposed private identifiers were found in the public text.',
            whyItMatters: 'Exposed API keys or private records in public pages can be scraped immediately by attackers.',
            fix: secretHits.length > 0 ? 'Remove hardcoded keys/credentials from public templates and rotate any exposed token immediately.' : '',
            target: finalUrlStr,
          }),
        );
      }
    }

    const preIssues = checks.filter((c) => c.status === STATUS.ISSUE);
    const preWarnings = checks.filter((c) => c.status === STATUS.WARNING);

    const factsSnapshot = `URL: ${finalUrlStr}\nHTTP Status: ${httpStatusCode}\nTLS: ${ssl.sslStatus}\nIssues(${preIssues.length}): ${preIssues.map((i) => `${i.title} [${i.observed}]`).join('; ') || 'none'}\nWarnings(${preWarnings.length}): ${preWarnings.map((w) => `${w.title} [${w.observed}]`).join('; ') || 'none'}`;

    const [decisionRes, boltRes] = await Promise.all([
      nvidiaVerification.verifyIssueDecisionWithNemotron(factsSnapshot, nvidiaDeps),
      nvidiaVerification.summarizeVerifiedFindingsWithBolt({
        url: finalUrlStr,
        httpStatusCode,
        verdict: preIssues.length > 0 || preWarnings.length > 0 ? 'Issues found' : 'No issue',
        issues: preIssues,
        warnings: preWarnings,
      }, nvidiaDeps),
    ]);

    if (decisionRes.checked || boltRes.checked) {
      aiVerification.aiChecked = true;
      aiVerification.decisionConfirmedDefect = decisionRes.hasConfirmedDefect;
      aiVerification.boltStatus = boltRes.status || null;
      aiVerification.boltSummary = boltRes.summary || null;
      aiVerification.solveSteps = boltRes.steps || [];
    }
  }

  // ---------------------------------------------------------------------------
  // 6. SUMMARY, VERDICT & SELF-VALIDATION
  // ---------------------------------------------------------------------------
  emitProgress('validating', 'Running report self-validation checks...', 98);
  const summary = computeSummaryFromChecks(checks);
  const { verdict, verdictSentence } = computeVerdictAndSentence(summary);

  const pagesChecked = checkedLinks.length;
  const brokenLinks = checkedLinks.filter((l) => !l.ok).length;
  const successfulPages = checkedLinks.filter((l) => l.ok).length;

  const report = {
    url: rawUrl,
    finalUrl: finalUrlStr,
    checkedAt: new Date(),
    scannerVersion: SCANNER_VERSION,
    isAvailable,
    httpStatusCode,
    httpStatusMessage,
    contentType: homepageResponse.contentType || '',
    spa,
    renderMethod,
    verdict,
    verdictSentence,
    aiVerification,
    summary,
    checks,
    securityHeaders,
    rawResponseHeaders: pickSafeHeaders(homepageResponse.headers),
    rawHeaderPairs,
    timings,
    tls: {
      inspected: tlsData.inspected,
      sslStatus: ssl.sslStatus,
      status: ssl.sslStatus,
      details: ssl.sslDetails,
      issuer: tlsData.issuer,
      subject: tlsData.subject,
      sans: tlsData.sans,
      protocol: tlsData.protocol,
      authorized: tlsData.trusted,
      hostnameMatched: tlsData.hostnameMatched,
      selfSigned: tlsData.selfSigned,
      expired: tlsData.expired,
      validFrom: tlsData.validFrom,
      validTo: tlsData.validTo,
      daysLeft: tlsData.daysLeft,
      checkedAt: tlsData.checkedAt,
      authorizationError: tlsData.authorizationError,
    },
    redirects: {
      count: redirectChain.length,
      chain: redirectChain,
      httpRedirectCheck,
    },
    crawl: {
      pagesChecked,
      successfulPages,
      brokenLinks,
      totalDiscovered,
      checkedLinks,
      skippedLinks,
      clientSideRoutes,
      spaRoutesSkipped: clientSideRoutes.length,
    },
    crawlSummary: {
      totalImages: htmlFacts?.totalImgCount ?? 0,
      missingAltCount: htmlFacts?.missingAltCount ?? 0,
    },
    footerDisclosure: FOOTER_DISCLOSURE,
  };

  const validation = validateReport(report);
  if (!validation.ok) {
    // Log validation failures prominently (never swallow or hide)
    console.error('[DevPulse Self-Validation Error]', rawUrl, validation.errors);
  }

  emitProgress('done', 'Scan completed.', 100);

  return {
    ...buildLegacyCompatFields(report),
    report,
    validation,
    scannerVersion: SCANNER_VERSION,
  };
};

module.exports = {
  SCANNER_VERSION,
  scanWebsite,
  normalizeInputUrl,
  inspectHtmlDocument,
  extractInternalLinks,
  extractInternalLinksWithSkipped,
  categorizeResponseTime,
  performPinnedRequest,
  fetchWithSafeRedirects,
  evaluateSsl,
  pickSafeHeaders,
};
