import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import LoginPage from '../src/pages/LoginPage';
import RegisterPage from '../src/pages/RegisterPage';
import DashboardPage from '../src/pages/DashboardPage';
import ApplicationHealthPage from '../src/pages/ApplicationHealthPage';
import NotFoundPage from '../src/pages/NotFoundPage';
import api from '../src/services/api';

jest.mock('../src/services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockLogin = jest.fn();
const mockRegister = jest.fn();

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Test Dev', email: 'dev@devpulse.local', role: 'Developer' },
    loading: false,
    login: mockLogin,
    register: mockRegister,
    logout: jest.fn(),
    updateLocalUser: jest.fn(),
  }),
}));

jest.mock('../src/hooks/useSocket', () => ({
  useSocket: () => {},
}));

describe('DevPulse React UI Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('LoginPage shows error banner when sign in fails', async () => {
    mockLogin.mockRejectedValueOnce({ response: { data: { message: 'Invalid email or password' } } });
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await userEvent.type(screen.getByLabelText(/email address/i), 'dev@devpulse.local');
    await userEvent.type(screen.getByLabelText(/^password$/i), 'WrongPass@1');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
  });

  test('RegisterPage validates password mismatch', async () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    await userEvent.type(screen.getByLabelText(/full name/i), 'Priya Nair');
    await userEvent.type(screen.getByLabelText(/email address/i), 'priya@devpulse.local');
    await userEvent.type(screen.getByLabelText(/^password$/i), 'Strong@123');
    await userEvent.type(screen.getByLabelText(/confirm password/i), 'Different@123');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/do not match/i)).toBeInTheDocument();
    expect(mockRegister).not.toHaveBeenCalled();
  });

  test('DashboardPage displays loading state, then renders MongoDB metrics and handles API errors', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/applications') return Promise.resolve({ data: { data: [] } });
      if (url === '/dashboard/overview') {
        return Promise.resolve({
          data: {
            data: {
              metrics: {
                totalApplications: 2,
                activeApplications: 2,
                totalRequests: 100,
                successfulRequests: 90,
                failedRequests: 10,
                errorRate: 10,
                averageResponseTime: 245,
                openIncidents: 1,
                resolvedIncidents: 3,
              },
              series: [],
              severityDistribution: [],
              applicationHealth: [],
              failingEndpoints: [],
              recentEvents: [],
              recentIncidents: [],
            },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/loading monitoring telemetry/i)).toBeInTheDocument();
    expect(await screen.findByText('Welcome to DevPulse')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /monitor website/i })).toHaveAttribute('href', '/scanner');
    expect(screen.getByRole('link', { name: /monitor api/i })).toHaveAttribute('href', '/applications');
    expect(screen.getByText(/245 ms/i)).toBeInTheDocument();

    // Error state check
    api.get.mockRejectedValueOnce({ response: { data: { message: 'Database unavailable' } } });
    await userEvent.click(screen.getByRole('button', { name: /refresh/i }));
    await waitFor(() => expect(screen.getByText('Database unavailable')).toBeInTheDocument());
  });

  test('ApplicationHealthPage shows Insufficient Data when no events exist', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/applications/health') {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: 'app1',
                name: 'ShopEasy',
                environment: 'Production',
                monitoringStatus: 'Active',
                errorThreshold: 5,
                totalRequests: 0,
                failedRequests: 0,
                errorPercentage: 0,
                averageResponseTime: 0,
                activeIncidents: 0,
                lastEventReceived: null,
                healthStatus: 'Insufficient Data',
                healthReason: 'No monitoring events have been received yet.',
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <MemoryRouter>
        <ApplicationHealthPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('ShopEasy')).toBeInTheDocument();
    expect(screen.getAllByText('Insufficient Data').length).toBeGreaterThanOrEqual(1);
  });

  test('NotFoundPage renders 404 screen', () => {
    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Page not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /return to dashboard/i })).toHaveAttribute('href', '/');
  });
});
