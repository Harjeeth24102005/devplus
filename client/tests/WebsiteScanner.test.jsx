import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import WebsiteScannerPage from '../src/pages/WebsiteScannerPage';
import {
  healthyReportFixture,
  needsAttentionReportFixture,
  partiallyVerifiedReportFixture,
} from './fixtures/scanReports';
import api from '../src/services/api';

jest.mock('../src/services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    delete: jest.fn(),
    defaults: { baseURL: '/api' },
  },
}));

jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  }),
}));

describe('WebsiteChecker UI (Verdicts, Fix Snippets, Collapsible Sections, Diff, Validation)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(navigator, {
      clipboard: { writeText: jest.fn().mockResolvedValue() },
    });
  });

  test('renders Needs attention verdict, Fix first top 3, 6-platform snippet tabs + copy, and toggles', async () => {
    api.get.mockResolvedValue({
      data: {
        data: [needsAttentionReportFixture],
        pagination: { page: 1, pages: 1, total: 1 },
      },
    });

    render(
      <MemoryRouter>
        <WebsiteScannerPage />
      </MemoryRouter>,
    );

    expect(await screen.findAllByText('Needs attention')).not.toHaveLength(0);
    expect(screen.getByText(/Fix first/i)).toBeInTheDocument();

    // Test Export as PDF button triggers real PDF endpoint download
    api.get.mockResolvedValueOnce({ data: new Blob(['%PDF-1.4'], { type: 'application/pdf' }) });
    global.URL.createObjectURL = jest.fn(() => 'blob:mock-pdf');
    global.URL.revokeObjectURL = jest.fn();
    await userEvent.click(screen.getByRole('button', { name: /export as pdf/i }));
    expect(api.get).toHaveBeenCalledWith(
      `/scans/${needsAttentionReportFixture._id}/export`,
      expect.objectContaining({ params: { format: 'pdf' }, responseType: 'blob' }),
    );

    // Security headers section should auto-expand because it has ISSUE/WARNING checks
    expect(screen.getByRole('button', { name: /Security headers/i })).toHaveAttribute('aria-expanded', 'true');
    // Availability section passed -> collapsed by default, toggles on click
    const availBtn = screen.getByRole('button', { name: /Availability and speed/i });
    expect(availBtn).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(availBtn);
    expect(availBtn).toHaveAttribute('aria-expanded', 'true');

    // Open Fix Snippets Modal from Fix first (CSP is severity=high so it's first!)
    const showFixBtns = screen.getAllByRole('button', { name: /show me how to fix/i });
    await userEvent.click(showFixBtns[0]);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/wrong CSP can break your site/i)).toBeInTheDocument();

    // Switch through Express (helmet) & Cloudflare tabs and copy snippet
    await userEvent.click(screen.getByRole('tab', { name: /Express \(helmet\)/i }));
    expect(screen.getByText(/reportOnly: true/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Cloudflare/i }));
    await userEvent.click(screen.getByRole('button', { name: /copy snippet/i }));
    expect(navigator.clipboard.writeText).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /close fix guide/i }));

    // Technical details & Reproduce yourself toggles (index 1 is Security header card with rawHeaders)
    await userEvent.click(screen.getAllByRole('button', { name: /technical details/i })[1]);
    expect(screen.getByText(/Raw response headers:/i)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: /reproduce yourself/i })[0]);
    await userEvent.click(screen.getAllByRole('button', { name: /copy curl command/i })[0]);
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(2);
  });

  test('renders Report self-check failed banner when validation.ok is false', async () => {
    const brokenValidation = {
      ...healthyReportFixture,
      validation: { ok: false, errors: ['Summary bucket sum (3) does not match checks.length (4).'] },
    };
    api.get.mockResolvedValue({
      data: {
        data: [brokenValidation],
        pagination: { page: 1, pages: 1, total: 1 },
      },
    });

    render(
      <MemoryRouter>
        <WebsiteScannerPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Report self-check failed')).toBeInTheDocument();
    expect(screen.getByText(/Summary bucket sum \(3\) does not match checks\.length \(4\)/i)).toBeInTheDocument();
  });

  test('renders Compare with previous scan diff view when two scans share the same URL', async () => {
    const olderClean = {
      ...needsAttentionReportFixture,
      _id: 'prev_scan_same_url',
      report: {
        ...needsAttentionReportFixture.report,
        checks: needsAttentionReportFixture.report.checks.map((c) => ({ ...c, status: 'PASS' })),
      },
    };
    api.get.mockResolvedValue({
      data: {
        data: [needsAttentionReportFixture, olderClean],
        pagination: { page: 1, pages: 1, total: 2 },
      },
    });

    render(
      <MemoryRouter>
        <WebsiteScannerPage />
      </MemoryRouter>,
    );

    const compareBtn = await screen.findByRole('button', { name: /compare with previous scan/i });
    await userEvent.click(compareBtn);
    expect(screen.getByText(/New issues \(3\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Fixed issues \(0\)/i)).toBeInTheDocument();
  });

  test('handles bare domain auto-prepend and Partially verified retry flow', async () => {
    api.get.mockResolvedValue({
      data: {
        data: [partiallyVerifiedReportFixture],
        pagination: { page: 1, pages: 1, total: 1 },
      },
    });
    api.post.mockResolvedValue({
      data: {
        scanId: 'new_scan_1',
        data: healthyReportFixture,
      },
    });

    render(
      <MemoryRouter>
        <WebsiteScannerPage />
      </MemoryRouter>,
    );

    expect(await screen.findAllByText('Partially verified')).not.toHaveLength(0);
    await userEvent.type(screen.getByLabelText(/website url/i), 'example.com');
    await userEvent.click(screen.getByRole('button', { name: /scan website/i }));

    expect(api.post).toHaveBeenCalledWith('/scans', { url: 'https://example.com', maxPages: 25 });
    expect(await screen.findAllByText('Looks healthy')).not.toHaveLength(0);
    expect(screen.getByText('No issue')).toBeInTheDocument();
  });
});
