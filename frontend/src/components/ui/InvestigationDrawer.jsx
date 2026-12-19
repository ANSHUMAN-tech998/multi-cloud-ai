// src/components/ui/InvestigationDrawer.jsx
import { X, ShieldAlert, ArrowRight, CheckCircle2, AlertTriangle, Layers, Database } from 'lucide-react';
import StatusBadge from './StatusBadge';
import AnimatedNumber from './AnimatedNumber';
import InfoTooltip from './InfoTooltip';

export default function InvestigationDrawer({
  isOpen,
  onClose,
  targetData,
  onTriggerFailover
}) {
  if (!isOpen || !targetData) return null;

  const {
    cloud = 'AWS',
    region = 'us-east-1 (N. Virginia)',
    metricType = 'CPU Saturation',
    value = '88%',
    baselineValue = '40.0%',
    deviation = '+120%',
    status = 'Warning',
    severity = 'WARNING',
    symptoms = [
      'Worker pod CPU throttling exceeding sustained reservation threshold',
      'Average request round-trip latency trending upward'
    ],
    affectedResources = [
      { name: `${cloud.toLowerCase()}-core-api-gw`, type: 'API Ingress Gateway', status: status },
      { name: `${cloud.toLowerCase()}-redis-state-sync`, type: 'Distributed Cache', status: 'Healthy' }
    ],
    recommendedAction = 'Initiate pre-emptive workload failover to secondary standby cluster.',
    targetCloud = cloud === 'AWS' ? 'Azure' : 'AWS',
    provenance = 'DATA_CALIBRATED'
  } = targetData;

  const getCloudBadge = () => {
    switch (cloud?.toUpperCase()) {
      case 'AWS': return 'bg-orange-50 text-orange-700 border-orange-200';
      case 'AZURE': return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'GCP': return 'bg-rose-50 text-rose-700 border-rose-200';
      default: return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden select-none">
      {/* Backdrop */}
      <div 
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
      />

      {/* Slide-over Panel */}
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-xl bg-white border-l border-[#E4E0F5] shadow-2xl flex flex-col justify-between">
          
          {/* Header */}
          <div className="p-6 border-b border-[#E4E0F5] flex items-start justify-between bg-[#F8F6FD]/80">
            <div>
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <span className={`text-xs font-bold px-2 py-0.5 rounded border uppercase tracking-wider ${getCloudBadge()}`}>
                  {cloud} Node
                </span>
                <span className="text-xs font-mono text-slate-500">
                  {region}
                </span>
                <StatusBadge status={status} size="xs" />
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border uppercase ${
                  severity === 'CRITICAL' ? 'bg-rose-100 text-rose-800 border-rose-200' : 'bg-amber-100 text-amber-800 border-amber-200'
                }`}>
                  {severity}
                </span>
              </div>
              <h3 className="text-lg font-bold text-slate-900 tracking-tight">
                {cloud} Telemetry Diagnostic
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                AI-Ops deep-dive investigation for <span className="text-slate-800 font-semibold">{metricType}</span>
              </p>
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-lg bg-white hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors border border-[#E4E0F5]"
            >
              <X size={16} />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            
            {/* Metric Spotlight Banner with Baseline Comparison */}
            <div className="bg-[#F8F6FD] border border-[#E4E0F5] rounded-xl p-4 flex items-center justify-between shadow-xs">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-purple-50 border border-purple-200 text-purple-600 shadow-xs">
                  <ShieldAlert size={18} />
                </div>
                <div>
                  <p className="text-xs font-medium uppercase text-slate-500 tracking-wider flex items-center gap-1">
                    <span>Observed vs Baseline</span>
                    <InfoTooltip term="SLO" />
                  </p>
                  <p className="text-sm font-bold text-slate-900">
                    {metricType}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">
                    Baseline: <span className="text-slate-700">{baselineValue}</span> ({deviation})
                  </p>
                </div>
              </div>
              <div className="text-right">
                <span className={`text-2xl font-bold font-mono ${
                  severity === 'CRITICAL' ? 'text-rose-600' : 'text-amber-600'
                }`}>
                  <AnimatedNumber value={value} />
                </span>
                <span className="block text-[11px] text-slate-500 uppercase">Observed Signal</span>
              </div>
            </div>

            {/* Contributing Symptoms */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                <AlertTriangle size={13} className="text-amber-600" />
                <span>Contributing Diagnostic Signals</span>
              </div>
              <div className="space-y-2">
                {symptoms.map((symptom, idx) => (
                  <div key={idx} className="bg-[#F8F6FD]/80 border border-[#E4E0F5] rounded-lg p-3 text-xs text-slate-700 flex items-start gap-2.5 leading-relaxed shadow-xs">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                    <span>{symptom}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Affected Services & Workloads */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                <Layers size={13} className="text-purple-600" />
                <span>Impacted Cluster Workloads</span>
              </div>
              <div className="space-y-2">
                {affectedResources.map((res, idx) => (
                  <div key={idx} className="bg-[#F8F6FD]/80 border border-[#E4E0F5] rounded-lg p-3 flex items-center justify-between text-xs shadow-xs">
                    <div>
                      <h5 className="font-mono font-semibold text-slate-800">{res.name}</h5>
                      <span className="text-slate-500 text-xs">{res.type}</span>
                    </div>
                    <StatusBadge status={res.status} size="xs" />
                  </div>
                ))}
              </div>
            </div>

            {/* AI Recommended Mitigation */}
            <div className="bg-purple-50/80 border border-purple-200 rounded-xl p-4.5 space-y-3 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-bold text-purple-700 uppercase tracking-wider">
                <CheckCircle2 size={15} />
                <span>AI Recommended Mitigation</span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed font-medium">
                {recommendedAction}
              </p>

              {targetCloud && (
                <div className="pt-2 flex items-center gap-3">
                  <button
                    onClick={() => {
                      onClose();
                      if (onTriggerFailover) onTriggerFailover(cloud, targetCloud);
                    }}
                    className="w-full py-2.5 px-4 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all duration-150 shadow-xs hover:shadow-[0_4px_12px_rgba(147,51,234,0.25)]"
                  >
                    <span>Initiate Automated Failover to {targetCloud}</span>
                    <ArrowRight size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* Data Provenance Badge */}
            <div className="p-3 bg-[#F8F6FD] rounded-lg border border-[#E4E0F5] flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <Database size={12} className="text-purple-600" />
                <span>Data Provenance:</span>
              </span>
              <span className="font-mono text-slate-700 text-[11px]">{provenance}</span>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-[#E4E0F5] bg-[#F8F6FD]/80 flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium border border-[#E4E0F5] transition-colors shadow-xs"
            >
              Close Investigation
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}
