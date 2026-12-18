import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, Check, Lock, Mail, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ErrorBanner } from '../components/common/StateViews';
import { checkPasswordRules } from '../services/formatters';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const rules = checkPasswordRules(form.password);
  const allRulesMet = rules.every((r) => r.met);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirmPassword) {
      setError('Password and confirm password do not match.');
      return;
    }
    if (!allRulesMet) {
      setError('Please meet all password strength requirements.');
      return;
    }

    setLoading(true);
    try {
      await register(form);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to register account.');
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
            <span className="font-heading font-bold text-lg tracking-tight block leading-none text-[#18181B]">
              DevPulse
            </span>
            <span className="text-[11px] uppercase tracking-wider text-[#71717A] font-semibold">
              Website & API Monitoring
            </span>
          </div>
        </div>

        <h1 className="text-2xl font-bold text-[#18181B]">Create your account</h1>
        <p className="text-sm text-[#71717A] mt-1 mb-6">
          Start monitoring websites, APIs, application telemetry, and automated incidents.
        </p>

        <ErrorBanner message={error} />

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="reg-name" className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1.5">
              Full name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="reg-name"
                type="text"
                required
                minLength={2}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Alex Rivera"
                className="dp-input w-full pl-10 pr-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1.5">
              Email address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="reg-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="alex@example.com"
                className="dp-input w-full pl-10 pr-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="reg-password"
                type="password"
                required
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Create a strong password"
                className="dp-input w-full pl-10 pr-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="mt-2 grid grid-cols-1 gap-1">
              {rules.map((rule) => (
                <div key={rule.label} className={`flex items-center gap-1.5 text-[11px] ${rule.met ? 'text-[#15803D] font-medium' : 'text-[#71717A]'}`}>
                  <Check className={`w-3 h-3 ${rule.met ? 'opacity-100' : 'opacity-30'}`} />
                  <span>{rule.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="reg-confirm" className="block text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-1.5">
              Confirm password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="reg-confirm"
                type="password"
                required
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                placeholder="Re-enter your password"
                className="dp-input w-full pl-10 pr-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="dp-btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? 'Creating account...' : 'Create account'}
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#71717A]">
          Already have an account?{' '}
          <Link to="/login" className="text-[#1D4ED8] hover:underline font-semibold">
            Sign in
          </Link>
        </p>
      </section>
    </div>
  );
}
