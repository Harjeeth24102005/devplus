import { useState } from 'react';
import { BellRing, Compass, KeyRound, LogOut, RotateCcw, Save, Sliders, User } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ErrorBanner } from '../components/common/StateViews';
import { checkPasswordRules } from '../services/formatters';

export default function SettingsPage() {
  const { user, updateLocalUser, logout } = useAuth();
  const toast = useToast();

  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    defaultErrorThreshold: user?.preferences?.defaultErrorThreshold ?? 5,
    theme: user?.preferences?.theme || 'editorial',
    emailAlertsEnabled: Boolean(user?.preferences?.emailAlertsEnabled),
    notificationEmail: user?.preferences?.notificationEmail || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [savingPw, setSavingPw] = useState(false);
  const [restartingTutorial, setRestartingTutorial] = useState(false);
  const [error, setError] = useState('');

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setError('');
    setSavingProfile(true);
    try {
      const { data } = await api.patch('/auth/profile', {
        name: profileForm.name,
        email: profileForm.email,
        preferences: {
          defaultErrorThreshold: Number(profileForm.defaultErrorThreshold),
          theme: profileForm.theme,
          emailAlertsEnabled: profileForm.emailAlertsEnabled,
          notificationEmail: profileForm.notificationEmail,
        },
      });
      updateLocalUser(data.data);
      toast.success('Profile and preferences saved');
    } catch (err) {
      const msg = err.response?.data?.message || 'Unable to update settings';
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setError('');
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    const rules = checkPasswordRules(pwForm.newPassword);
    if (!rules.every((r) => r.met)) {
      setError('New password does not meet all security requirements.');
      return;
    }
    setSavingPw(true);
    try {
      await api.patch('/auth/password', {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      toast.success('Password updated successfully');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      const msg = err.response?.data?.message || 'Unable to change password';
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingPw(false);
    }
  };

  const handleRestartTutorial = async () => {
    setRestartingTutorial(true);
    try {
      const { data } = await api.patch('/auth/tutorial', { restart: true });
      updateLocalUser(data.data);
      toast.success('Onboarding tutorial restarted');
    } catch {
      toast.error('Unable to restart tutorial');
    } finally {
      setRestartingTutorial(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#18181B]">Settings & Preferences</h1>
        <p className="text-sm text-[#71717A] mt-0.5">
          Manage your account, monitoring defaults, alert email preferences, security, and onboarding.
        </p>
      </div>

      <ErrorBanner message={error} />

      {/* Profile, Monitoring Defaults & Notifications */}
      <form onSubmit={handleProfileSave} className="dp-card p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-[#D6D3D1] pb-3">
          <User className="w-4 h-4 text-[#1D4ED8]" />
          <h2 className="text-base font-bold text-[#18181B]">Profile & Monitoring Preferences</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
              Full Name
            </label>
            <input
              id="set-name"
              type="text"
              required
              value={profileForm.name}
              onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
              className="dp-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="set-email" className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
              Email Address
            </label>
            <input
              id="set-email"
              type="email"
              required
              value={profileForm.email}
              onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
              className="dp-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="set-threshold" className="block text-xs font-semibold uppercase text-[#71717A] mb-1 flex items-center gap-1">
              <Sliders className="w-3.5 h-3.5 text-[#1D4ED8]" />
              Default Error Threshold (%)
            </label>
            <input
              id="set-threshold"
              type="number"
              min="1"
              max="100"
              value={profileForm.defaultErrorThreshold}
              onChange={(e) => setProfileForm({ ...profileForm, defaultErrorThreshold: e.target.value })}
              className="dp-input w-full px-3 py-2 text-sm tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="set-theme" className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
              Interface Density
            </label>
            <select
              id="set-theme"
              value={profileForm.theme}
              onChange={(e) => setProfileForm({ ...profileForm, theme: e.target.value })}
              className="dp-input w-full px-3 py-2 text-sm"
            >
              <option value="editorial">Editorial Warm (Default)</option>
              <option value="compact">Editorial Compact</option>
            </select>
          </div>
        </div>

        <div className="rounded-md border border-[#D6D3D1] bg-[#EEEAE1]/50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#1D4ED8]" />
              <div>
                <p className="text-sm font-semibold text-[#18181B]">Email Alert Notifications</p>
                <p className="text-xs text-[#71717A]">
                  Send incident and rule breach alerts via Nodemailer when SMTP is configured on the server.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={profileForm.emailAlertsEnabled}
              onChange={(e) => setProfileForm({ ...profileForm, emailAlertsEnabled: e.target.checked })}
              aria-label="Enable Email Alert Notifications"
              className="w-4 h-4 accent-[#1D4ED8]"
            />
          </div>

          {profileForm.emailAlertsEnabled && (
            <div>
              <label htmlFor="set-notif-email" className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
                Alert Recipient Email (optional override)
              </label>
              <input
                id="set-notif-email"
                type="email"
                value={profileForm.notificationEmail}
                onChange={(e) => setProfileForm({ ...profileForm, notificationEmail: e.target.value })}
                placeholder={profileForm.email}
                className="dp-input w-full px-3 py-2 text-sm"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="dp-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {savingProfile ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Password Update */}
      <form onSubmit={handlePasswordChange} className="dp-card p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#D6D3D1] pb-3">
          <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
          <h2 className="text-base font-bold text-[#18181B]">Change Password</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="pw-current" className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
              Current Password
            </label>
            <input
              id="pw-current"
              type="password"
              required
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              className="dp-input w-full px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="pw-new" className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
              New Password
            </label>
            <input
              id="pw-new"
              type="password"
              required
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
              className="dp-input w-full px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="pw-confirm" className="block text-xs font-semibold uppercase text-[#71717A] mb-1">
              Confirm New Password
            </label>
            <input
              id="pw-confirm"
              type="password"
              required
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
              className="dp-input w-full px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPw}
            className="dp-btn-secondary px-4 py-2 text-sm disabled:opacity-50"
          >
            {savingPw ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>

      {/* Tutorial & Logout */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="dp-card p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Compass className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-[#18181B]">Interactive Tutorial</h3>
              <p className="text-xs text-[#71717A] mt-0.5">
                Restart the step-by-step DevPulse onboarding walkthrough.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRestartTutorial}
            disabled={restartingTutorial}
            className="dp-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restart Tutorial
          </button>
        </section>

        <section className="dp-card p-5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[#18181B]">Account Session</h3>
            <p className="text-xs text-[#71717A] mt-0.5">Sign out of DevPulse on this browser.</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="rounded-md border border-[#B91C1C]/40 bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#B91C1C]/8 inline-flex items-center gap-1.5 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </section>
      </div>
    </div>
  );
}
