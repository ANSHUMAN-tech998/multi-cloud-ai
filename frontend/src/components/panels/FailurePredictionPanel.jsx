import { useState, useEffect } from 'react';
import { 
  Clock, 
  History, 
  Brain, 
  CheckCircle2, 
  TrendingUp,
  Database,
  ArrowRight,
  Bot
} from 'lucide-react';
import AnimatedNumber from '../ui/AnimatedNumber';
import InfoTooltip from '../ui/InfoTooltip';

export default function FailurePredictionPanel({ data, onTriggerMigration, onNavigateToMigration }) {
  const { predictions, predictionEvents, currentCloud, clouds } = data;
  const pred = predictions[currentCloud] || { probability: 6, risk: 'Low', safeTimeSec: 2592000, topDrivers: [] };
  
  // Local state to support ticking countdowns smoothly every 1s
  const [localSafeTime, setLocalSafeTime] = useState(pred?.safeTimeSec || 0);

  useEffect(() => {
    setLocalSafeTime(pred?.safeTimeSec || 0);
  }, [pred?.safeTimeSec]);

  useEffect(() => {
    const timer = setInterval(() => {
      setLocalSafeTime(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatCountdown = (totalSeconds) => {
    if (!totalSeconds || totalSeconds <= 0) return '00:00:00';
    if (totalSeconds >= 86400) {
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      return `${days}d ${hours}h (Safe Horizon)`;
    }
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${hours.toString().padStart(2, '0')}h ${minutes.toString().padStart(2, '0')}m ${seconds.toString().padStart(2, '0')}s`;
  };

  const getRiskColor = (risk) => {
    switch (risk) {
      case 'Low': return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Medium': return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'High': return 'bg-orange-50 text-orange-700 border-orange-200';
      case 'Critical': return 'bg-rose-50 text-rose-700 border-rose-200';
      default: return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const getRiskBorder = (prob) => {
    if (prob >= 80) return 'stroke-rose-500';
    if (prob >= 50) return 'stroke-amber-500';
    if (prob >= 25) return 'stroke-amber-400';
    return 'stroke-emerald-500';
  };

  const getRiskTextClass = (prob) => {
    if (prob >= 80) return 'text-rose-600 font-bold';
    if (prob >= 50) return 'text-amber-600 font-bold';
    if (prob >= 25) return 'text-amber-600 font-bold';
    return 'text-emerald-600 font-bold';
  };

  const radius = 50;
  const strokeWidth = 7;
  const circumference = 2 * Math.PI * radius;

  const cloudKeys = ['AWS', 'Azure', 'GCP'];

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 select-none w-full">
      
      {/* Autonomous Failover Alert Banner when migrateRecommended is true */}
      {pred.migrateRecommended && (
        <div className="bg-purple-50 border-2 border-purple-300 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-[0_4px_16px_rgba(147,51,234,0.12)] animate-pulse-slow">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-purple-600 text-white shadow-xs">
              <Bot size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-purple-700 bg-purple-100 px-2 py-0.5 rounded">
                  Autonomous Trigger Armed
                </span>
                <span className="text-xs font-semibold text-rose-600">
                  Risk (<AnimatedNumber value={pred.probability} suffix="%" />) &ge; Decision Gate (80%)
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-800 mt-1">
                AI predictive model advised immediate autonomous failover away from {currentCloud}. Automated migration sequence scheduled.
              </p>
            </div>
          </div>
          {onNavigateToMigration && (
            <button
              onClick={onNavigateToMigration}
              className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs hover:shadow-[0_4px_12px_rgba(147,51,234,0.25)] transition-all duration-150 shrink-0"
            >
              <span>View Migration Control</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>
      )}

      {/* Overview Intro Banner with ML Verification Provenance */}
      <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200">
        <div className="flex items-center space-x-4">
          <div className="bg-purple-50 text-purple-600 p-3 rounded-xl border border-purple-100 shadow-xs">
            <Brain size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">AI-Ops Predictive Failure Engine</h3>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-slate-50 border border-[#E4E0F5] text-slate-700">
                Host: {currentCloud}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Statistically calibrated parametric failure model derived from Week 1 benchmark dataset (<span className="font-mono text-slate-700">combined_dataset_final.csv</span>).
            </p>
          </div>
        </div>

        {/* Threshold indicator pill */}
        <div className="flex items-center gap-3 bg-slate-50 border border-[#E4E0F5] px-3.5 py-2 rounded-lg self-start md:self-center">
          <div className="text-right">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Decision Gate</span>
            <span className="text-xs font-mono font-bold text-slate-800">
              Risk Threshold: 80%
            </span>
          </div>
          <span className={`text-xs font-semibold px-2 py-0.5 rounded border uppercase ${
            pred.migrateRecommended ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
          }`}>
            {pred.migrateRecommended ? 'Failover Advised' : 'Safe Horizon'}
          </span>
        </div>
      </div>

      {/* Multi-Cloud Failure Risk Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Multi-Cloud Failure Risk Distribution
          </h4>
          <span className="text-xs text-slate-500 font-mono">Model: Calibrated Logistic Regression (AUC: 0.953)</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {cloudKeys.map((cKey) => {
            const p = predictions[cKey] || { probability: 5, risk: 'Low', safeTimeSec: 2500000, topDrivers: [] };
            const node = clouds[cKey] || {};
            const isCurrent = currentCloud === cKey;
            const strokeDashoffset = circumference - (p.probability / 100) * circumference;

            return (
              <div 
                key={cKey}
                className={`bg-white border rounded-xl p-5 flex flex-col items-center relative overflow-hidden transition-all duration-200 shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] hover:-translate-y-0.5 ${
                  isCurrent ? 'border-purple-300 ring-1 ring-purple-100' : 'border-[#E4E0F5]'
                }`}
              >
                {/* Cloud Header */}
                <div className="w-full flex justify-between items-center mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 tracking-wider uppercase">{cKey}</span>
                    {isCurrent && (
                      <span className="text-[11px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-purple-600"></span>
                        <span>Primary</span>
                      </span>
                    )}
                  </div>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded border ${getRiskColor(p.risk)}`}>
                    {p.risk} Risk
                  </span>
                </div>

                {/* SVG Gauge */}
                <div className="relative h-36 w-36 flex items-center justify-center my-3">
                  <svg className="w-full h-full transform -rotate-90">
                    <circle 
                      cx="72" cy="72" r={radius} 
                      className="stroke-purple-50" 
                      strokeWidth={strokeWidth} 
                      fill="transparent" 
                    />
                    <circle 
                      cx="72" cy="72" r={radius} 
                      className={`transition-all duration-500 ${getRiskBorder(p.probability)}`}
                      strokeWidth={strokeWidth} 
                      fill="transparent" 
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute flex flex-col items-center">
                    <span className={`text-2xl font-bold font-mono tracking-tight ${getRiskTextClass(p.probability)}`}>
                      <AnimatedNumber value={p.probability} suffix="%" />
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Failure Probability
                    </span>
                  </div>
                </div>

                {/* Operating Time Countdown */}
                <div className="w-full mt-2 bg-slate-50 rounded-lg p-3 border border-[#E4E0F5] flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-2 text-slate-500">
                    <Clock size={13} />
                    <span className="text-xs uppercase font-medium">Estimated Time-to-Failure</span>
                  </div>
                  <span className={`text-xs font-mono font-semibold ${p.probability >= 75 ? 'text-rose-600 font-bold' : 'text-slate-800'}`}>
                    {isCurrent ? formatCountdown(localSafeTime) : formatCountdown(p.safeTimeSec)}
                  </span>
                </div>

                {/* Telemetry Summary Pill */}
                <div className="w-full mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono">
                  <span><AnimatedNumber value={node.cpu} suffix="%" /> CPU</span>
                  <span><AnimatedNumber value={node.latency} suffix="ms" /> Lat</span>
                  <span><AnimatedNumber value={node.packetLoss} decimals={2} suffix="%" /> Loss</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Top Risk Drivers & Diagnostic Explanation */}
      <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <TrendingUp size={16} className="text-purple-600" />
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Primary Risk Contributors ({currentCloud} Node)
            </h4>
          </div>
          <span className="text-xs text-slate-500 font-mono">Feature Importance Verified: Latency (84.5%), Loss (14.0%)</span>
        </div>

        {pred.topDrivers && pred.topDrivers.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {pred.topDrivers.map((driver, idx) => (
              <div key={idx} className="bg-slate-50 border border-[#E4E0F5] rounded-lg p-3.5 flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-slate-900 block">{driver.name}</span>
                  <span className="text-[11px] text-slate-500 font-mono">Observed: {driver.metric}</span>
                </div>
                <span className="text-xs font-bold font-mono text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                  {driver.contribution}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-slate-50 border border-[#E4E0F5] rounded-lg p-4 flex items-center gap-3 text-xs text-slate-700">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span>Telemetry operating within standard operational baseline distributions. Zero elevated failure precursors detected.</span>
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <Database size={13} className="text-purple-600" />
            <span>Model Provenance: DATA_CALIBRATED (Logistic Regression, 80k train / 20k test split, validated threshold 0.41)</span>
          </span>
          <span className="font-mono text-slate-700 font-semibold">{pred.confidence}</span>
        </div>
      </div>

      {/* Recent Prediction Events Table */}
      <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2.5">
            <History size={16} className="text-purple-600" />
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Telemetry Risk Assessment Log (30-Minute Sampling Intervals)
            </h3>
          </div>
          <span className="text-xs text-slate-500 font-mono">Sampling Window: 5h</span>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-400 uppercase tracking-wider font-semibold">
                <th className="pb-3 pl-2">Time Interval</th>
                <th className="pb-3">Sampled Node</th>
                <th className="pb-3">Risk Assessment</th>
                <th className="pb-3">Orchestration Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {predictionEvents.map((event) => (
                <tr key={event.id} className="hover:bg-purple-50/30 text-slate-700 transition-colors">
                  <td className="py-3 pl-2 text-slate-500 font-mono">{event.timestamp}</td>
                  <td className="py-3 font-semibold text-slate-900">{event.cloud} Node</td>
                  <td className="py-3">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded border ${getRiskColor(event.probability >= 75 ? 'Critical' : event.probability >= 41 ? 'High' : event.probability >= 18 ? 'Medium' : 'Low')}`}>
                      {event.probability}% Risk
                    </span>
                  </td>
                  <td className="py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                      event.outcome.includes('Failover') || event.outcome.includes('Migrated') 
                        ? 'bg-amber-50 text-amber-700 border-amber-200' 
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}>
                      {event.outcome}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
