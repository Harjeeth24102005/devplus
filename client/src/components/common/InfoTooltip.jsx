import { Info } from 'lucide-react';

export default function InfoTip({ text, title }) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-[#D6D3D1] bg-[#EEEAE1] px-3.5 py-2.5 text-xs text-[#18181B]">
      <Info className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
      <div>
        {title && <strong className="text-[#18181B] mr-1">{title}:</strong>}
        <span className="text-[#52525B] leading-relaxed">{text}</span>
      </div>
    </div>
  );
}
