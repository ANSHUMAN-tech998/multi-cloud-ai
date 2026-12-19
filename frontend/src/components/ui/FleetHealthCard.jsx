// src/components/ui/FleetHealthCard.jsx
import { Cloud, Cpu, HardDrive, Clock, Server, ArrowRight, Wifi } from 'lucide-react';
import StatusBadge from './StatusBadge';
import AnimatedNumber from './AnimatedNumber';
import InfoTooltip from './InfoTooltip';

export default function FleetHealthCard({
  cloudKey,
  data,
  isPrimary = false,
  onViewDetails,
  onInspectMetric
}) {
  const { 
    name, 
    status, 
    healthScore = 95, 
    cpu, 
    memory, 
    latency, 
    packetLoss = 0.2, 
    workloads, 
    capacity = 40,
    region = 'Global Zone',
    role = isPrimary ? 'PRIMARY' : 'STANDBY'
  } = data;

  const getProviderColor = () => {
    switch (name?.toUpperCase()) {
      case 'AWS':
        return {
          iconColor: 'text-orange-600',
          topBar: 'bg-orange-500',
          badgeText: 'text-orange-700'
        };
      case 'AZURE':
        return {
          iconColor: 'text-blue-600',
          topBar: 'bg-blue-500',
          badgeText: 'text-blue-700'
        };
      case 'GCP':
        return {
          iconColor: 'text-rose-600',
          topBar: 'bg-rose-500',
          badgeText: 'text-rose-700'
        };
      default:
        return {
          iconColor: 'text-slate-600',
          topBar: 'bg-slate-400',
          badgeText: 'text-slate-700'
        };
    }
  };

  const style = getProviderColor();

  return (
    <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 flex flex-col justify-between shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] hover:-translate-y-0.5 transition-all duration-200 ease-out relative overflow-hidden">
      {/* Accent indicator line */}
      <div className={`absolute top-0 left-0 right-0 h-1 ${style.topBar}`} />

      {/* 1. Header: Cloud name & Status */}
      <div>
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-700 shadow-xs">
              <Cloud size={18} className={style.iconColor} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-base font-bold text-slate-900 tracking-tight">
                  {name}
                </h4>
                {isPrimary ? (
                  <span className="text-[11px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-purple-600"></span>
                    <span>Primary Host</span>
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500 flex items-center gap-1 font-medium">
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-400"></span>
                    <span>{role}</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-mono mt-0.5">{region}</p>
            </div>
          </div>

          <StatusBadge status={status} size="sm" ping={status === 'Critical'} />
        </div>

        {/* 2. Unified SLO Health Index Ribbon */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2 my-3.5 flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-medium">SLO Health Index</span>
            <InfoTooltip term="SLO" />
          </div>
          <div className="flex items-baseline gap-1 font-mono">
            <span className={`text-base font-bold ${
              healthScore >= 80 ? 'text-emerald-600' : healthScore >= 55 ? 'text-amber-600' : 'text-rose-600'
            }`}>
              <AnimatedNumber value={healthScore} />
            </span>
            <span className="text-slate-400 text-[11px]">/ 100</span>
          </div>
        </div>

        {/* 3. Telemetry Grid */}
        <div className="grid grid-cols-2 gap-3 my-3.5">
          {/* CPU */}
          <div 
            onClick={() => onInspectMetric && onInspectMetric(cloudKey, 'CPU', cpu)}
            className="p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/80 hover:border-purple-300 hover:bg-purple-50/30 cursor-pointer transition-all duration-150"
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-500 flex items-center gap-1.5 font-medium">
                <Cpu size={12} className="text-slate-400" />
                <span>CPU</span>
              </span>
              <span className="font-mono font-semibold text-slate-800">
                <AnimatedNumber value={cpu} suffix="%" />
              </span>
            </div>
            <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
              <div 
                className={`h-full rounded-full transition-all duration-300 ${
                  cpu > 85 ? 'bg-rose-500' : cpu > 70 ? 'bg-amber-500' : 'bg-purple-600'
                }`}
                style={{ width: `${Math.min(100, cpu)}%` }}
              />
            </div>
          </div>

          {/* Memory */}
          <div 
            onClick={() => onInspectMetric && onInspectMetric(cloudKey, 'Memory', memory)}
            className="p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/80 hover:border-purple-300 hover:bg-purple-50/30 cursor-pointer transition-all duration-150"
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-500 flex items-center gap-1.5 font-medium">
                <HardDrive size={12} className="text-slate-400" />
                <span>Memory</span>
              </span>
              <span className="font-mono font-semibold text-slate-800">
                <AnimatedNumber value={memory} suffix="%" />
              </span>
            </div>
            <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
              <div 
                className={`h-full rounded-full transition-all duration-300 ${
                  memory > 82 ? 'bg-rose-500' : memory > 70 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, memory)}%` }}
              />
            </div>
          </div>

          {/* Latency */}
          <div 
            onClick={() => onInspectMetric && onInspectMetric(cloudKey, 'Latency', latency)}
            className="p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/80 hover:border-purple-300 hover:bg-purple-50/30 cursor-pointer transition-all duration-150"
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-500 flex items-center gap-1.5 font-medium">
                <Clock size={12} className="text-slate-400" />
                <span>Latency</span>
              </span>
              <span className="font-mono font-semibold text-slate-800">
                <AnimatedNumber value={latency} suffix="ms" />
              </span>
            </div>
            <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
              <div 
                className={`h-full rounded-full transition-all duration-300 ${
                  latency > 150 ? 'bg-rose-500' : latency > 80 ? 'bg-amber-500' : 'bg-cyan-600'
                }`}
                style={{ width: `${Math.min(100, (latency / 300) * 100)}%` }}
              />
            </div>
          </div>

          {/* Workloads & Packet Loss */}
          <div 
            onClick={() => onInspectMetric && onInspectMetric(cloudKey, 'Workloads', workloads)}
            className="p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/80 hover:border-purple-300 hover:bg-purple-50/30 cursor-pointer transition-all duration-150"
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-500 flex items-center gap-1 font-medium">
                <Server size={12} className="text-slate-400" />
                <span>Workloads</span>
                <InfoTooltip term="headroom" />
              </span>
              <span className="font-mono font-semibold text-slate-800">
                <AnimatedNumber value={workloads} />/{capacity}
              </span>
            </div>
            <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
              <div 
                className="h-full bg-purple-500 rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, (workloads / capacity) * 100)}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 4. Footer with Packet Loss indicator & Action */}
      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
        <span className="text-slate-500 font-mono text-[11px] flex items-center gap-1.5">
          <Wifi size={11} className={packetLoss > 1.5 ? 'text-amber-600' : 'text-slate-400'} />
          <span>Loss: <AnimatedNumber value={packetLoss} decimals={2} suffix="%" /></span>
        </span>
        <button
          onClick={() => onViewDetails && onViewDetails(cloudKey)}
          className="text-xs font-semibold text-purple-600 hover:text-purple-700 flex items-center gap-1 transition-colors group"
        >
          <span>View Details</span>
          <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>
    </div>
  );
}
