import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, Sparkles, X } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

export const TUTORIAL_STEPS = [
  {
    step: 1,
    target: 'dashboard',
    route: '/',
    title: 'Understand Your Dashboard',
    description: 'This is your control center. Here you can see your website scan results, application performance and active incidents.',
  },
  {
    step: 2,
    target: 'scanner',
    route: '/scanner',
    title: 'Scan Your Website',
    description: 'Enter your website URL to check whether it is reachable, measure response time and identify publicly accessible page problems.',
  },
  {
    step: 3,
    target: 'applications',
    route: '/applications',
    title: 'Connect Your Application',
    description: 'Register an application and generate an API key. Integrate this key into your backend to start sending monitoring events.',
  },
  {
    step: 4,
    target: 'events',
    route: '/events',
    title: 'Monitor Application Events',
    description: 'View successful requests, failed requests, slow responses and other events sent by your application.',
  },
  {
    step: 5,
    target: 'incidents',
    route: '/incidents',
    title: 'Manage Incidents',
    description: 'When configured error thresholds are exceeded, DevPulse can automatically create an incident. Investigate it, assign it and track it until resolution.',
  },
  {
    step: 6,
    target: null,
    route: '/',
    title: "You're ready to use DevPulse!",
    description: 'You can now scan a website or connect an application. You can also revisit this tutorial whenever you need help.',
  },
];

export default function OnboardingTutorial({ onHighlightChange }) {
  const { user, updateLocalUser } = useAuth();
  const navigate = useNavigate();

  // mode: 'welcome' | 'guided' | 'closed'
  const [mode, setMode] = useState('closed');
  const [stepIndex, setStepIndex] = useState(0);
  const [saving, setSaving] = useState(false);

  const shouldAutoShow = Boolean(user && !user.tutorialCompleted && !user.tutorialSkipped);

  useEffect(() => {
    if (shouldAutoShow) {
      setMode('welcome');
      setStepIndex(0);
    } else {
      setMode('closed');
      onHighlightChange?.(null);
    }
  }, [shouldAutoShow]);

  useEffect(() => {
    if (mode === 'guided') {
      const current = TUTORIAL_STEPS[stepIndex];
      onHighlightChange?.(current?.target || null);
    } else {
      onHighlightChange?.(null);
    }
  }, [mode, stepIndex, onHighlightChange]);

  if (!user || mode === 'closed') return null;

  const persistTutorialState = async (payload) => {
    setSaving(true);
    try {
      const { data } = await api.patch('/auth/tutorial', payload);
      updateLocalUser(data.data);
    } catch {
      // Fall back to updating local state so user is never trapped in the modal
      updateLocalUser({ ...user, ...payload });
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    await persistTutorialState({ tutorialSkipped: true });
    setMode('closed');
  };

  const handleFinish = async () => {
    await persistTutorialState({ tutorialCompleted: true, tutorialSkipped: false });
    setMode('closed');
    navigate('/');
  };

  const handleStart = () => {
    setStepIndex(0);
    setMode('guided');
    navigate('/');
  };

  const handleNext = () => {
    if (stepIndex < TUTORIAL_STEPS.length - 1) {
      const next = stepIndex + 1;
      setStepIndex(next);
      if (TUTORIAL_STEPS[next].route) {
        navigate(TUTORIAL_STEPS[next].route);
      }
    }
  };

  const handlePrev = () => {
    if (stepIndex > 0) {
      const prev = stepIndex - 1;
      setStepIndex(prev);
      if (TUTORIAL_STEPS[prev].route) {
        navigate(TUTORIAL_STEPS[prev].route);
      }
    }
  };

  if (mode === 'welcome') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4" role="dialog" aria-modal="true" aria-labelledby="tutorial-welcome-title">
        <div className="dp-card w-full max-w-lg p-6 sm:p-8 shadow-md">
          <div className="flex items-start justify-between gap-4">
            <div className="w-10 h-10 rounded-md bg-[#1D4ED8] text-white flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <button
              type="button"
              onClick={handleSkip}
              disabled={saving}
              className="text-[#71717A] hover:text-[#18181B] p-1"
              aria-label="Close welcome tutorial"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <h2 id="tutorial-welcome-title" className="text-2xl font-bold text-[#18181B] mt-4">
            Welcome to DevPulse!
          </h2>
          <p className="text-sm font-medium text-[#1D4ED8] mt-1">
            Your central platform for website health checks, application monitoring and incident management.
          </p>
          <p className="text-sm text-[#71717A] mt-3 leading-relaxed">
            DevPulse helps you understand whether your website is working correctly and identify problems in your applications.
          </p>

          <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleSkip}
              disabled={saving}
              className="dp-btn-secondary px-4 py-2.5 text-sm"
            >
              Skip Tutorial
            </button>
            <button
              type="button"
              onClick={handleStart}
              className="dp-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm"
            >
              <Compass className="w-4 h-4" />
              Start Tutorial
            </button>
          </div>
        </div>
      </div>
    );
  }

  const current = TUTORIAL_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;
  const progressPct = ((stepIndex + 1) / TUTORIAL_STEPS.length) * 100;

  return (
    <div
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 sm:w-[440px]"
      role="dialog"
      aria-modal="false"
      aria-label="Interactive DevPulse Tutorial"
    >
      <div className="dp-card border-[#1D4ED8] p-5 shadow-md">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
            Step {current.step} of {TUTORIAL_STEPS.length}
          </span>
          <button
            type="button"
            onClick={handleSkip}
            disabled={saving}
            className="text-xs text-[#71717A] hover:text-[#18181B] font-medium"
          >
            Skip Tutorial
          </button>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-1.5 rounded-full bg-[#EEEAE1] overflow-hidden mb-4">
          <div
            className="h-full bg-[#1D4ED8] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex items-start gap-3">
          {isLast && (
            <div className="rounded-md bg-[#15803D]/10 text-[#15803D] p-2 shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          )}
          <div>
            <h3 className="text-base font-bold text-[#18181B]">{current.title}</h3>
            <p className="text-xs sm:text-sm text-[#71717A] mt-1.5 leading-relaxed">{current.description}</p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handlePrev}
            disabled={isFirst || saving}
            className="dp-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Previous
          </button>

          <div className="flex items-center gap-2">
            {!isLast ? (
              <button
                type="button"
                onClick={handleNext}
                className="dp-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                Next
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                disabled={saving}
                className="rounded-md bg-[#15803D] hover:bg-[#166534] text-white px-4 py-2 text-xs font-semibold transition disabled:opacity-50"
              >
                Go to Dashboard
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
