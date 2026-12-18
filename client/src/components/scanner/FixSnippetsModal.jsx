import { useState } from 'react';
import { Check, Copy, Info, X } from 'lucide-react';
import { PLATFORMS, getFixInfo } from '../../services/fixes';

export default function FixSnippetsModal({ check, onClose }) {
  const [platform, setPlatform] = useState(PLATFORMS[0].id);
  const [copied, setCopied] = useState(false);

  if (!check) return null;

  const info = check.fixKey ? getFixInfo(check.fixKey) : null;
  const snippets = check.fixSnippets || info?.snippets || null;
  const cautionNote = check.cautionNote || info?.cautionNote || '';
  const codeText = snippets?.[platform] || check.fix || 'Follow server configuration documentation for your hosting provider.';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback not critical
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fix-modal-title"
    >
      <div className="w-full max-w-2xl rounded-md border border-[#D6D3D1] bg-[#FFFFFF] shadow-lg overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-[#D6D3D1] bg-[#F5F2EB] px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">How to Fix</p>
            <h2 id="fix-modal-title" className="text-base font-bold text-[#18181B] mt-0.5">
              {check.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fix guide"
            className="rounded p-1.5 text-[#52525B] hover:bg-[#EEEAE1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {check.whyItMatters && (
            <p className="text-xs text-[#3F3F46] leading-relaxed">
              <strong className="text-[#18181B]">Why it matters: </strong>
              {check.whyItMatters}
            </p>
          )}

          {cautionNote && (
            <div className="flex items-start gap-2 rounded border border-[#92400E]/35 bg-[#B45309]/10 p-3 text-xs text-[#78350F]">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{cautionNote}</span>
            </div>
          )}

          {snippets ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Hosting and server platforms">
                {PLATFORMS.map((p) => {
                  const active = platform === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setPlatform(p.id);
                        setCopied(false);
                      }}
                      className={`rounded border px-2.5 py-1 text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                        active
                          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                          : 'border-[#D6D3D1] bg-[#FFFFFF] text-[#18181B] hover:bg-[#EEEAE1]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <div className="relative rounded border border-[#D6D3D1] bg-[#18181B] p-3.5 text-xs text-[#F5F2EB] font-mono overflow-x-auto">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="float-right ml-3 inline-flex items-center gap-1 rounded border border-[#52525B] bg-[#27272A] px-2 py-1 text-[11px] font-sans text-white hover:bg-[#3F3F46] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy snippet'}
                </button>
                <pre className="whitespace-pre-wrap break-all">{codeText}</pre>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#18181B] rounded border border-[#D6D3D1] bg-[#F5F2EB] p-3">
              {check.fix}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
