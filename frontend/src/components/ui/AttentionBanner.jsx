import { AlertTriangle, ShieldAlert, CheckCircle2, ArrowRight } from 'lucide-react';
import StatusBadge from './StatusBadge';
import AnimatedNumber from './AnimatedNumber';
import InfoTooltip from './InfoTooltip';

export default function AttentionBanner({ alerts = [], onInvestigate, onReviewFailover }) {
  // Filter for actual actionable alerts (CRITICAL or WARNING)
  const actionableAlerts = alerts.filter(a => a.severity === 'CRITICAL' || a.severity === 'WARNING');
  const hasActionableAlert = actionableAlerts.length > 0;

  // Calm State: All environments healthy
  if (!hasActionableAlert) {
    return (
      <div className="bg-white border border-[#E4E0F5] rounded-xl px-5 py-4 flex items-center justify-between shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-600 shadow-xs">
            <CheckCircle2 size={16} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                System Healthy
              </h4>
              <span className="text-[11px] text-slate-500 font-mono">
                • 0 Active Threshold Breaches
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
              All monitored cloud environments (AWS, Azure, GCP) are operating within expected SLO thresholds.
              <InfoTooltip term="SLO" />
            </p>
          </div>
        </div>
        <StatusBadge status="Healthy" size="sm" />
      </div>
    );
  }

  // Active Alert State: Critical or Warning
  const primaryAlert = actionableAlerts[0];
  const isCritical = primaryAlert.severity === 'CRITICAL';

  const theme = isCritical
    ? {
        container: 'bg-rose-50/90 border-rose-300 shadow-[0_4px_16px_rgba(244,63,94,0.12)]',
        iconBg: 'bg-rose-100 border border-rose-200 text-rose-600',
        badge: 'bg-rose-100 text-rose-800 border-rose-200',
        actionBtn: 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs'
      }
    : {
        container: 'bg-amber-50/90 border-amber-300 shadow-[0_4px_16px_rgba(245,158,11,0.12)]',
        iconBg: 'bg-amber-100 border border-amber-200 text-amber-700',
        badge: 'bg-amber-100 text-amber-800 border-amber-200',
        actionBtn: 'bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-xs'
      };

  return (
    <div className={`rounded-xl border p-4.5 transition-all duration-200 ${theme.container}`}>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Alert Information */}
        <div className="flex items-start gap-3.5">
          <div className={`p-2.5 rounded-xl shrink-0 mt-0.5 shadow-xs ${theme.iconBg}`}>
            {isCritical ? <ShieldAlert size={18} /> : <AlertTriangle size={18} />}
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded border tracking-wider ${theme.badge}`}>
                {primaryAlert.severity}
              </span>

              <span className="text-xs font-bold text-slate-800">
                {primaryAlert.cloud} Node • <span className="font-mono text-slate-500 font-normal">{primaryAlert.region || 'Active Region'}</span>
              </span>

              {primaryAlert.riskScore && (
                <span className="text-xs font-mono font-semibold text-slate-700 bg-white px-2 py-0.5 rounded border border-[#E4E0F5] shadow-xs">
                  Risk Index: <span className={isCritical ? 'text-rose-600 font-bold' : 'text-amber-600 font-bold'}><AnimatedNumber value={primaryAlert.riskScore} suffix="%" /></span>
                </span>
              )}
            </div>

            <p className="text-xs text-slate-700 leading-relaxed font-medium">
              {primaryAlert.message}
            </p>

            {primaryAlert.symptom && (
              <p className="text-[11px] text-slate-500 font-mono">
                Observed: {primaryAlert.symptom}
              </p>
            )}
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2.5 self-end lg:self-center shrink-0">
          <button
            onClick={() => onInvestigate && onInvestigate(primaryAlert)}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-[#E4E0F5] transition-all shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-xs"
          >
            Investigate
          </button>

          {primaryAlert.targetCloud && isCritical && (
            <button
              onClick={() => onReviewFailover && onReviewFailover(primaryAlert.cloud, primaryAlert.targetCloud)}
              className={`text-xs font-bold px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${theme.actionBtn}`}
            >
              <span>Review Failover</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
