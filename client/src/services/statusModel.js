import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  MinusCircle,
} from 'lucide-react';

/**
 * Single frontend Status Model configuration used across summary buckets,
 * group sections, checklist cards, and header tables (Section 3).
 */
export const STATUS_CONFIG = {
  PASS: {
    key: 'PASS',
    label: 'PASS',
    plainLabel: 'Passed',
    Icon: CheckCircle2,
    badgeClass: 'border-[#15803D]/40 bg-[#15803D]/10 text-[#14532D]',
    iconColor: 'text-[#15803D]',
  },
  ISSUE: {
    key: 'ISSUE',
    label: 'ISSUE',
    plainLabel: 'Issue',
    Icon: AlertCircle,
    badgeClass: 'border-[#B91C1C]/45 bg-[#B91C1C]/10 text-[#991B1B]',
    iconColor: 'text-[#B91C1C]',
  },
  WARNING: {
    key: 'WARNING',
    label: 'WARNING',
    plainLabel: 'Warning',
    Icon: AlertTriangle,
    badgeClass: 'border-[#B45309]/45 bg-[#B45309]/10 text-[#92400E]',
    iconColor: 'text-[#B45309]',
  },
  INFO: {
    key: 'INFO',
    label: 'INFO',
    plainLabel: 'Info',
    Icon: Info,
    badgeClass: 'border-[#1D4ED8]/35 bg-[#1D4ED8]/10 text-[#1E40AF]',
    iconColor: 'text-[#1D4ED8]',
  },
  NOT_APPLICABLE: {
    key: 'NOT_APPLICABLE',
    label: 'NOT APPLICABLE',
    plainLabel: 'Not applicable',
    Icon: MinusCircle,
    badgeClass: 'border-[#D6D3D1] bg-[#EEEAE1] text-[#3F3F46]',
    iconColor: 'text-[#52525B]',
  },
  NOT_VERIFIED: {
    key: 'NOT_VERIFIED',
    label: 'NOT VERIFIED',
    plainLabel: 'Not verified',
    Icon: HelpCircle,
    badgeClass: 'border-[#92400E]/35 bg-[#EEEAE1] text-[#78350F]',
    iconColor: 'text-[#92400E]',
  },
};

export const VERDICT_CONFIG = {
  'No issue': {
    Icon: CheckCircle2,
    bannerClass: 'border-[#15803D]/40 bg-[#15803D]/10 text-[#14532D]',
  },
  'Looks healthy': {
    Icon: CheckCircle2,
    bannerClass: 'border-[#15803D]/40 bg-[#15803D]/10 text-[#14532D]',
  },
  'Issues found': {
    Icon: AlertCircle,
    bannerClass: 'border-[#B91C1C]/45 bg-[#B91C1C]/10 text-[#991B1B]',
  },
  'Needs attention': {
    Icon: AlertTriangle,
    bannerClass: 'border-[#92400E]/45 bg-[#B45309]/10 text-[#78350F]',
  },
  'Partially verified': {
    Icon: HelpCircle,
    bannerClass: 'border-[#52525B]/45 bg-[#EEEAE1] text-[#18181B]',
  },
};

export const SECTION_ORDER = [
  'Availability and speed',
  'Security certificate',
  'Security headers',
  'SEO and HTML',
  'Links',
];

export const SEVERITY_RANK = { high: 0, medium: 1, low: 2 };
