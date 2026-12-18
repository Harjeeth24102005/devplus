import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, ArrowLeft, CheckCircle2, KeyRound, Mail } from 'lucide-react';
import api from '../services/api';
import { ErrorBanner } from '../components/common/StateViews';

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState('request'); // 'request' | 'reset' | 'done'
  const [email, setEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [serverNote, setServerNote] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequestReset = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email });
      setServerNote(data.message || 'If that email exists, reset instructions have been sent.');
      if (data.data?.resetToken) {
        // When SMTP is not configured in local assessment mode, token is returned for verification
        setResetToken(data.data.resetToken);
      }
      setStep('reset');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to process reset request.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/reset-password', {
        token: resetToken,
        newPassword,
        confirmPassword,
      });
      setStep('done');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F2EB] text-[#18181B] flex items-center justify-center p-4">
      <section className="dp-card w-full max-w-md p-8">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-9 h-9 rounded-md bg-[#1D4ED8] flex items-center justify-center text-white">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <span className="font-heading font-bold text-lg tracking-tight block leading-none">DevPulse</span>
            <span className="text-[11px] uppercase tracking-wider text-[#71717A] font-semibold">Account Recovery</span>
          </div>
        </div>

        <h1 className="text-2xl font-bold text-[#18181B]">Reset your password</h1>
        <p className="text-sm text-[#71717A] mt-1 mb-6">
          Request a single-use reset token to set a new password for your DevPulse account.
        </p>

        <ErrorBanner message={error} />

        {step === 'request' && (
          <form onSubmit={handleRequestReset} className="space-y-4">
            <div>
              <label htmlFor="fp-email" className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1.5">
                Registered Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="fp-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="developer@company.com"
                  className="dp-input w-full pl-10 pr-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="dp-btn-primary w-full py-2.5 text-sm disabled:opacity-50"
            >
              {loading ? 'Sending request...' : 'Request Reset Token'}
            </button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            {serverNote && (
              <div className="rounded-md border border-[#D6D3D1] bg-[#EEEAE1] p-3 text-xs text-[#18181B]">
                {serverNote}
              </div>
            )}

            <div>
              <label htmlFor="fp-token" className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1.5">
                Reset Token
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="fp-token"
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste your reset token"
                  className="dp-input w-full pl-10 pr-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor="fp-new-pass" className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1.5">
                New Password
              </label>
              <input
                id="fp-new-pass"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 chars with upper, lower, number, symbol"
                className="dp-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="fp-confirm-pass" className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1.5">
                Confirm New Password
              </label>
              <input
                id="fp-confirm-pass"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
                className="dp-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="dp-btn-primary w-full py-2.5 text-sm disabled:opacity-50"
            >
              {loading ? 'Updating password...' : 'Update Password'}
            </button>
          </form>
        )}

        {step === 'done' && (
          <div className="space-y-4 text-center py-2">
            <div className="w-11 h-11 rounded-md bg-[#15803D]/10 text-[#15803D] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium text-[#18181B]">Your password has been updated.</p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="dp-btn-primary w-full py-2.5 text-sm"
            >
              Continue to Sign In
            </button>
          </div>
        )}

        <div className="mt-6 text-center">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#71717A] hover:text-[#1D4ED8]">
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Sign In
          </Link>
        </div>
      </section>
    </div>
  );
}
