// frontend/src/components/ui/MetricCard.jsx
import AnimatedNumber from './AnimatedNumber';

export default function MetricCard({
  title,
  value,
  unit = '',
  secondary,
  icon: Icon,
  iconColor = 'text-amber-400',
  iconBg = 'bg-amber-500/10 border-amber-500/20',
  trend,
  trendType = 'neutral',
  onClick,
  className = '',
  badge = null
}) {
  const getTrendStyle = () => {
    switch (trendType) {
      case 'positive':
        return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
      case 'warning':
        return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
      case 'negative':
      case 'critical':
        return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
      default:
        return 'text-slate-400 bg-slate-800 border-slate-700';
    }
  };

  return (
    <div
      onClick={onClick}
      className={`bg-[#111827]/90 border border-[#223049] rounded-xl p-5 shadow-lg shadow-black/20 hover:border-slate-600 hover:shadow-black/40 transition-all duration-200 ease-out ${
        onClick ? 'cursor-pointer group' : ''
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3.5">
          {Icon && (
            <div className={`p-2.5 rounded-xl border shrink-0 ${iconBg}`}>
              <Icon size={20} className={iconColor} />
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              {title}
            </p>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-2xl sm:text-3xl font-bold text-slate-100 font-mono tracking-tight">
                {typeof value === 'number' ? <AnimatedNumber value={value} /> : (value ?? '—')}
              </span>
              {unit && <span className="text-sm font-semibold text-slate-400 font-mono">{unit}</span>}
            </div>
          </div>
        </div>

        {badge ? (
          badge
        ) : trend ? (
          <span className={`text-[11px] font-semibold font-mono px-2 py-0.5 rounded border uppercase shrink-0 ${getTrendStyle()}`}>
            {trend}
          </span>
        ) : null}
      </div>

      {secondary && (
        <div className="mt-3.5 pt-2.5 border-t border-[#1C273D] flex items-center justify-between text-xs text-slate-400">
          <span className="truncate">{secondary}</span>
          {onClick && (
            <span className="text-[11px] text-amber-400 font-medium opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-2">
              View →
            </span>
          )}
        </div>
      )}
    </div>
  );
}
