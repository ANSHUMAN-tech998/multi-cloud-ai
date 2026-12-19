// frontend/src/components/Topbar.jsx
import { RefreshCw, Server, Database, ShieldCheck, Activity, AlertTriangle, CheckCircle2 } from 'lucide-react';
import StatusBadge from './ui/StatusBadge';

export default function Topbar({ 
  activeTab, 
  backendStatus, 
  onRefresh, 
  isRefreshing, 
  lastUpdated,
  primaryRegion = 'ap-south-1 (Mumbai)',
  targetRegion = 'ap-southeast-1 (Singapore)'
}) {
  const getTabTitle = (tab) => {
    switch (tab) {
      case 'dashboard':
        return {
          title: 'Dashboard Overview',
          subtitle: 'Phase 1 — Same Cloud, Cross-Region Migration (AWS Mumbai → AWS Singapore)'
        };
      case 'metrics':
        return {
          title: 'AWS Telemetry Metrics',
          subtitle: 'Real-time telemetry stream from AWS Mumbai EC2 instance'
        };
      case 'predictions-alerts':
        return {
          title: 'Failure Predictions & Alerts',
          subtitle: 'Machine Learning failure probability & automated operational alerts'
        };
      case 'migration':
        return {
          title: 'Cross-Region Migration Pipeline',
          subtitle: 'Automated 6-stage failover from AWS Mumbai to AWS Singapore'
        };
      case 'future-scope':
        return {
          title: 'Future Scope — Phase 2 Multi-Cloud',
          subtitle: 'Roadmap for heterogeneous cloud failover (AWS → GCP / Azure)'
        };
      default:
        return {
          title: 'Multi-Cloud AI Platform',
          subtitle: 'AI-Powered Cloud Failure Prediction & Migration'
        };
    }
  };

  const headerInfo = getTabTitle(activeTab);

  return (
    <header className="bg-[#0F172A] border-b border-[#1E293B] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 select-none shrink-0 z-20">
      {/* Tab Context Info */}
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-base sm:text-lg font-bold text-slate-100 font-mono tracking-tight">
            {headerInfo.title}
          </h2>
          <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 uppercase">
            AWS Native
          </span>
        </div>
        <p className="text-xs text-slate-400 font-medium">
          {headerInfo.subtitle}
        </p>
      </div>

      {/* Region Status & Telemetry Sync Bar */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Backend Connectivity Status */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-xs font-mono">
          {backendStatus?.connected ? (
            <div className="flex items-center gap-2 text-emerald-400">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="font-semibold">Backend Connected</span>
              <span className="text-[10px] text-slate-400">(:8000)</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-amber-400">
              <span className="h-2 w-2 rounded-full bg-amber-400"></span>
              <span className="font-semibold">Demo / Simulated Mode</span>
              <span className="text-[10px] text-slate-400">(Offline)</span>
            </div>
          )}
        </div>

        {/* Primary / Replica Quick Badge */}
        <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-xs font-mono">
          <span className="text-emerald-400 font-semibold flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            Mumbai (Primary)
          </span>
          <span className="text-slate-500">→</span>
          <span className="text-cyan-400 font-semibold flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
            Singapore (Standby)
          </span>
        </div>

        {/* Refresh button */}
        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E293B] hover:bg-[#334155] text-slate-200 text-xs font-mono font-semibold transition-all duration-150 border border-slate-700 disabled:opacity-50"
          title="Refresh telemetry from backend"
        >
          <RefreshCw size={13} className={isRefreshing ? 'animate-spin text-amber-400' : 'text-slate-400'} />
          <span className="hidden sm:inline">{isRefreshing ? 'Syncing...' : 'Sync'}</span>
        </button>

        {/* Timestamp */}
        {lastUpdated && (
          <span className="text-[10px] font-mono text-slate-400 hidden xl:inline">
            Synced: {new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </span>
        )}
      </div>
    </header>
  );
}
