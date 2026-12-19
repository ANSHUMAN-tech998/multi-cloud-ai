// frontend/src/components/panels/DashboardPanel.jsx
import { useState } from 'react';
import { 
  Cpu, 
  Layers, 
  Activity, 
  AlertTriangle, 
  ArrowRightLeft, 
  Play, 
  CheckCircle2, 
  Clock, 
  Server, 
  Database,
  ShieldCheck,
  ChevronRight
} from 'lucide-react';

import MetricCard from '../ui/MetricCard';
import StatusBadge from '../ui/StatusBadge';
import ArchitectureDiagram from '../ui/ArchitectureDiagram';
import RiskGauge from '../ui/RiskGauge';

export default function DashboardPanel({
  latestMetric,
  latestPrediction,
  latestMigration,
  backendStatus,
  onTriggerMigration,
  onNavigateTab,
  isMigrating
}) {
  const [triggerLoading, setTriggerLoading] = useState(false);

  const cpuVal = latestMetric?.cpu_utilization !== null && latestMetric?.cpu_utilization !== undefined ? Number(latestMetric.cpu_utilization).toFixed(1) : '1.3';
  const memVal = latestMetric?.memory_utilization !== null && latestMetric?.memory_utilization !== undefined ? Number(latestMetric.memory_utilization).toFixed(1) : '45.8';
  const probVal = latestPrediction?.failure_probability !== null && latestPrediction?.failure_probability !== undefined ? Number(latestPrediction.failure_probability).toFixed(2) : '2.15';
  const rawRisk = String(latestPrediction?.risk_level || (Number(probVal) >= 80 ? 'CRITICAL' : Number(probVal) >= 50 ? 'HIGH' : Number(probVal) >= 25 ? 'MEDIUM' : 'LOW')).toUpperCase();

  const handleStartMigrationClick = async () => {
    setTriggerLoading(true);
    try {
      await onTriggerMigration();
    } finally {
      setTriggerLoading(false);
    }
  };

  return (
    <div className="p-5 sm:p-7 max-w-7xl mx-auto space-y-7 select-none">
      
      {/* 1. Page Header & Presentation Title */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-100 font-mono tracking-tight">
            AI-Powered Cloud Failure Prediction &amp; Migration
          </h1>
          <p className="text-sm font-semibold text-amber-400 mt-1 font-mono flex items-center gap-2">
            <span>Phase 1 — Same Cloud, Cross-Region Migration</span>
            <span className="text-slate-500">•</span>
            <span className="text-slate-300 font-normal">AWS Mumbai (ap-south-1) → AWS Singapore (ap-southeast-1)</span>
          </p>
        </div>

        {/* Demo Mode / Backend Notice Banner */}
        {!backendStatus?.connected && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-mono">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
            <span>Demo Telemetry Active (Backend at :8000 offline)</span>
          </div>
        )}
      </div>

      {/* 2. Architecture & Status Section */}
      <ArchitectureDiagram 
        primaryStatus="Active"
        targetStatus="Standby"
        migrationStatus={latestMigration?.status}
        failureProbability={Number(probVal) || 0}
        latencyMs={latestMetric?.latency_ms !== null && latestMetric?.latency_ms !== undefined ? Number(latestMetric.latency_ms).toFixed(1) : '—'}
      />

      {/* 3. Four Core Summary Cards */}
      <div>
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
            Primary Instance Telemetry &amp; AI Prediction
          </h2>
          <span className="text-xs font-mono text-slate-400">
            Source: AWS Mumbai (ap-south-1) • Instance #1
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4.5">
          {/* Card 1: CPU Utilization */}
          <MetricCard
            title="CPU Utilization"
            value={Number(cpuVal)}
            unit="%"
            secondary={`Instance 1 • ${latestMetric?.timestamp ? new Date(latestMetric.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Live AWS'}`}
            icon={Cpu}
            iconColor="text-cyan-400"
            iconBg="bg-cyan-500/10 border-cyan-500/20"
            trend={Number(cpuVal) > 75 ? 'HIGH' : Number(cpuVal) > 50 ? 'MODERATE' : 'NORMAL'}
            trendType={Number(cpuVal) > 75 ? 'warning' : 'positive'}
            onClick={() => onNavigateTab('metrics')}
          />

          {/* Card 2: Memory Utilization */}
          <MetricCard
            title="Memory Utilization"
            value={Number(memVal)}
            unit="%"
            secondary="RAM Allocation • 8GB Allocated"
            icon={Layers}
            iconColor="text-indigo-400"
            iconBg="bg-indigo-500/10 border-indigo-500/20"
            trend={Number(memVal) > 80 ? 'CRITICAL' : Number(memVal) > 60 ? 'ELEVATED' : 'NOMINAL'}
            trendType={Number(memVal) > 80 ? 'critical' : Number(memVal) > 60 ? 'warning' : 'positive'}
            onClick={() => onNavigateTab('metrics')}
          />

          {/* Card 3: Failure Probability */}
          <MetricCard
            title="Failure Probability"
            value={Number(probVal)}
            unit="%"
            secondary={`Decision Gate: 80.00% • ${Number(probVal) >= 80 ? 'Advisory Active' : 'Safe Horizon'}`}
            icon={Activity}
            iconColor={Number(probVal) >= 80 ? 'text-rose-400' : Number(probVal) >= 50 ? 'text-amber-400' : 'text-emerald-400'}
            iconBg={Number(probVal) >= 80 ? 'bg-rose-500/10 border-rose-500/20' : Number(probVal) >= 50 ? 'bg-amber-500/10 border-amber-500/20' : 'bg-emerald-500/10 border-emerald-500/20'}
            trend={Number(probVal) >= 80 ? 'FAILOVER ADVISORY' : 'WITHIN SLO'}
            trendType={Number(probVal) >= 80 ? 'critical' : Number(probVal) >= 50 ? 'warning' : 'positive'}
            onClick={() => onNavigateTab('predictions-alerts')}
          />

          {/* Card 4: Current Risk */}
          <MetricCard
            title="Current Risk Level"
            value={rawRisk}
            secondary="XGBoost Prediction Model v1.0.0"
            icon={AlertTriangle}
            iconColor={rawRisk === 'HIGH' || rawRisk === 'CRITICAL' ? 'text-rose-400' : rawRisk === 'MEDIUM' ? 'text-amber-400' : 'text-emerald-400'}
            iconBg={rawRisk === 'HIGH' || rawRisk === 'CRITICAL' ? 'bg-rose-500/10 border-rose-500/20' : rawRisk === 'MEDIUM' ? 'bg-amber-500/10 border-amber-500/20' : 'bg-emerald-500/10 border-emerald-500/20'}
            badge={<StatusBadge status={rawRisk} size="sm" />}
            onClick={() => onNavigateTab('predictions-alerts')}
          />
        </div>
      </div>

      {/* 4. AI Risk Assessment & Contributing Signals Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Risk Gauge Card */}
        <div className="bg-[#111827]/90 border border-[#223049] rounded-2xl p-6 shadow-xl flex flex-col items-center justify-center relative overflow-hidden">
          <div className="w-full flex items-center justify-between mb-2">
            <span className="text-xs font-bold font-mono uppercase tracking-wider text-slate-400">
              AI Risk Score Gauge
            </span>
            <span className="text-xs font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
              Decision Gate: 80%
            </span>
          </div>
          <RiskGauge 
            probability={Number(probVal) || 0}
            riskLevel={rawRisk}
            decisionGate={80.0}
          />
        </div>

        {/* Contributing Signals Breakdown */}
        <div className="lg:col-span-2 bg-[#111827]/90 border border-[#223049] rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-[#223049] pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                <Activity size={16} className="text-amber-400" />
                <span>Contributing Telemetry &amp; Anomaly Signals</span>
              </h3>
              <p className="text-xs text-slate-400 font-mono mt-0.5">
                Inputs driving the Isolation Forest, KNN Detector, and XGBoost Risk Model
              </p>
            </div>
            <span className="text-xs font-mono px-2.5 py-1 rounded bg-[#161F30] border border-[#223049] text-slate-300">
              Model: {latestPrediction?.model_version || 'xgb_ensemble_v1'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
            <div className="bg-[#161F30] border border-[#223049] rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">Isolation Forest</span>
              <span className="text-base font-bold font-mono text-cyan-400">
                {Number(latestPrediction?.iso_anomaly_score ?? 0.6842).toFixed(4)}
              </span>
              <span className="text-[10px] font-mono text-emerald-400 block mt-0.5">Normal Density</span>
            </div>

            <div className="bg-[#161F30] border border-[#223049] rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">KNN Detector</span>
              <span className="text-base font-bold font-mono text-indigo-400">
                {Number(latestPrediction?.knn_anomaly_score ?? 31.85).toFixed(2)}
              </span>
              <span className="text-[10px] font-mono text-cyan-400 block mt-0.5">In-Cluster (Normal)</span>
            </div>

            <div className="bg-[#161F30] border border-[#223049] rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">Latency (Host &rarr; RDS)</span>
              <span className="text-base font-bold font-mono text-amber-400">
                {latestMetric?.latency_ms !== null && latestMetric?.latency_ms !== undefined ? `${Number(latestMetric.latency_ms).toFixed(1)} ms` : '2.9 ms'}
              </span>
              <span className="text-[10px] font-mono text-slate-500 block mt-0.5">Ping Probe</span>
            </div>

            <div className="bg-[#161F30] border border-[#223049] rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">Packet Loss</span>
              <span className={`text-base font-bold font-mono ${Number(latestMetric?.packet_loss_percent || 0) > 10 ? 'text-rose-400' : 'text-emerald-400'}`}>
                {latestMetric?.packet_loss_percent !== null && latestMetric?.packet_loss_percent !== undefined ? `${Number(latestMetric.packet_loss_percent).toFixed(1)}%` : '0.0%'}
              </span>
              <span className="text-[10px] font-mono text-slate-500 block mt-0.5">TCP Drops</span>
            </div>

            <div className="bg-[#161F30] border border-[#223049] rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">CPU Utilization</span>
              <span className="text-base font-bold font-mono text-slate-200">
                {cpuVal}%
              </span>
              <span className="text-[10px] font-mono text-slate-500 block mt-0.5">Host Load</span>
            </div>

            <div className="bg-[#161F30] border border-[#223049] rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">Memory Allocation</span>
              <span className="text-base font-bold font-mono text-slate-200">
                {memVal}%
              </span>
              <span className="text-[10px] font-mono text-slate-500 block mt-0.5">RAM Usage</span>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Prominent Migration Status & Step Tracker Card */}
      <div className="bg-[#111827]/90 border border-[#223049] rounded-2xl p-6 shadow-xl relative overflow-hidden space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Left info */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded text-xs font-bold font-mono uppercase bg-amber-500/10 text-amber-400 border border-amber-500/30">
                Phase 1 Execution
              </span>
              <h3 className="text-lg sm:text-xl font-bold text-slate-100 font-mono">
                Cross-Region Migration Status
              </h3>
            </div>

            {/* Source & Target Path */}
            <div className="flex flex-wrap items-center gap-3 text-sm font-mono">
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#161F30] border border-[#223049]">
                <Server size={14} className="text-amber-400" />
                <span className="text-slate-400">Source:</span>
                <strong className="text-slate-200">AWS Mumbai</strong>
                <span className="text-xs text-amber-400">(ap-south-1)</span>
              </div>

              <span className="text-slate-500 font-bold">&rarr;</span>

              <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#161F30] border border-[#223049]">
                <Database size={14} className="text-cyan-400" />
                <span className="text-slate-400">Target:</span>
                <strong className="text-slate-200">AWS Singapore</strong>
                <span className="text-xs text-cyan-400">(ap-southeast-1)</span>
              </div>

              <div className="flex items-center gap-2 pl-2">
                <span className="text-xs text-slate-400">Status:</span>
                <StatusBadge 
                  status={
                    isMigrating || triggerLoading 
                      ? 'In Progress' 
                      : latestMigration?.status === 'completed' 
                      ? 'Completed' 
                      : 'Ready'
                  } 
                  size="sm" 
                  ping={isMigrating || triggerLoading}
                />
              </div>
            </div>

            {/* Migration Details if available */}
            {latestMigration && (
              <p className="text-xs text-slate-400 font-mono">
                Last recorded event: <strong className="text-slate-200">{latestMigration.trigger_reason}</strong> trigger 
                at <span className="text-amber-400">{latestMigration.failure_probability_at_trigger ? `${latestMigration.failure_probability_at_trigger}% risk` : 'manual'}</span> &bull; 
                Status: <strong className="text-emerald-400 uppercase">{latestMigration.status}</strong>
              </p>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={handleStartMigrationClick}
              disabled={isMigrating || triggerLoading}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold font-mono text-sm transition-all duration-200 shadow-lg shadow-amber-500/25 disabled:opacity-50 disabled:cursor-not-allowed hover:scale-[1.02] active:scale-[0.98]"
            >
              <Play size={16} className={isMigrating || triggerLoading ? 'animate-spin' : 'fill-slate-950'} />
              <span>{isMigrating || triggerLoading ? 'Executing Migration...' : 'Start Migration'}</span>
            </button>

            <button
              onClick={() => onNavigateTab('migration')}
              className="flex items-center gap-1.5 px-4 py-3 rounded-xl bg-[#161F30] hover:bg-[#1E293B] text-slate-200 font-semibold font-mono text-sm border border-[#223049] transition-all"
            >
              <span>Full Pipeline View</span>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {/* Live Step Progress Timeline if migration steps exist */}
        {latestMigration?.steps && latestMigration.steps.length > 0 && (
          <div className="pt-4 border-t border-[#223049]">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block mb-3">
              Live Pipeline Steps &amp; Execution Trail ({latestMigration.steps.length} Steps)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {latestMigration.steps.map((step, idx) => (
                <div key={step.id || idx} className="bg-[#161F30] border border-[#223049] rounded-lg p-2.5 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold text-slate-200 truncate">
                      {idx + 1}. {step.step_name}
                    </span>
                    <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold uppercase ${
                      step.status === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' :
                      step.status === 'in_progress' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30 animate-pulse' :
                      step.status === 'failed' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30' :
                      'bg-slate-700/30 text-slate-400'
                    }`}>
                      {step.status}
                    </span>
                  </div>
                  {step.completed_at && (
                    <span className="text-[10px] font-mono text-slate-500 mt-1.5 flex items-center gap-1">
                      <Clock size={10} />
                      {new Date(step.completed_at).toLocaleTimeString()}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
