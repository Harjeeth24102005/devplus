import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = true,
  loading = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4">
      <div className="dp-card w-full max-w-md p-6 shadow-md">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`rounded-md border p-2 shrink-0 ${
                danger
                  ? 'border-[#B91C1C]/30 bg-[#B91C1C]/10 text-[#B91C1C]'
                  : 'border-[#1D4ED8]/30 bg-[#1D4ED8]/10 text-[#1D4ED8]'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#18181B]">{title}</h3>
              <p className="text-sm text-[#71717A] mt-1 leading-relaxed">{message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-[#71717A] hover:text-[#18181B]"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="dp-btn-secondary px-4 py-2 text-sm disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`rounded-md px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-50 ${
              danger ? 'bg-[#B91C1C] hover:bg-[#991B1B]' : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
