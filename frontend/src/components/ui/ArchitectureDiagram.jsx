// frontend/src/components/ui/ArchitectureDiagram.jsx
import { Server, Database, ArrowRight, ShieldCheck, Activity, Cpu, CheckCircle2 } from 'lucide-react';
import StatusBadge from './StatusBadge';

export default function ArchitectureDiagram({ 
  primaryStatus = 'Active', 
  targetStatus = 'Standby',
  migrationStatus = null, // 'in_progress', 'completed', null
  failureProbability = 0.0,
  latencyMs = '—'
}) {
  const isMigrating = migrationStatus === 'in_progress' || migrationStatus === 'running';
  const isCompleted = migrationStatus === 'completed' || migrationStatus === 'success';

  return (
    <div className="bg-[#111827]/90 border border-[#223049] rounded-2xl p-5 sm:p-6 shadow-xl relative overflow-hidden">
      {/* Background ambient lighting */}
      <div className="absolute top-0 left-1/4 w-96 h-48 bg-amber-500/5 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-0 right-1/4 w-96 h-48 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none"></div>

      {/* Header Badge */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-[#1C273D]">
        <div className="flex items-center gap-2.5">
          <div className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]"></div>
          <span className="text-xs font-bold uppercase tracking-widest text-slate-300 font-mono">
            Phase 1 Architecture • Same Cloud Cross-Region Topology
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400 font-mono">Provider:</span>
          <span className="px-2.5 py-0.5 rounded text-xs font-bold font-mono bg-amber-500/10 text-amber-400 border border-amber-500/30">
            AWS Cloud
          </span>
        </div>
      </div>

      {/* Cross-Region Diagram Canvas */}
      <div className="grid grid-cols-1 md:grid-cols-11 items-center gap-4 py-2">
        
        {/* 1. PRIMARY REGION: AWS MUMBAI */}
        <div className="md:col-span-4 bg-[#161F30] border-2 border-emerald-500/40 rounded-xl p-5 shadow-lg relative group transition-all hover:border-emerald-500/70">
          {/* Top Label */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="px-2 py-0.5 rounded text-[11px] font-bold font-mono uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
              Primary Region
            </span>
            <StatusBadge status={primaryStatus} size="xs" ping={true} />
          </div>

          {/* Region Identity */}
          <div className="flex items-start gap-3.5 mb-4">
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 shrink-0">
              <Server size={24} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-100 flex items-center gap-1.5">
                AWS Mumbai
              </h3>
              <p className="text-xs font-mono text-amber-400 font-semibold">
                ap-south-1
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Source Workload • EC2 Instance #1
              </p>
            </div>
          </div>

          {/* Telemetry snippet */}
          <div className="bg-[#0B0F17]/80 rounded-lg p-2.5 border border-[#223049] grid grid-cols-2 gap-2 text-xs font-mono">
            <div>
              <span className="text-[10px] text-slate-400 block uppercase">Telemetry Status</span>
              <span className="text-emerald-400 font-semibold flex items-center gap-1">
                <Activity size={12} /> Live Streaming
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block uppercase">Risk Probability</span>
              <span className={failureProbability >= 80 ? 'text-rose-400 font-semibold' : failureProbability >= 50 ? 'text-amber-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                {failureProbability.toFixed(1)}% {failureProbability >= 80 ? '(Critical Risk)' : failureProbability >= 50 ? '(Elevated)' : '(Nominal)'}
              </span>
            </div>
          </div>
        </div>

        {/* 2. REPLICATION PIPELINE CONNECTOR */}
        <div className="md:col-span-3 flex flex-col items-center justify-center px-2 py-4">
          <div className="w-full flex flex-col items-center">
            {/* Replication Label */}
            <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400 bg-[#161F30] px-2 py-0.5 rounded border border-[#223049] mb-2 text-center">
              {isMigrating ? '⚡ Failover in Progress' : 'Continuous DB Sync'}
            </span>

            {/* Visual Stream Arrow */}
            <div className="relative w-full flex items-center justify-center my-1">
              <div className="w-full h-0.5 bg-gradient-to-r from-emerald-500 via-amber-500 to-cyan-500 opacity-60"></div>
              
              {/* Pulsing indicator */}
              <div className={`absolute p-1.5 rounded-full bg-[#111827] border border-amber-400 text-amber-400 ${isMigrating ? 'animate-bounce' : 'animate-pulse'}`}>
                <ArrowRight size={14} />
              </div>
            </div>

            {/* Replication metadata */}
            <div className="mt-2 text-center">
              <span className="text-[11px] text-slate-400 font-mono block">
                Sync Lag: <strong className="text-slate-200">&lt; 5 ms</strong>
              </span>
              <span className="text-[10px] text-cyan-400 font-mono block">
                Cross-Region Ingress: <strong className="text-slate-200">Active</strong>
              </span>
            </div>
          </div>
        </div>

        {/* 3. TARGET REGION: AWS SINGAPORE */}
        <div className={`md:col-span-4 bg-[#161F30] border-2 rounded-xl p-5 shadow-lg relative transition-all ${
          isCompleted 
            ? 'border-emerald-500/60 shadow-[0_0_20px_rgba(16,185,129,0.2)]' 
            : isMigrating
            ? 'border-amber-500/60 shadow-[0_0_20px_rgba(245,158,11,0.2)]'
            : 'border-cyan-500/40 hover:border-cyan-500/70'
        }`}>
          {/* Top Label */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="px-2 py-0.5 rounded text-[11px] font-bold font-mono uppercase bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
              Target Region
            </span>
            <StatusBadge 
              status={isCompleted ? 'Active (Promoted)' : isMigrating ? 'Migrating' : targetStatus} 
              size="xs" 
            />
          </div>

          {/* Region Identity */}
          <div className="flex items-start gap-3.5 mb-4">
            <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 shrink-0">
              <Database size={24} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-100 flex items-center gap-1.5">
                AWS Singapore
              </h3>
              <p className="text-xs font-mono text-cyan-400 font-semibold">
                ap-southeast-1
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {isCompleted ? 'Promoted Primary • Production Ingress' : 'Standby Read-Replica • Hot Warm Zone'}
              </p>
            </div>
          </div>

          {/* Target capability snippet */}
          <div className="bg-[#0B0F17]/80 rounded-lg p-2.5 border border-[#223049] grid grid-cols-2 gap-2 text-xs font-mono">
            <div>
              <span className="text-[10px] text-slate-400 block uppercase">Replica Health</span>
              <span className="text-cyan-400 font-semibold flex items-center gap-1">
                <CheckCircle2 size={12} /> Synchronized
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block uppercase">Readiness</span>
              <span className="text-emerald-400 font-semibold">
                {isCompleted ? 'Traffic Ingress 100%' : '100% Failover Ready'}
              </span>
            </div>
          </div>
        </div>

      </div>

      {/* Bottom Information Bar */}
      <div className="mt-4 pt-3.5 border-t border-[#1C273D] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 font-mono">
        <div className="flex items-center gap-2">
          <ShieldCheck size={14} className="text-emerald-400" />
          <span>Zero Data-Loss Cross-Region Replication Active</span>
        </div>
        <div className="flex items-center gap-3">
          <span>Latency Delta: ~{latencyMs}ms</span>
          <span className="text-slate-600">•</span>
          <span className="text-slate-300">Target Region ID: <code className="text-cyan-400 bg-cyan-950/60 px-1 py-0.5 rounded">null (AWS Native)</code></span>
        </div>
      </div>
    </div>
  );
}
