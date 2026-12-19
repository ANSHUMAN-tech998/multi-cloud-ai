// frontend/src/components/amazon/AmazonHeroCarousel.jsx
import { useState } from 'react';
import { 
  Play, 
  CheckCircle2, 
  Server, 
  Database, 
  ArrowRight, 
  ArrowRightLeft, 
  ShieldCheck, 
  Activity, 
  Zap, 
  Radio, 
  Cpu, 
  Brain,
  Globe,
  Wifi
} from 'lucide-react';

export default function AmazonHeroCarousel({
  onNavigateTab,
  onTriggerMigration,
  isMigrating,
  latestPrediction,
  latestMetric,
  isSingaporeActive,
  activeModelVersion = 'v2'
}) {
  const [isHovered, setIsHovered] = useState(false);

  const probVal = latestPrediction?.failure_probability !== null && latestPrediction?.failure_probability !== undefined 
    ? Number(latestPrediction.failure_probability).toFixed(1) + '%' 
    : '2.1%';

  const cpuVal = latestMetric?.cpu_utilization !== null && latestMetric?.cpu_utilization !== undefined 
    ? Number(latestMetric.cpu_utilization).toFixed(1) + '%' 
    : '1.3%';

  const memVal = latestMetric?.memory_utilization !== null && latestMetric?.memory_utilization !== undefined 
    ? Number(latestMetric.memory_utilization).toFixed(1) + '%' 
    : '45.8%';

  const latVal = latestMetric?.latency_ms !== null && latestMetric?.latency_ms !== undefined 
    ? Number(latestMetric.latency_ms).toFixed(1) + 'ms' 
    : '2.9ms';

  return (
    <div className="relative w-full overflow-hidden select-none bg-[#07090e]">
      
      {/* 1. 3D VISUAL HERO BACKGROUND WITH CINEMATIC VIGNETTE */}
      <div className="relative w-full min-h-[480px] lg:min-h-[540px] flex items-center">
        
        {/* Background Image: High-Tech 3D Global Cloud Migration */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-transform duration-1000 ease-out"
          style={{
            backgroundImage: `url('/cloud_migration_hero.jpg')`,
            transform: isHovered ? 'scale(1.02)' : 'scale(1.0)'
          }}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        />

        {/* Ambient Dark Gradients & Cyber Lighting Mesh */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#07090e] via-[#07090e]/85 to-[#07090e]/40 lg:to-transparent z-10" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0f1111] via-transparent to-[#07090e]/80 z-10" />

        {/* Dynamic Animated Fiber Optic Beams (SVG Overlay) */}
        <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
          <svg className="w-full h-full opacity-60" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="beamGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.2" />
                <stop offset="50%" stopColor="#06b6d4" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.3" />
              </linearGradient>
              <filter id="glow">
                <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
                <feMerge>
                  <feMergeNode in="coloredBlur"/>
                  <feMergeNode in="SourceGraphic"/>
                </feMerge>
              </filter>
            </defs>

            {/* Pulsing curved data conduits */}
            <path 
              d="M 50,420 Q 400,280 850,340 T 1600,220" 
              fill="none" 
              stroke="url(#beamGradient)" 
              strokeWidth="2"
              strokeDasharray="12 12"
              className="animate-pulse"
              filter="url(#glow)"
            />
            <path 
              d="M 120,480 Q 500,320 950,380 T 1700,280" 
              fill="none" 
              stroke="#06b6d4" 
              strokeWidth="1.5"
              strokeOpacity="0.4"
            />
          </svg>
        </div>

        {/* 2. FOREGROUND CONTENT GRID */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 relative z-20 w-full">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            
            {/* LEFT COLUMN: Clean Executive Title, Value Proposition & Actions */}
            <div className="lg:col-span-7 space-y-6 text-left">
              
              {/* Status Pills */}
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 backdrop-blur-md shadow-lg shadow-cyan-500/10">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                  <span>AUTONOMOUS CLOUD RESILIENCE</span>
                </span>

                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold bg-slate-900/80 text-emerald-300 border border-emerald-500/30 backdrop-blur-md">
                  <Radio size={12} className="text-emerald-400 animate-pulse" />
                  <span>{isSingaporeActive ? 'ACTIVE: SINGAPORE' : 'PRIMARY: MUMBAI'}</span>
                </span>
              </div>

              {/* Headline */}
              <div className="space-y-2">
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight">
                  Zero-Downtime <br className="hidden sm:inline" />
                  <span className="bg-gradient-to-r from-cyan-400 via-teal-300 to-amber-300 bg-clip-text text-transparent">
                    Regional Failover
                  </span>
                </h1>
                
                <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed font-sans">
                  Continuous machine learning safeguards infrastructure stability. If server risk is detected, traffic shifts seamlessly to standby cloud regions with zero data loss.
                </p>
              </div>

              {/* 3 Executive Benefits */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs font-mono">
                <div className="bg-[#0b1220]/80 border border-slate-800 rounded-xl p-3 flex items-center gap-2.5 backdrop-blur-md">
                  <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                  <span className="text-slate-200 font-semibold">&lt; 3s DB Sync</span>
                </div>
                <div className="bg-[#0b1220]/80 border border-slate-800 rounded-xl p-3 flex items-center gap-2.5 backdrop-blur-md">
                  <CheckCircle2 size={16} className="text-cyan-400 shrink-0" />
                  <span className="text-slate-200 font-semibold">Zero Lost Data</span>
                </div>
                <div className="bg-[#0b1220]/80 border border-slate-800 rounded-xl p-3 flex items-center gap-2.5 backdrop-blur-md">
                  <CheckCircle2 size={16} className="text-purple-400 shrink-0" />
                  <span className="text-slate-200 font-semibold">Self-Healing AI</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={onTriggerMigration}
                  disabled={isMigrating}
                  className={`px-6 py-3.5 rounded-xl font-mono font-bold text-xs sm:text-sm transition-all duration-300 shadow-2xl flex items-center gap-2.5 cursor-pointer active:scale-95 ${
                    isMigrating
                      ? 'bg-amber-500/40 text-slate-900 cursor-not-allowed'
                      : 'bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 hover:from-amber-400 hover:to-amber-300 text-slate-950 shadow-amber-500/25 hover:shadow-amber-500/40 hover:-translate-y-0.5'
                  }`}
                >
                  <Play size={16} className={isMigrating ? 'animate-spin' : 'fill-slate-950'} />
                  <span>
                    {isMigrating 
                      ? 'Executing Migration...' 
                      : (isSingaporeActive ? 'Failover Active (Singapore)' : 'Execute 1-Click Failover')}
                  </span>
                </button>

                <button
                  onClick={() => onNavigateTab('predictions-alerts')}
                  className="px-5 py-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-700/80 font-mono text-xs font-bold transition-all flex items-center gap-2 cursor-pointer backdrop-blur-md hover:border-cyan-500/40"
                >
                  <Brain size={15} className="text-purple-400" />
                  <span>Inspect AI Risk ({probVal})</span>
                </button>

                <button
                  onClick={() => onNavigateTab('migration')}
                  className="px-5 py-3.5 rounded-xl bg-slate-900/60 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 font-mono text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer backdrop-blur-md"
                >
                  <ArrowRightLeft size={14} className="text-cyan-400" />
                  <span>8-Step Pipeline</span>
                </button>
              </div>

            </div>

            {/* RIGHT COLUMN: Interactive 3D Holographic Telemetry HUD */}
            <div className="lg:col-span-5">
              <div className="bg-[#0b1220]/85 border border-cyan-500/30 rounded-2xl p-5 shadow-2xl shadow-cyan-500/10 backdrop-blur-xl space-y-4 relative overflow-hidden">
                
                {/* Subtle top highlight glow */}
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-cyan-500 via-teal-400 to-amber-400" />

                {/* HUD Header */}
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                  <div className="flex items-center gap-2">
                    <Globe size={16} className="text-cyan-400" />
                    <span className="text-xs font-mono font-bold text-white uppercase tracking-wider">
                      Cross-Region Highway
                    </span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                    WAL IN-SYNC
                  </span>
                </div>

                {/* Node Status Visualizer: Mumbai & Singapore */}
                <div className="grid grid-cols-2 gap-3">
                  
                  {/* Mumbai Source Node Card */}
                  <div className={`p-3 rounded-xl border transition-all ${
                    !isSingaporeActive 
                      ? 'bg-emerald-950/30 border-emerald-500/50 text-emerald-300 shadow-inner' 
                      : 'bg-slate-900/60 border-slate-800 text-slate-400'
                  }`}>
                    <div className="flex items-center justify-between text-[10px] font-mono mb-1">
                      <span className="font-bold">AWS MUMBAI</span>
                      <span className="text-emerald-400 font-bold">{!isSingaporeActive ? 'ACTIVE' : 'STANDBY'}</span>
                    </div>
                    <div className="text-base font-bold font-mono text-white">ap-south-1</div>
                    <div className="text-[10px] text-slate-400 font-mono mt-1 flex items-center justify-between">
                      <span>Latency:</span>
                      <span className="text-amber-400 font-semibold">{latVal}</span>
                    </div>
                  </div>

                  {/* Singapore Target Node Card */}
                  <div className={`p-3 rounded-xl border transition-all ${
                    isSingaporeActive 
                      ? 'bg-cyan-950/30 border-cyan-500/50 text-cyan-300 shadow-inner' 
                      : 'bg-slate-900/60 border-slate-800 text-slate-400'
                  }`}>
                    <div className="flex items-center justify-between text-[10px] font-mono mb-1">
                      <span className="font-bold">AWS SINGAPORE</span>
                      <span className="text-cyan-400 font-bold">{isSingaporeActive ? 'ACTIVE' : 'READY'}</span>
                    </div>
                    <div className="text-base font-bold font-mono text-white">ap-southeast-1</div>
                    <div className="text-[10px] text-slate-400 font-mono mt-1 flex items-center justify-between">
                      <span>Replication:</span>
                      <span className="text-emerald-400 font-semibold">&lt; 0.1s lag</span>
                    </div>
                  </div>

                </div>

                {/* Dynamic Data Stream Animation Strip */}
                <div className="bg-[#070b14] p-3 rounded-xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-slate-400 flex items-center gap-1.5">
                      <Zap size={13} className="text-amber-400 animate-pulse" />
                      <span>Data Stream:</span>
                    </span>
                    <span className="text-cyan-400 font-bold font-mono">
                      PostgreSQL WAL &lt; 2.8ms
                    </span>
                  </div>

                  {/* Visual moving particle beam */}
                  <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden relative border border-slate-800">
                    <div className="h-full bg-gradient-to-r from-cyan-500 via-teal-400 to-emerald-400 rounded-full w-2/3 animate-[pulse_2s_ease-in-out_infinite]" />
                  </div>
                </div>

                {/* Vitals Summary Strip */}
                <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono pt-1">
                  <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-800/80">
                    <span className="text-[10px] text-slate-400 block uppercase">CPU Load</span>
                    <span className="text-cyan-400 font-bold">{cpuVal}</span>
                  </div>
                  <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-800/80">
                    <span className="text-[10px] text-slate-400 block uppercase">RAM Usage</span>
                    <span className="text-indigo-400 font-bold">{memVal}</span>
                  </div>
                  <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-800/80">
                    <span className="text-[10px] text-slate-400 block uppercase">AI Risk</span>
                    <span className="text-emerald-400 font-bold">{probVal}</span>
                  </div>
                </div>

              </div>
            </div>

          </div>
        </div>

      </div>

    </div>
  );
}
