export default function StatCard({ label, value, subtext, icon: Icon, tone = 'cobalt' }) {
  const toneStyles = {
    cobalt: 'text-[#1D4ED8] bg-[#1D4ED8]/8 border-[#1D4ED8]/20',
    cyan: 'text-[#1D4ED8] bg-[#1D4ED8]/8 border-[#1D4ED8]/20',
    blue: 'text-[#1D4ED8] bg-[#1D4ED8]/8 border-[#1D4ED8]/20',
    green: 'text-[#15803D] bg-[#15803D]/8 border-[#15803D]/20',
    red: 'text-[#B91C1C] bg-[#B91C1C]/8 border-[#B91C1C]/20',
    amber: 'text-[#B45309] bg-[#B45309]/8 border-[#B45309]/20',
    neutral: 'text-[#18181B] bg-[#EEEAE1] border-[#D6D3D1]',
  }[tone] || 'text-[#1D4ED8] bg-[#1D4ED8]/8 border-[#1D4ED8]/20';

  return (
    <article className="dp-card p-4 transition-colors hover:border-[#A8A29E]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#71717A] uppercase tracking-wider">{label}</span>
        {Icon && (
          <div className={`rounded border p-1.5 ${toneStyles}`}>
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <strong className="text-2xl font-bold tracking-tight text-[#18181B] tabular-nums">{value}</strong>
        {subtext && <span className="text-xs text-[#71717A]">{subtext}</span>}
      </div>
    </article>
  );
}
