const dns = require('dns').promises;
const net = require('net');

const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

/**
 * Determine whether an IPv4 address belongs to a private, loopback, link-local,
 * CGNAT, multicast, or reserved internal range.
 */
const isPrivateIpv4 = (ip) => {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;

  if (a === 0) return true; // 0.0.0.0/8 ("this network")
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
  return false;
};

/**
 * Determine whether an IPv4 or IPv6 address is private, loopback, link-local,
 * unique-local, or otherwise unsafe for outbound scanning.
 */
const isPrivateOrReservedIp = (ipAddress) => {
  if (!ipAddress) return true;
  const cleaned = String(ipAddress).trim().toLowerCase().split('%')[0];
  const ipVersion = net.isIP(cleaned);

  if (ipVersion === 4) {
    return isPrivateIpv4(cleaned);
  }

  if (ipVersion === 6) {
    if (cleaned === '::' || cleaned === '::1') return true;
    // IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (cleaned.startsWith('::ffff:')) {
      const mapped = cleaned.slice(7);
      if (net.isIP(mapped) === 4) {
        return isPrivateIpv4(mapped);
      }
      // Hex form e.g. ::ffff:7f00:1
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
          return isPrivateIpv4(ipv4);
        }
      }
      return true;
    }
    // Unique local (fc00::/7) and link-local (fe80::/10) and multicast (ff00::/8)
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true;
    if (cleaned.startsWith('fe8') || cleaned.startsWith('fe9') || cleaned.startsWith('fea') || cleaned.startsWith('feb')) return true;
    if (cleaned.startsWith('ff')) return true;
    return false;
  }

  return true;
};

/**
 * Fast synchronous syntax & static-IP/hostname SSRF validation before queueing a scan.
 */
const validateStaticScanUrl = (rawUrl) => {
  let parsed;
  try {
    parsed = new URL(String(rawUrl).trim());
  } catch {
    const err = new Error('Please enter a valid website URL (for example, example.com or https://www.example.com).');
    err.statusCode = 400;
    throw err;
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    const err = new Error('Only HTTP and HTTPS URLs are permitted.');
    err.statusCode = 400;
    throw err;
  }

  if (parsed.username || parsed.password) {
    const err = new Error('URLs containing embedded credentials are not allowed.');
    err.statusCode = 400;
    throw err;
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    BLOCKED_HOSTNAMES.has(hostname)
    || hostname.endsWith('.localhost')
    || hostname.endsWith('.local')
    || hostname.endsWith('.internal')
  ) {
    const err = new Error('Blocked address: scanning localhost, local, or internal hostnames is prohibited.');
    err.statusCode = 400;
    throw err;
  }

  if (!hostname || (!hostname.includes('.') && !net.isIP(hostname))) {
    const err = new Error('Please enter a valid public domain name or IP address.');
    err.statusCode = 400;
    throw err;
  }

  if (!ALLOWED_PORTS.has(parsed.port)) {
    const err = new Error(`Port ${parsed.port} is blocked for website scanning. Only standard HTTP/HTTPS web ports are permitted.`);
    err.statusCode = 400;
    throw err;
  }

  if (net.isIP(hostname) && isPrivateOrReservedIp(hostname)) {
    const err = new Error('Blocked address: scanning private, loopback, or reserved IP addresses is prohibited.');
    err.statusCode = 400;
    throw err;
  }

  return { url: parsed, hostname };
};

/**
 * Validate a target URL for safe public HTTP/HTTPS scanning, blocking SSRF vectors
 * (non-HTTP protocols, embedded credentials, localhost/internal hostnames, private IPs)
 * and resolving DNS beforehand so the caller can pin the validated IP.
 */
const validatePublicScanTarget = async (rawUrl, lookupFn = dns.lookup) => {
  const { url: parsed, hostname } = validateStaticScanUrl(rawUrl);

  // If hostname is already an IP literal, validate immediately without DNS lookup
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      const err = new Error('Blocked address: scanning private, loopback, or reserved IP addresses is prohibited.');
      err.statusCode = 400;
      throw err;
    }
    return {
      url: parsed,
      hostname,
      resolvedIp: hostname,
      family: net.isIP(hostname),
    };
  }

  let records;
  try {
    records = await lookupFn(hostname, { all: true, verbatim: true });
  } catch (dnsErr) {
    const err = new Error(`Unable to resolve DNS for "${hostname}". Verify the domain name and try again.`);
    err.statusCode = 502;
    err.code = dnsErr?.code || 'ENOTFOUND';
    throw err;
  }

  if (!Array.isArray(records) || records.length === 0) {
    const err = new Error(`No DNS records found for "${hostname}".`);
    err.statusCode = 502;
    err.code = 'ENOTFOUND';
    throw err;
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      const err = new Error('Target domain resolves to a private or internal IP address and is blocked.');
      err.statusCode = 400;
      throw err;
    }
  }

  const preferred = records.find((r) => r.family === 4) || records[0];

  return {
    url: parsed,
    hostname,
    resolvedIp: preferred.address,
    family: preferred.family,
  };
};

module.exports = {
  isPrivateIpv4,
  isPrivateOrReservedIp,
  validateStaticScanUrl,
  validatePublicScanTarget,
};
