// frontend/src/components/amazon/AmazonStorefront.jsx
import React from 'react';
import AmazonHeroCarousel from './AmazonHeroCarousel';
import AmazonCardGrid from './AmazonCardGrid';
import { Server, Database, ArrowRight, ShieldCheck, CheckCircle2, Activity, Zap, Radio } from 'lucide-react';

export default function AmazonStorefront({
  latestMetric,
  latestPrediction,
  latestMigration,
  onTriggerMigration,
  onNavigateTab,
  isMigrating,
  isSingaporeActive,
  activeModelVersion = 'v2'
}) {
  const probVal = latestPrediction?.failure_probability !== null && latestPrediction?.failure_probability !== undefined 
    ? Number(latestPrediction.failure_probability).toFixed(1)
    : '2.1';

  return (
    <div className="w-full space-y-6">
      
      {/* 1. Hero Carousel */}
      <AmazonHeroCarousel 
        onNavigateTab={onNavigateTab}
        onTriggerMigration={onTriggerMigration}
        isMigrating={isMigrating}
        latestPrediction={latestPrediction}
        latestMetric={latestMetric}
        isSingaporeActive={isSingaporeActive}
        activeModelVersion={activeModelVersion}
      />

      {/* 2. 4-Quadrant Feature Cards Grid */}
      <AmazonCardGrid 
        latestMetric={latestMetric}
        latestPrediction={latestPrediction}
        latestMigration={latestMigration}
        onNavigateTab={onNavigateTab}
        onTriggerMigration={onTriggerMigration}
        isMigrating={isMigrating}
        isSingaporeActive={isSingaporeActive}
        activeModelVersion={activeModelVersion}
      />

      {/* 3. Live Cross-Region Topology & Replication Strip */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="glass-panel p-5 border border-slate-800 shadow-2xl relative overflow-hidden">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-6 relative z-10">
            
            {/* Left: Topology Label */}
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                <Radio size={20} className="animate-pulse" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-100 font-mono tracking-tight flex items-center gap-2">
                  <span>Live Cross-Region Synchronization</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                    SYNCHRONIZED
                  </span>
                </h4>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  AWS Mumbai (Primary) ⟷ AWS Singapore (Standby Failover Landing Zone)
                </p>
              </div>
            </div>

            {/* Middle: Node Replication Flow */}
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-mono">
              {/* Mumbai Node */}
              <div className={`px-3 py-2 rounded-xl border flex items-center gap-2 ${
                !isSingaporeActive 
                  ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-300 shadow-md shadow-emerald-500/10' 
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}>
                <Server size={14} className={!isSingaporeActive ? 'text-emerald-400' : 'text-slate-500'} />
                <div>
                  <span className="font-bold block">Mumbai (Primary)</span>
                  <span className="text-[10px] text-slate-400">{!isSingaporeActive ? 'Active Ingress' : 'Standby Node'}</span>
                </div>
              </div>

              <div className="flex items-center text-cyan-400 px-1">
                <span className="text-[10px] text-cyan-300 font-bold px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 mr-1 hidden sm:inline">
                  WAL Stream &lt;2.8ms
                </span>
                <ArrowRight size={16} className="animate-pulse" />
              </div>

              {/* RDS Central Database */}
              <div className="px-3 py-2 rounded-xl border bg-slate-900/90 border-slate-700/80 text-slate-200 flex items-center gap-2 shadow-inner">
                <Database size={14} className="text-amber-400" />
                <div>
                  <span className="font-bold block">RDS PostgreSQL</span>
                  <span className="text-[10px] text-emerald-400 font-mono">Multi-AZ In-Sync</span>
                </div>
              </div>

              <div className="flex items-center text-cyan-400 px-1">
                <ArrowRight size={16} className="animate-pulse" />
              </div>

              {/* Singapore Node */}
              <div className={`px-3 py-2 rounded-xl border flex items-center gap-2 ${
                isSingaporeActive 
                  ? 'bg-cyan-950/40 border-cyan-500/50 text-cyan-300 shadow-md shadow-cyan-500/10' 
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}>
                <Server size={14} className={isSingaporeActive ? 'text-cyan-400' : 'text-slate-500'} />
                <div>
                  <span className="font-bold block">Singapore (Target)</span>
                  <span className="text-[10px] text-slate-400">{isSingaporeActive ? 'Active Ingress' : 'Warm Standby'}</span>
                </div>
              </div>
            </div>

            {/* Right: Action */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => onNavigateTab('migration')}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-mono font-bold text-slate-200 hover:text-white border border-slate-700 transition-all cursor-pointer"
              >
                View Pipeline &rarr;
              </button>
            </div>

          </div>
        </div>
      </div>

    </div>
  );
}
