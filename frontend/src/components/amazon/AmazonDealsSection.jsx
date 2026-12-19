// frontend/src/components/amazon/AmazonDealsSection.jsx
import { useState, useEffect } from 'react';
import { 
  Zap, 
  Clock, 
  AlertTriangle, 
  ShieldAlert, 
  Activity, 
  CheckCircle2, 
  ArrowRight, 
  ExternalLink,
  Flame,
  Check,
  RotateCcw
} from 'lucide-react';

export default function AmazonDealsSection({
  alerts = [],
  onNavigateTab,
  onTriggerMigration,
  isMigrating
}) {
  const [timeLeft, setTimeLeft] = useState({ hours: 4, minutes: 18, seconds: 45 });
  const [mitigatedAlerts, setMitigatedAlerts] = useState({});

  // Countdown timer for Amazon Lightning Deals
  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev.seconds > 0) return { ...prev, seconds: prev.seconds - 1 };
        if (prev.minutes > 0) return { ...prev, minutes: prev.minutes - 1, seconds: 59 };
        if (prev.hours > 0) return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        return { hours: 6, minutes: 0, seconds: 0 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleMitigate = (alertId) => {
    setMitigatedAlerts(prev => ({
      ...prev,
      [alertId]: true
    }));
  };

  // Sample or live deals items
  const dealItems = alerts && alerts.length > 0 ? alerts.map((a, idx) => ({
    id: a.id || idx + 1,
    title: a.alert_type ? a.alert_type.replace(/_/g, ' ') : 'Ingress Latency Spike',
    severity: a.severity || 'WARNING',
    description: a.description || 'Ingress packet latency spiked above baseline on AWS Mumbai node.',
    detectedAt: a.detected_at ? new Date(a.detected_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '5m ago',
    percentClaimed: 65 + (idx * 12) % 30,
    discountBadge: a.severity === 'CRITICAL' ? '88% RISK LEVEL' : '48% RISK SPIKE',
    resolved: a.resolved || !!mitigatedAlerts[a.id || idx + 1]
  })) : [
    {
      id: 1,
      title: 'LATENCY SPIKE DETECTED',
      severity: 'WARNING',
      description: 'Ingress packet latency spiked above 45ms baseline on AWS Mumbai (ap-south-1)',
      detectedAt: '12m ago',
      percentClaimed: 74,
      discountBadge: '48.68% RISK SPIKE',
      resolved: !!mitigatedAlerts[1]
    },
    {
      id: 2,
      title: 'XGBOOST ANOMALY WARNING',
      severity: 'CRITICAL',
      description: 'Model predicted failure probability reached 84.50%, crossing the 80% decision gate',
      detectedAt: '5m ago',
      percentClaimed: 92,
      discountBadge: 'FAILOVER ADVISORY',
      resolved: !!mitigatedAlerts[2]
    },
    {
      id: 3,
      title: 'MEMORY EXHAUSTION DRIFT',
      severity: 'WARNING',
      description: 'Instance RAM allocation reached 57.2% with active container thread saturation',
      detectedAt: '18m ago',
      percentClaimed: 60,
      discountBadge: 'CAPACITY ALERT',
      resolved: !!mitigatedAlerts[3]
    },
    {
      id: 4,
      title: 'ZERO-SUBSCRIPTION GUARANTEE',
      severity: 'INFO',
      description: 'All proactive mitigations operate under open pay-as-you-go pricing with zero subscription lock-in',
      detectedAt: 'Active',
      percentClaimed: 100,
      discountBadge: '100% FREE TIER/PAYGO',
      resolved: true
    }
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 select-none">
      
      {/* Deals Header (Amazon Lightning Deals Header) */}
      <div className="bg-[#1a222f] border border-[#2d3b4e] rounded-t-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-md bg-[#cc0c39] text-white">
              <Flame size={18} className="fill-white" />
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-white font-sans">
              Today&apos;s Operational Incident Deals &amp; Mitigations
            </h2>
          </div>
          
          {/* Lightning Deal Countdown Timer */}
          <div className="flex items-center gap-1.5 text-xs font-mono bg-[#131921] px-2.5 py-1 rounded border border-[#3a4553] text-amber-400">
            <Clock size={13} />
            <span className="text-slate-400">Mitigation Window:</span>
            <span className="font-bold">
              {String(timeLeft.hours).padStart(2, '0')}:{String(timeLeft.minutes).padStart(2, '0')}:{String(timeLeft.seconds).padStart(2, '0')}
            </span>
          </div>
        </div>

        <button
          onClick={() => onNavigateTab('predictions-alerts')}
          className="text-xs font-semibold text-[#007185] hover:text-[#febd69] hover:underline flex items-center gap-1"
        >
          <span>View all {dealItems.length} active incident alerts</span>
          <ArrowRight size={14} />
        </button>
      </div>

      {/* Deals Cards Grid */}
      <div className="bg-[#131921] border-x border-b border-[#2d3b4e] rounded-b-lg p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {dealItems.map((deal) => {
          const isResolved = deal.resolved;
          return (
            <div 
              key={deal.id}
              className={`bg-[#1a222f] border rounded-lg p-4 flex flex-col justify-between transition-all relative overflow-hidden ${
                isResolved 
                  ? 'border-emerald-500/40 opacity-75' 
                  : deal.severity === 'CRITICAL'
                  ? 'border-rose-500/50 shadow-md shadow-rose-950/30'
                  : 'border-[#2d3b4e] hover:border-[#febd69]'
              }`}
            >
              <div className="space-y-2.5">
                
                {/* Amazon Deal Badge & Severity Tag */}
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded uppercase tracking-wider ${
                    deal.severity === 'CRITICAL' ? 'bg-[#cc0c39] text-white' :
                    deal.severity === 'WARNING' ? 'bg-[#f08804] text-[#131921]' : 'bg-emerald-600 text-white'
                  }`}>
                    {deal.discountBadge}
                  </span>
                  
                  <span className="text-[10px] font-mono text-slate-400">
                    {deal.detectedAt}
                  </span>
                </div>

                {/* Deal / Incident Title */}
                <h3 className="text-sm font-bold text-white tracking-tight leading-snug">
                  {deal.title}
                </h3>

                {/* Description */}
                <p className="text-xs text-slate-300 line-clamp-2">
                  {deal.description}
                </p>

                {/* Progress Bar (% Claimed / Mitigated) */}
                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                    <span>Mitigation Progress</span>
                    <span className="font-bold text-slate-200">{isResolved ? '100%' : `${deal.percentClaimed}%`}</span>
                  </div>
                  <div className="w-full bg-[#131921] h-1.5 rounded-full overflow-hidden border border-[#2d3b4e]">
                    <div 
                      className={`h-full rounded-full transition-all duration-500 ${
                        isResolved ? 'bg-emerald-400 w-full' : 'bg-[#e67a00]'
                      }`}
                      style={{ width: isResolved ? '100%' : `${deal.percentClaimed}%` }}
                    />
                  </div>
                </div>

              </div>

              {/* Action Buttons */}
              <div className="pt-4 mt-2 border-t border-[#2d3b4e]/80 flex flex-col gap-2">
                {isResolved ? (
                  <div className="flex items-center justify-center gap-1.5 py-1.5 rounded bg-emerald-500/10 text-emerald-400 text-xs font-semibold">
                    <CheckCircle2 size={14} />
                    <span>Mitigated &amp; Resolved</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleMitigate(deal.id)}
                      className="flex-1 btn-amazon-primary text-xs py-1.5 font-bold"
                    >
                      <Check size={13} />
                      <span>Mitigate</span>
                    </button>
                    <button
                      onClick={() => onTriggerMigration()}
                      disabled={isMigrating}
                      className="btn-amazon-secondary text-xs py-1.5 px-3 font-bold"
                      title="Trigger cross-region failover for this incident"
                    >
                      <Zap size={13} />
                      <span>Failover</span>
                    </button>
                  </div>
                )}
              </div>

            </div>
          );
        })}
      </div>

    </section>
  );
}
