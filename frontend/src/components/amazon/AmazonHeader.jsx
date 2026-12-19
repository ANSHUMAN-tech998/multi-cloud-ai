// frontend/src/components/amazon/AmazonHeader.jsx
import { useState, useRef, useEffect } from 'react';
import { 
  Menu, 
  MapPin, 
  ChevronDown, 
  RefreshCw, 
  CheckCircle2,
  Server,
  Database,
  Layers,
  Activity,
  ArrowRightLeft,
  Zap,
  Cpu,
  Brain,
  ShieldCheck,
  Radio
} from 'lucide-react';
import AmazonLogo from './AmazonLogo';
import { getActiveEndpoint, resetApiEndpoint, isSingaporeEndpoint, MUMBAI_ENDPOINT, SINGAPORE_ENDPOINT } from '../../services/api';

export default function AmazonHeader({
  activeTab,
  setActiveTab,
  onRefresh,
  isRefreshing,
  lastUpdated,
  onOpenAllMenu,
  isSingaporeActive,
  onSwitchToSingapore,
  onSwitchToMumbai,
  activeModelVersion = 'v2',
  onToggleModelVersion
}) {
  const [regionMenuOpen, setRegionMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const regionRef = useRef(null);
  const accountRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (regionRef.current && !regionRef.current.contains(event.target)) {
        setRegionMenuOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(event.target)) {
        setAccountMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navItems = [
    { id: 'dashboard', label: 'Overview Storefront', icon: Activity },
    { id: 'metrics', label: 'Cloud Telemetry', icon: Cpu },
    { id: 'predictions-alerts', label: 'AI Risk Predictor', icon: Brain },
    { id: 'migration', label: 'Failover Pipeline', icon: ArrowRightLeft },
    { id: 'future-scope', label: 'Multi-Cloud Fleet (Phase 2)', icon: Layers }
  ];

  const isSG = Boolean(isSingaporeActive || isSingaporeEndpoint());

  return (
    <header className="w-full select-none shrink-0 z-40 sticky top-0 font-sans shadow-2xl border-b border-slate-800/80 bg-[#090d16]/95 backdrop-blur-xl">
      
      {/* 1. TOP MAIN NAV BAR */}
      <div className="px-4 lg:px-6 py-2.5 flex items-center justify-between gap-4 text-white text-xs border-b border-slate-800/50">
        
        {/* Left: Brand Identity & Active Region Quick Toggle */}
        <div className="flex items-center gap-4 sm:gap-6">
          <div className="flex items-center gap-3">
            <AmazonLogo size="md" onClick={() => setActiveTab('dashboard')} />
            <div className="hidden md:flex flex-col border-l border-slate-800 pl-3">
              <span className="text-[10px] uppercase tracking-widest font-black text-cyan-400 font-mono">
                Multi-Cloud AI
              </span>
              <span className="text-xs font-bold text-slate-200">
                Resilience Engine
              </span>
            </div>
          </div>

          {/* Dedicated Instant Region Switcher Pill */}
          <div className="flex items-center bg-[#0e1424] p-1 rounded-xl border border-slate-700/60 shadow-inner">
            <button
              onClick={onSwitchToMumbai}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                !isSG
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-500/20 ring-1 ring-emerald-400'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
              title="Switch active ingress to AWS Mumbai (Primary)"
            >
              <span className="text-sm">🇮🇳</span>
              <span className="font-mono">Mumbai</span>
              {!isSG && (
                <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse ml-0.5"></span>
              )}
            </button>

            <button
              onClick={onSwitchToSingapore}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                isSG
                  ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-md shadow-cyan-500/20 ring-1 ring-cyan-400'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
              title="Switch active ingress to AWS Singapore (Failover Target)"
            >
              <span className="text-sm">🇸🇬</span>
              <span className="font-mono">Singapore</span>
              {isSG && (
                <span className="w-2 h-2 rounded-full bg-cyan-300 animate-pulse ml-0.5"></span>
              )}
            </button>
          </div>
        </div>

        {/* Right Nav: Model Selector + Telemetry Status + Fleet Control */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          
          {/* Active Model Toggle Pill */}
          <div className="flex items-center bg-[#0e1424] p-1 rounded-xl border border-slate-700/60">
            <button
              onClick={() => onToggleModelVersion && onToggleModelVersion('v2')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono transition-all cursor-pointer ${
                activeModelVersion === 'v2'
                  ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md ring-1 ring-purple-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Model v2: Retrained on recent live AWS 7-day telemetry with calibrated baseline"
            >
              <Zap size={12} className={activeModelVersion === 'v2' ? 'text-amber-300' : 'text-slate-400'} />
              <span>Model v2 (Live)</span>
            </button>

            <button
              onClick={() => onToggleModelVersion && onToggleModelVersion('v1')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono transition-all cursor-pointer ${
                activeModelVersion === 'v1'
                  ? 'bg-slate-700 text-slate-100 ring-1 ring-slate-500 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Model v1: Baseline XGBoost model"
            >
              <span>Model v1</span>
            </button>
          </div>

          {/* Live Telemetry Ping Beacon */}
          <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0e1424] border border-slate-700/60 text-[11px] font-mono text-emerald-300">
            <Radio size={13} className="text-emerald-400 animate-pulse" />
            <span>RDS Lag: &lt;2.8ms</span>
          </div>

          {/* Refresh & Sync Button */}
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#162032] hover:bg-[#1f2d45] border border-slate-700 text-slate-200 hover:text-white text-xs font-mono font-bold transition-all disabled:opacity-50 cursor-pointer shadow-sm active:scale-95"
            title="Force refresh telemetry from PostgreSQL"
          >
            <RefreshCw size={13} className={isRefreshing ? 'animate-spin text-cyan-400' : 'text-slate-400'} />
            <span className="hidden sm:inline">{isRefreshing ? 'Syncing...' : 'Sync'}</span>
          </button>
        </div>

      </div>

      {/* 2. SUB NAVBAR - DEPARTMENT TABS */}
      <div className="px-4 lg:px-6 py-2 flex items-center justify-between gap-4 text-white text-xs overflow-x-auto scrollbar-none bg-[#0a0e19]">
        
        {/* Left: Quick Menu Trigger */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onOpenAllMenu}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 font-bold text-slate-200 hover:text-white text-xs transition-all cursor-pointer border border-slate-700/60"
          >
            <Menu size={15} />
            <span>Navigation</span>
          </button>
        </div>

        {/* Center: Main Navigation Tabs */}
        <nav className="flex items-center gap-2 flex-nowrap shrink-0 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-cyan-500/20 to-blue-500/20 text-cyan-300 font-bold border border-cyan-500/50 shadow-lg shadow-cyan-500/10'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <Icon size={14} className={isActive ? 'text-cyan-400' : 'text-slate-400'} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Last Sync Time */}
        <div className="hidden sm:flex items-center gap-2 shrink-0 text-[11px] font-mono text-slate-400 ml-auto">
          {lastUpdated ? (
            <span>Updated: {new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
          ) : (
            <span>Live Stream</span>
          )}
        </div>

      </div>

    </header>
  );
}
