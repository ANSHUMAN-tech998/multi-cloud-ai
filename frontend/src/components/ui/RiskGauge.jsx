// frontend/src/components/ui/RiskGauge.jsx
import AnimatedNumber from './AnimatedNumber';

export default function RiskGauge({ 
  probability = 0, 
  riskLevel = null, 
  decisionGate = 80.0,
  size = 'md' 
}) {
  const prob = Number(probability) || 0;
  const clampedProb = Math.min(100, Math.max(0, prob));

  // Determine standard risk tier if not provided or to ensure sync
  const calculatedRisk = clampedProb >= 80.0 
    ? 'CRITICAL' 
    : clampedProb >= 50.0 
    ? 'HIGH' 
    : clampedProb >= 25.0 
    ? 'MEDIUM' 
    : 'LOW';

  const activeRisk = (riskLevel ? String(riskLevel).toUpperCase() : calculatedRisk);

  // Determine color theme
  const getRiskColors = () => {
    if (clampedProb >= 80 || activeRisk === 'CRITICAL') {
      return {
        text: 'text-rose-400',
        stroke: '#F43F5E',
        bgGlow: 'shadow-[0_0_25px_rgba(244,63,94,0.3)]',
        badgeBg: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
        label: 'CRITICAL RISK'
      };
    }
    if (clampedProb >= 50 || activeRisk === 'HIGH') {
      return {
        text: 'text-rose-400',
        stroke: '#F43F5E',
        bgGlow: 'shadow-[0_0_25px_rgba(244,63,94,0.3)]',
        badgeBg: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
        label: 'HIGH RISK'
      };
    }
    if (clampedProb >= 25 || activeRisk === 'MEDIUM') {
      return {
        text: 'text-amber-400',
        stroke: '#F59E0B',
        bgGlow: 'shadow-[0_0_25px_rgba(245,158,11,0.3)]',
        badgeBg: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
        label: 'MEDIUM RISK'
      };
    }
    return {
      text: 'text-emerald-400',
      stroke: '#10B981',
      bgGlow: 'shadow-[0_0_25px_rgba(16,185,129,0.3)]',
      badgeBg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
      label: 'LOW RISK'
    };
  };

  const colors = getRiskColors();

  // SVG Gauge Math (Full 360-degree circular progress ring)
  const radius = 64;
  const strokeWidth = 10;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clampedProb / 100) * circumference;
  const gateDashoffset = circumference - (decisionGate / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center p-4">
      <div className="relative flex items-center justify-center">
        {/* SVG Circular Meter */}
        <svg 
          className="w-44 h-44 -rotate-90 transform"
          viewBox="0 0 160 160"
        >
          {/* Background Track */}
          <circle
            cx="80"
            cy="80"
            r={radius}
            stroke="#1C273D"
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          
          {/* Decision Gate marker (80%) */}
          <circle
            cx="80"
            cy="80"
            r={radius}
            stroke="#3B82F6"
            strokeWidth={strokeWidth + 2}
            fill="transparent"
            strokeDasharray={`3 ${circumference}`}
            strokeDashoffset={gateDashoffset}
            strokeLinecap="butt"
          />

          {/* Active Value Arc (0% to 100% full circle) */}
          <circle
            cx="80"
            cy="80"
            r={radius}
            stroke={colors.stroke}
            strokeWidth={strokeWidth}
            fill="transparent"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-700 ease-out"
          />
        </svg>

        {/* Center Label */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            Failure Probability
          </span>
          <div className="flex items-baseline justify-center">
            <span className={`text-3xl font-bold font-mono tracking-tight ${colors.text}`}>
              <AnimatedNumber value={prob} />
            </span>
            <span className={`text-base font-bold font-mono ${colors.text}`}>%</span>
          </div>
          <span className="text-[10px] font-mono text-slate-400 mt-0.5">
            Gate: {decisionGate}%
          </span>
        </div>
      </div>

      {/* Risk Level Badge */}
      <div className="mt-2 text-center">
        <span className={`inline-block px-3 py-1 rounded-full text-xs font-bold font-mono uppercase tracking-wider border ${colors.badgeBg} ${colors.bgGlow}`}>
          {activeRisk}
        </span>
        <p className="text-[11px] text-slate-400 font-mono mt-1.5">
          {clampedProb >= decisionGate 
            ? '⚠️ Failover Advisory Gate Triggered' 
            : '✓ Operating Within Safe Health Thresholds'}
        </p>
      </div>
    </div>
  );
}
