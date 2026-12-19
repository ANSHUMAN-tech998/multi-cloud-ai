// frontend/src/components/Sidebar.jsx
import { 
  LayoutDashboard, 
  Activity, 
  BrainCircuit, 
  ArrowRightLeft, 
  Compass, 
  Cloud,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

export default function Sidebar({ activeTab, setActiveTab, backendStatus, latestMigration }) {
  const menuItems = [
    { 
      id: 'dashboard', 
      name: 'Dashboard', 
      icon: LayoutDashboard, 
      desc: 'System Overview & Status',
      badge: null 
    },
    { 
      id: 'metrics', 
      name: 'Metrics', 
      icon: Activity, 
      desc: 'AWS Telemetry & Signals',
      badge: null 
    },
    { 
      id: 'predictions-alerts', 
      name: 'Predictions & Alerts', 
      icon: BrainCircuit, 
      desc: 'AI Risk Engine & Alerts',
      badge: null 
    },
    { 
      id: 'migration', 
      name: 'Migration', 
      icon: ArrowRightLeft, 
      desc: 'Cross-Region Failover',
      badge: latestMigration?.status === 'in_progress' ? 'Running' : null
    },
    { 
      id: 'future-scope', 
      name: 'Future Scope', 
      icon: Compass, 
      desc: 'Phase 2 Multi-Cloud',
      badge: 'Phase 2' 
    },
  ];

  return (
    <aside className="w-64 bg-[#0F172A] border-r border-[#1E293B] flex flex-col h-screen select-none shrink-0 shadow-2xl z-30">
      {/* Brand Header */}
      <div className="p-4.5 border-b border-[#1E293B] bg-[#0B0F17]">
        <div className="flex items-center space-x-3">
          <div className="bg-gradient-to-br from-amber-500 to-amber-600 p-2.5 rounded-xl text-slate-950 shadow-md shadow-amber-500/20 font-bold">
            <Cloud size={20} className="stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="font-bold text-sm tracking-tight text-slate-100 font-mono">
                Multi-Cloud AI
              </h1>
              <span className="text-[10px] font-bold font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                Phase 1
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">
              Failure Prediction & Failover
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        <p className="text-[10px] font-bold font-mono uppercase tracking-widest text-slate-400 px-3 pb-1.5">
          Console Navigation
        </p>

        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 text-left ${
                isActive 
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20 translate-x-0.5' 
                  : 'text-slate-300 hover:bg-[#1E293B] hover:text-slate-100'
              }`}
            >
              <div className="flex items-center space-x-3 min-w-0">
                <Icon 
                  size={17} 
                  className={`shrink-0 transition-colors ${
                    isActive ? 'text-slate-950' : 'text-slate-400 group-hover:text-amber-400'
                  }`} 
                />
                <div className="truncate">
                  <div className="truncate leading-tight">{item.name}</div>
                  <div className={`text-[10px] font-normal truncate mt-0.5 ${isActive ? 'text-slate-900' : 'text-slate-400'}`}>
                    {item.desc}
                  </div>
                </div>
              </div>

              {item.badge && (
                <span className={`text-[9px] font-bold font-mono px-1.5 py-0.5 rounded uppercase shrink-0 ml-1 ${
                  isActive 
                    ? 'bg-slate-950/20 text-slate-950' 
                    : item.badge === 'Phase 2'
                    ? 'bg-purple-500/10 text-purple-300 border border-purple-500/30'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse'
                }`}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Cross-Region Topology & Backend Status Footer */}
      <div className="p-3.5 border-t border-[#1E293B] bg-[#0B0F17] space-y-2.5 text-xs font-mono">
        {/* Primary & Target badges */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Primary</span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-bold text-[10px]">
              AWS Mumbai (ap-south-1)
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Replica</span>
            <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 font-bold text-[10px]">
              AWS Singapore (ap-southeast-1)
            </span>
          </div>
        </div>

        {/* Backend connectivity indicator */}
        <div className="pt-2 border-t border-[#1E293B] flex items-center justify-between text-[11px]">
          <span className="text-slate-400">Backend API</span>
          {backendStatus?.connected ? (
            <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping"></span>
              Live (Port 8000)
            </span>
          ) : (
            <span className="flex items-center gap-1 text-amber-400 font-semibold" title="Using local simulated telemetry">
              <AlertCircle size={11} /> Demo Mode
            </span>
          )}
        </div>
      </div>
    </aside>
  );
}
