const VARIANT_CLASSES = {
  // Event types
  success: 'border-[#15803D]/30 bg-[#15803D]/10 text-[#15803D]',
  error: 'border-[#B91C1C]/30 bg-[#B91C1C]/10 text-[#B91C1C]',
  slow: 'border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309]',
  slow_request: 'border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309]',
  warning: 'border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309]',

  // Incident statuses
  Open: 'border-[#B91C1C]/35 bg-[#B91C1C]/10 text-[#B91C1C]',
  Investigating: 'border-[#B45309]/35 bg-[#B45309]/10 text-[#B45309]',
  'In Progress': 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1D4ED8]',
  Resolved: 'border-[#15803D]/35 bg-[#15803D]/10 text-[#15803D]',

  // Severities
  Low: 'border-[#D6D3D1] bg-[#EEEAE1] text-[#18181B]',
  Medium: 'border-[#B45309]/35 bg-[#B45309]/10 text-[#B45309]',
  High: 'border-[#B45309]/50 bg-[#B45309]/15 text-[#B45309]',
  Critical: 'border-[#B91C1C]/45 bg-[#B91C1C]/12 text-[#B91C1C]',

  // Monitoring & Health
  Active: 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1D4ED8]',
  Paused: 'border-[#D6D3D1] bg-[#EEEAE1] text-[#71717A]',
  Healthy: 'border-[#15803D]/35 bg-[#15803D]/10 text-[#15803D]',
  Degraded: 'border-[#B45309]/35 bg-[#B45309]/10 text-[#B45309]',
  'Insufficient Data': 'border-[#D6D3D1] bg-[#EEEAE1] text-[#71717A]',

  // Website Scanner, TLS & Maintenance
  Warning: 'border-[#B45309]/35 bg-[#B45309]/10 text-[#B45309]',
  Unreachable: 'border-[#B91C1C]/40 bg-[#B91C1C]/10 text-[#B91C1C]',
  Valid: 'border-[#15803D]/35 bg-[#15803D]/10 text-[#15803D]',
  'Expiring Soon': 'border-[#B45309]/35 bg-[#B45309]/10 text-[#B45309]',
  Invalid: 'border-[#B91C1C]/40 bg-[#B91C1C]/10 text-[#B91C1C]',
  'Not Applicable (HTTP)': 'border-[#B45309]/35 bg-[#B45309]/10 text-[#B45309]',
  Fast: 'border-[#15803D]/35 bg-[#15803D]/10 text-[#15803D]',
  Moderate: 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1D4ED8]',
  Slow: 'border-[#B45309]/35 bg-[#B45309]/10 text-[#B45309]',
  Unavailable: 'border-[#D6D3D1] bg-[#EEEAE1] text-[#71717A]',
  Anomaly: 'border-[#B91C1C]/35 bg-[#B91C1C]/10 text-[#B91C1C]',
  Normal: 'border-[#15803D]/35 bg-[#15803D]/10 text-[#15803D]',
  Scheduled: 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1D4ED8]',
  Completed: 'border-[#D6D3D1] bg-[#EEEAE1] text-[#71717A]',

  // Check & Header verification statuses
  PASS: 'border-[#15803D]/40 bg-[#15803D]/10 text-[#14532D]',
  PRESENT: 'border-[#15803D]/40 bg-[#15803D]/10 text-[#14532D]',
  ISSUE: 'border-[#B91C1C]/45 bg-[#B91C1C]/10 text-[#991B1B]',
  FAIL: 'border-[#B91C1C]/45 bg-[#B91C1C]/10 text-[#991B1B]',
  'ISSUE DETECTED': 'border-[#B91C1C]/45 bg-[#B91C1C]/10 text-[#991B1B]',
  'ISSUES DETECTED': 'border-[#B91C1C]/45 bg-[#B91C1C]/10 text-[#991B1B]',
  'SCAN FAILED': 'border-[#B91C1C]/45 bg-[#B91C1C]/10 text-[#991B1B]',
  ERROR: 'border-[#B91C1C]/45 bg-[#B91C1C]/10 text-[#991B1B]',
  WARNING: 'border-[#B45309]/45 bg-[#B45309]/10 text-[#92400E]',
  INFO: 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1E40AF]',
  MISSING: 'border-[#B45309]/45 bg-[#B45309]/10 text-[#92400E]',
  MISCONFIGURED: 'border-[#B91C1C]/45 bg-[#B91C1C]/10 text-[#991B1B]',
  'NOT CHECKED': 'border-[#D6D3D1] bg-[#EEEAE1] text-[#3F3F46]',
  'NOT VERIFIED': 'border-[#92400E]/35 bg-[#EEEAE1] text-[#78350F]',
  NOT_VERIFIED: 'border-[#92400E]/35 bg-[#EEEAE1] text-[#78350F]',
  'NOT APPLICABLE': 'border-[#D6D3D1] bg-[#EEEAE1] text-[#3F3F46]',
  NOT_APPLICABLE: 'border-[#D6D3D1] bg-[#EEEAE1] text-[#3F3F46]',
  'No issue': 'border-[#15803D]/40 bg-[#15803D]/10 text-[#14532D]',
  'Issues found': 'border-[#B91C1C]/45 bg-[#B91C1C]/10 text-[#991B1B]',
  'Looks healthy': 'border-[#15803D]/40 bg-[#15803D]/10 text-[#14532D]',
  'Needs attention': 'border-[#B45309]/45 bg-[#B45309]/10 text-[#92400E]',
  'Partially verified': 'border-[#52525B]/45 bg-[#EEEAE1] text-[#18181B]',
  'NO ISSUES DETECTED': 'border-[#15803D]/40 bg-[#15803D]/10 text-[#14532D]',
  'NO ISSUES DETECTED IN COMPLETED CHECKS': 'border-[#B45309]/45 bg-[#B45309]/10 text-[#92400E]',

  // Environments
  Production: 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1D4ED8]',
  Staging: 'border-[#B45309]/35 bg-[#B45309]/10 text-[#B45309]',
  Development: 'border-[#D6D3D1] bg-[#EEEAE1] text-[#18181B]',
};

export default function Badge({ value, className = '' }) {
  const style = VARIANT_CLASSES[value] || 'border-[#D6D3D1] bg-[#EEEAE1] text-[#18181B]';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${style} ${className}`}
    >
      {value}
    </span>
  );
}
