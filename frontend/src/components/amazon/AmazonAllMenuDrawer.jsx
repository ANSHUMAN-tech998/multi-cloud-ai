// frontend/src/components/amazon/AmazonAllMenuDrawer.jsx
import { 
  X, 
  User, 
  ChevronRight, 
  LayoutDashboard, 
  Activity, 
  BrainCircuit, 
  ArrowRightLeft, 
  Compass, 
  Server, 
  Database
} from 'lucide-react';
import AmazonLogo from './AmazonLogo';

export default function AmazonAllMenuDrawer({
  isOpen,
  onClose,
  activeTab,
  setActiveTab
}) {
  if (!isOpen) return null;

  const handleNav = (tabId) => {
    setActiveTab(tabId);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden select-none font-sans">
      
      {/* Dark Backdrop */}
      <div 
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-xs transition-opacity"
      />

      {/* Slide-over Panel (Left) */}
      <div className="fixed inset-y-0 left-0 max-w-full flex pr-10">
        <div className="w-screen max-w-xs sm:max-w-sm bg-[#1a222f] border-r border-[#2d3b4e] shadow-2xl flex flex-col justify-between">
          
          {/* Header */}
          <div className="p-4 bg-[#232f3e] border-b border-[#3a4553] flex items-center justify-between text-white">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#131921] border border-[#ff9900] flex items-center justify-center text-[#ff9900]">
                <User size={18} />
              </div>
              <div>
                <h2 className="text-sm font-bold">Hello, Cloud Admin</h2>
                <p className="text-[10px] font-mono text-slate-400">
                  AWS Mumbai (ap-south-1)
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-[#131921]"
              title="Close menu"
            >
              <X size={20} />
            </button>
          </div>

          {/* Menu Items List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
            
            {/* Section 1: Digital Fleet & Compute */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono px-2">
                Cloud Infrastructure
              </h3>
              <button
                onClick={() => handleNav('metrics')}
                className="w-full flex items-center justify-between p-2 rounded hover:bg-[#232f3e] text-slate-200 hover:text-white text-left"
              >
                <div className="flex items-center gap-2">
                  <Server size={14} className="text-amber-400" />
                  <span>AWS Mumbai (c5.large Instance)</span>
                </div>
                <ChevronRight size={14} className="text-slate-500" />
              </button>

              <button
                onClick={() => handleNav('migration')}
                className="w-full flex items-center justify-between p-2 rounded hover:bg-[#232f3e] text-slate-200 hover:text-white text-left"
              >
                <div className="flex items-center gap-2">
                  <Database size={14} className="text-cyan-400" />
                  <span>Aurora PostgreSQL 15 Multi-AZ</span>
                </div>
                <ChevronRight size={14} className="text-slate-500" />
              </button>
            </div>

            {/* Section 2: Consoles & Panels */}
            <div className="space-y-1.5 pt-3 border-t border-[#2d3b4e]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono px-2">
                Consoles &amp; Panels
              </h3>

              <button
                onClick={() => handleNav('dashboard')}
                className={`w-full flex items-center justify-between p-2 rounded text-left ${
                  activeTab === 'dashboard' ? 'bg-[#ff9900] text-black font-bold' : 'hover:bg-[#232f3e] text-slate-200 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2">
                  <LayoutDashboard size={14} />
                  <span>Dashboard Storefront</span>
                </div>
                <ChevronRight size={14} />
              </button>

              <button
                onClick={() => handleNav('metrics')}
                className={`w-full flex items-center justify-between p-2 rounded text-left ${
                  activeTab === 'metrics' ? 'bg-[#ff9900] text-black font-bold' : 'hover:bg-[#232f3e] text-slate-200 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Activity size={14} />
                  <span>Cloud Telemetry &amp; Metrics</span>
                </div>
                <ChevronRight size={14} />
              </button>

              <button
                onClick={() => handleNav('predictions-alerts')}
                className={`w-full flex items-center justify-between p-2 rounded text-left ${
                  activeTab === 'predictions-alerts' ? 'bg-[#ff9900] text-black font-bold' : 'hover:bg-[#232f3e] text-slate-200 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2">
                  <BrainCircuit size={14} />
                  <span>AI Risk Predictor (XGBoost)</span>
                </div>
                <ChevronRight size={14} />
              </button>

              <button
                onClick={() => handleNav('migration')}
                className={`w-full flex items-center justify-between p-2 rounded text-left ${
                  activeTab === 'migration' ? 'bg-[#ff9900] text-black font-bold' : 'hover:bg-[#232f3e] text-slate-200 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2">
                  <ArrowRightLeft size={14} />
                  <span>6-Stage Migration Pipeline</span>
                </div>
                <ChevronRight size={14} />
              </button>

              <button
                onClick={() => handleNav('future-scope')}
                className={`w-full flex items-center justify-between p-2 rounded text-left ${
                  activeTab === 'future-scope' ? 'bg-[#ff9900] text-black font-bold' : 'hover:bg-[#232f3e] text-slate-200 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Compass size={14} />
                  <span>Multi-Cloud Fleet (Phase 2)</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300">Phase 2</span>
              </button>
            </div>

          </div>

          {/* Footer */}
          <div className="p-4 bg-[#131921] border-t border-[#2d3b4e] flex items-center justify-between">
            <AmazonLogo size="sm" onClick={() => handleNav('dashboard')} />
            <span className="text-[10px] font-mono text-slate-500">v1.0.0</span>
          </div>

        </div>
      </div>

    </div>
  );
}
