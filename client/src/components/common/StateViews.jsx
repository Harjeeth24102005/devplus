import { AlertCircle, Inbox, Loader2 } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading...', fullScreen = false }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-3 text-[#71717A] ${fullScreen ? 'min-h-screen bg-[#F5F2EB]' : 'min-h-[240px]'}`}>
      <Loader2 className="w-6 h-6 animate-spin text-[#1D4ED8]" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

export function EmptyState({ title = 'No data found', description, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4">
      <div className="rounded-md border border-[#D6D3D1] bg-[#EEEAE1] p-3 text-[#1D4ED8] mb-3">
        <Inbox className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-semibold text-[#18181B]">{title}</h3>
      {description && <p className="text-xs text-[#71717A] mt-1 max-w-md leading-relaxed">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="flex items-center justify-between gap-4 rounded-md border border-[#B91C1C]/35 bg-[#B91C1C]/8 px-4 py-3 text-sm text-[#B91C1C] mb-4">
      <div className="flex items-center gap-2.5">
        <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded border border-[#B91C1C]/35 bg-white px-3 py-1 text-xs font-semibold text-[#B91C1C] hover:bg-[#EEEAE1]"
        >
          Retry
        </button>
      )}
    </div>
  );
}
