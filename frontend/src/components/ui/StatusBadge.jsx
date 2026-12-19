// frontend/src/components/ui/StatusBadge.jsx
export default function StatusBadge({ status, size = 'sm', ping = false }) {
  const getBadgeConfig = () => {
    const s = String(status || '').toLowerCase();
    switch (s) {
      case 'healthy':
      case 'operational':
      case 'active':
      case 'success':
      case 'completed':
      case 'resolved':
        return {
          bg: 'bg-emerald-500/10',
          text: 'text-emerald-400',
          border: 'border-emerald-500/30',
          dot: 'bg-emerald-400',
          label: status
        };
      case 'warning':
      case 'degraded':
      case 'medium':
      case 'in progress':
      case 'investigating':
      case 'migrating':
        return {
          bg: 'bg-amber-500/10',
          text: 'text-amber-400',
          border: 'border-amber-500/30',
          dot: 'bg-amber-400',
          label: status
        };
      case 'critical':
      case 'high':
      case 'failed':
      case 'error':
      case 'failure':
        return {
          bg: 'bg-rose-500/10',
          text: 'text-rose-400',
          border: 'border-rose-500/30',
          dot: 'bg-rose-400',
          label: status
        };
      case 'standby':
      case 'replica':
      case 'ready':
      case 'pending':
        return {
          bg: 'bg-cyan-500/10',
          text: 'text-cyan-400',
          border: 'border-cyan-500/30',
          dot: 'bg-cyan-400',
          label: status
        };
      case 'low':
        return {
          bg: 'bg-emerald-500/10',
          text: 'text-emerald-400',
          border: 'border-emerald-500/30',
          dot: 'bg-emerald-400',
          label: status
        };
      default:
        return {
          bg: 'bg-slate-800',
          text: 'text-slate-300',
          border: 'border-slate-700',
          dot: 'bg-slate-400',
          label: status || 'Unknown'
        };
    }
  };

  const config = getBadgeConfig();
  const sizeClasses = size === 'xs' 
    ? 'text-[10px] px-2 py-0.5' 
    : size === 'md' 
    ? 'text-xs px-2.5 py-1' 
    : 'text-xs px-2 py-0.5';

  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold font-mono rounded border uppercase tracking-wider backdrop-blur-xs ${config.bg} ${config.text} ${config.border} ${sizeClasses}`}>
      <span className="relative flex h-1.5 w-1.5 shrink-0">
        {ping && <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${config.dot}`}></span>}
        <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${config.dot}`}></span>
      </span>
      <span>{config.label}</span>
    </span>
  );
}
