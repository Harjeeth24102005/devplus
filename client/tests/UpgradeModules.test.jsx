import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ApiMonitoringPage from '../src/pages/ApiMonitoringPage';
import ForgotPasswordPage from '../src/pages/ForgotPasswordPage';
import ReportsPage from '../src/pages/ReportsPage';
import PublicStatusPage from '../src/pages/PublicStatusPage';
import SettingsPage from '../src/pages/SettingsPage';
import WebsiteScannerPage from '../src/pages/WebsiteScannerPage';
import {
  healthyReportFixture,
  partiallyVerifiedReportFixture,
} from './fixtures/scanReports';
import api from '../src/services/api';

jest.mock('../src/services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      name: 'QA Engineer',
      email: 'qa@devpulse.local',
      preferences: { defaultErrorThreshold: 5, theme: 'editorial', emailAlertsEnabled: false },
    },
    logout: jest.fn(),
    updateLocalUser: jest.fn(),
  }),
}));

jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  }),
}));

describe('DevPulse Upgrade Module UI Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('ApiMonitoringPage requires explicit confirmation before running destructive HTTP methods', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        data: [
          {
            _id: 't1',
            name: 'Mutate Orders',
            type: 'api',
            url: 'https://api.example.com/orders',
            method: 'DELETE',
            expectedStatus: 200,
            lastResponseTimeMs: null,
            authType: 'none',
            healthStatus: 'Insufficient Data',
            lastCheckedAt: null,
          },
        ],
      },
    });
    api.post.mockResolvedValueOnce({
      data: { message: 'API check completed', data: { check: { healthStatus: 'Healthy', url: 'https://api.example.com/orders', method: 'DELETE', statusCode: 200, responseTimeMs: 95, sslStatus: 'Valid' } } },
    });
    api.get.mockResolvedValueOnce({ data: { data: [] } });

    render(
      <MemoryRouter>
        <ApiMonitoringPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Mutate Orders')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /run check/i }));

    expect(screen.getByText(/Confirm DELETE API Check/i)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /Execute DELETE/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/monitoring/t1/check'));
  });

  test('SettingsPage does not render any demo event generator/simulator', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    expect(screen.queryByText(/demo simulator/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/simulate events/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Settings & Preferences/i)).toBeInTheDocument();
  });

  test('ForgotPasswordPage submits reset request and advances to token entry', async () => {
    api.post.mockResolvedValueOnce({
      data: {
        message: 'If that email is registered, password reset instructions have been sent.',
      },
    });

    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>,
    );

    await userEvent.type(screen.getByLabelText(/registered email/i), 'dev@example.com');
    await userEvent.click(screen.getByRole('button', { name: /request reset token/i }));

    expect(await screen.findByPlaceholderText(/paste your reset token/i)).toBeInTheDocument();
  });

  test('ReportsPage renders real empty states and database metrics', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        data: {
          summary: {
            totalChecks: 0,
            uptimePercentage: null,
            downtimeChecks: 0,
            avgResponseTimeMs: null,
            errorRatePercentage: null,
            incidentsTotal: 0,
          },
          targetBreakdown: [],
          performanceTrends: [],
        },
      },
    });

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/No check data in selected window/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export csv/i })).toBeInTheDocument();
  });

  test('PublicStatusPage loads selected public services cleanly', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        data: {
          title: 'Acme Status',
          description: 'Public status',
          slug: 'acme',
          updatedAt: new Date().toISOString(),
          services: [
            {
              _id: 's1',
              name: 'Public Web',
              type: 'url',
              healthStatus: 'Healthy',
              uptimePercent: 100,
              recentHistory: [{ available: true, healthStatus: 'Healthy', responseTimeMs: 120 }],
            },
          ],
          incidents: [],
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/status/acme']}>
        <Routes>
          <Route path="/status/:slug" element={<PublicStatusPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Acme Status')).toBeInTheDocument();
    expect(screen.getByText('Public Web')).toBeInTheDocument();
    expect(screen.getByText(/Operational/i)).toBeInTheDocument();
  });

  test('WebsiteScannerPage renders Partially verified banner and NOT VERIFIED section with Try again', async () => {
    api.get.mockResolvedValue({
      data: {
        data: [partiallyVerifiedReportFixture],
        pagination: { page: 1, pages: 1, total: 1 },
      },
    });

    render(
      <MemoryRouter>
        <WebsiteScannerPage />
      </MemoryRouter>,
    );

    expect(await screen.findAllByText('Partially verified')).not.toHaveLength(0);
    expect(screen.getByText('Not verified (2)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  test('WebsiteScannerPage displays Looks healthy when all checks pass cleanly', async () => {
    api.get.mockResolvedValue({
      data: {
        data: [healthyReportFixture],
        pagination: { page: 1, pages: 1, total: 1 },
      },
    });

    render(
      <MemoryRouter>
        <WebsiteScannerPage />
      </MemoryRouter>,
    );

    expect(await screen.findAllByText('Looks healthy')).not.toHaveLength(0);
    expect(screen.getByText(/Single-point public check from one location/i)).toBeInTheDocument();
  });
});
