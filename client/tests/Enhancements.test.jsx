import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import OnboardingTutorial from '../src/components/tutorial/OnboardingTutorial';
import WebsiteScannerPage from '../src/pages/WebsiteScannerPage';
import SettingsPage from '../src/pages/SettingsPage';
import EventsPage from '../src/pages/EventsPage';
import IncidentsPage from '../src/pages/IncidentsPage';
import ApplicationsPage from '../src/pages/ApplicationsPage';
import api from '../src/services/api';

jest.mock('../src/hooks/useSocket', () => ({
  useSocket: () => {},
}));

jest.mock('../src/services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockUpdateLocalUser = jest.fn();
let mockUser = {
  id: 'u1',
  name: 'First Time Dev',
  email: 'newdev@devpulse.local',
  role: 'Developer',
  tutorialCompleted: false,
  tutorialSkipped: false,
  preferences: { defaultErrorThreshold: 5, defaultWindowMinutes: 5, defaultMinRequests: 5, theme: 'dark-navy' },
};

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    logout: jest.fn(),
    updateLocalUser: mockUpdateLocalUser,
  }),
}));

jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  }),
}));

describe('DevPulse Enhancement UI Tests (Website Scanner & Interactive Tutorial)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = {
      id: 'u1',
      name: 'First Time Dev',
      email: 'newdev@devpulse.local',
      role: 'Developer',
      tutorialCompleted: false,
      tutorialSkipped: false,
      preferences: { defaultErrorThreshold: 5, defaultWindowMinutes: 5, defaultMinRequests: 5, theme: 'dark-navy' },
    };
  });

  test('OnboardingTutorial welcomes first-time user, navigates Next/Previous through 6 steps, and finishes', async () => {
    api.patch.mockResolvedValueOnce({ data: { data: { ...mockUser, tutorialCompleted: true } } });

    render(
      <MemoryRouter>
        <OnboardingTutorial />
      </MemoryRouter>,
    );

    expect(screen.getByText('Welcome to DevPulse!')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /start tutorial/i }));

    expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();
    expect(screen.getByText('Understand Your Dashboard')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^next$/i }));
    expect(screen.getByText('Step 2 of 6')).toBeInTheDocument();
    expect(screen.getByText('Scan Your Website')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /previous/i }));
    expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();

    for (let i = 0; i < 5; i += 1) {
      await userEvent.click(screen.getByRole('button', { name: /^next$/i }));
    }
    expect(screen.getByText('Step 6 of 6')).toBeInTheDocument();
    expect(screen.getByText("You're ready to use DevPulse!")).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /go to dashboard/i }));
    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/auth/tutorial', { tutorialCompleted: true, tutorialSkipped: false });
      expect(mockUpdateLocalUser).toHaveBeenCalled();
    });
  });

  test('OnboardingTutorial allows skipping immediately and stays hidden when already completed', async () => {
    api.patch.mockResolvedValueOnce({ data: { data: { ...mockUser, tutorialSkipped: true } } });

    const { rerender } = render(
      <MemoryRouter>
        <OnboardingTutorial />
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole('button', { name: /skip tutorial/i }));
    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/auth/tutorial', { tutorialSkipped: true });
    });

    mockUser = { ...mockUser, tutorialCompleted: true };
    rerender(
      <MemoryRouter>
        <OnboardingTutorial />
      </MemoryRouter>,
    );
    expect(screen.queryByText('Welcome to DevPulse!')).not.toBeInTheDocument();
  });

  test('WebsiteScannerPage submits a URL and displays the generated scan report', async () => {
    api.get.mockResolvedValue({ data: { data: [], pagination: { page: 1, pages: 1, total: 0 } } });
    api.post.mockResolvedValueOnce({
      data: {
        message: 'Website scan completed (Healthy)',
        data: {
          _id: 'scan1',
          websiteUrl: 'https://www.example.com',
          finalUrl: 'https://www.example.com/',
          scanStatus: 'Healthy',
          isAvailable: true,
          httpStatusCode: 200,
          responseTime: 132,
          responseCategory: 'Fast',
          sslStatus: 'Valid',
          sslDetails: 'Valid HTTPS certificate issued by DigiCert',
          pagesChecked: 3,
          brokenLinks: 0,
          successfulPages: 3,
          checkedLinks: [{ url: 'https://www.example.com/', statusCode: 200, ok: true, responseTime: 132, error: '' }],
          detectedIssues: [],
          recommendations: ['No immediate public issues detected.'],
          createdAt: new Date().toISOString(),
        },
      },
    });

    render(
      <MemoryRouter>
        <WebsiteScannerPage />
      </MemoryRouter>,
    );

    await userEvent.type(screen.getByLabelText(/website url/i), 'https://www.example.com');
    await userEvent.click(screen.getByRole('button', { name: /scan website/i }));

    expect(await screen.findByText('Scan Report')).toBeInTheDocument();
    expect(screen.getAllByText('132 ms').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('3/3 OK')).toBeInTheDocument();
    expect(screen.getByText('Valid')).toBeInTheDocument();
  });

  test('SettingsPage Restart Tutorial button calls PATCH /api/auth/tutorial with restart: true', async () => {
    api.get.mockResolvedValueOnce({ data: { data: [] } });
    api.patch.mockResolvedValueOnce({
      data: { data: { ...mockUser, tutorialCompleted: false, tutorialSkipped: false } },
    });

    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole('button', { name: /restart tutorial/i }));
    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/auth/tutorial', { restart: true });
      expect(mockUpdateLocalUser).toHaveBeenCalled();
    });
  });

  test('EventsPage and IncidentsPage correctly render standard backend array responses', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/events') {
        return Promise.resolve({
          data: {
            data: [{ _id: 'ev1', application: { name: 'grok' }, method: 'GET', endpoint: 'https://console.x.ai/', eventType: 'error', statusCode: 200, responseTime: 1390, message: 'JSON parse error', timestamp: new Date().toISOString() }],
            pagination: { page: 1, limit: 15, total: 1, pages: 1 },
          },
        });
      }
      if (url === '/incidents') {
        return Promise.resolve({
          data: {
            data: [{ _id: 'inc1', incidentCode: 'INC-1234', title: 'API monitor down: grok', monitoringTarget: { name: 'grok' }, endpoint: 'https://console.x.ai/', severity: 'High', status: 'Open', createdAt: new Date().toISOString() }],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <MemoryRouter>
        <EventsPage />
        <IncidentsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('JSON parse error')).toBeInTheDocument();
    expect(await screen.findByText('API monitor down: grok')).toBeInTheDocument();
  });

  test('ApplicationsPage Add Monitor modal allows pasting an API Key directly and auto-fills provider URL', async () => {
    api.get.mockResolvedValue({ data: { data: [] } });
    render(
      <MemoryRouter>
        <ApplicationsPage />
      </MemoryRouter>,
    );

    await userEvent.click(await screen.findByRole('button', { name: /add api \/ scheduled url/i }));
    const keyInput = screen.getByLabelText(/paste api key directly/i);
    const urlInput = screen.getByLabelText(/api endpoint url/i);

    await userEvent.type(keyInput, 'unknown-prefix-123');
    expect(screen.getByText(/unknown key prefix/i)).toBeInTheDocument();

    await userEvent.clear(keyInput);
    await userEvent.type(keyInput, 'xai-test-key-5678');
    expect(urlInput).toHaveValue('https://api.x.ai/v1/models');

    await userEvent.clear(keyInput);
    await userEvent.type(keyInput, 'nvapi-test-key-9876');
    expect(urlInput).toHaveValue('https://integrate.api.nvidia.com/v1/models');
  });
});
