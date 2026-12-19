// frontend/src/components/amazon/AmazonPricingPanel.jsx
import { useState } from 'react';
import { 
  ShieldCheck, 
  DollarSign, 
  Check, 
  Zap, 
  Server, 
  Database, 
  Activity, 
  Lock,
  ArrowRight,
  TrendingDown,
  Info
} from 'lucide-react';

export default function AmazonPricingPanel({ onNavigateTab, onTriggerMigration, isMigrating }) {
  const [failoverRunsPerMonth, setFailoverRunsPerMonth] = useState(4);
  const [computeHours, setComputeHours] = useState(24);

  // Calculate costs
  const awsComputeCost = (0.085 * computeHours).toFixed(2);
  const auroraSyncCost = (0.07 * computeHours).toFixed(2);
  const totalDirectCost = (parseFloat(awsComputeCost) + parseFloat(auroraSyncCost)).toFixed(2);
  const legacySaaSCost = 3500;
  const savings = (legacySaaSCost - parseFloat(totalDirectCost)).toFixed(2);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 select-none font-sans space-y-8">
      
      {/* Header Banner */}
      <div className="bg-[#1a222f] border border-[#2d3b4e] rounded-xl p-6 shadow-xl relative overflow-hidden">
        <div className="max-w-3xl space-y-3 relative z-10">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold font-mono uppercase">
              100% Zero-Subscription Model
            </span>
            <span className="text-xs text-slate-400 font-mono">No Monthly Lock-in</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Transparent Pay-As-You-Go Multi-Cloud Architecture
          </h1>

          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Multi-Cloud AI eliminates expensive SaaS subscription tiers. You pay zero platform fees and only pay AWS for the raw seconds of compute consumed during failovers and telemetry synchronization.
          </p>
        </div>

        <div className="absolute -right-10 -bottom-10 opacity-10 pointer-events-none">
          <ShieldCheck size={260} className="text-emerald-400" />
        </div>
      </div>

      {/* Pricing Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Card 1: Multi-Cloud AI (Zero Subscription) */}
        <div className="bg-[#1a222f] border-2 border-[#ff9900] rounded-xl p-6 shadow-2xl relative flex flex-col justify-between">
          <div className="absolute -top-3 left-6 bg-[#ff9900] text-black font-extrabold text-[11px] px-3 py-0.5 rounded-full uppercase tracking-wider">
            Active Model
          </div>

          <div className="space-y-4 pt-2">
            <div>
              <h3 className="text-lg font-bold text-white">Multi-Cloud AI Core</h3>
              <p className="text-xs text-slate-400">Open-source &amp; Pay-As-You-Go</p>
            </div>

            <div className="flex items-baseline gap-1">
              <span className="text-3xl sm:text-4xl font-black text-white">$0.00</span>
              <span className="text-xs text-emerald-400 font-bold">/ month</span>
            </div>

            <p className="text-xs text-slate-300 font-medium">
              Zero monthly license fee. Pure direct AWS infrastructure billing.
            </p>

            <div className="space-y-2 pt-2 border-t border-[#2d3b4e] text-xs">
              <div className="flex items-center gap-2 text-slate-200">
                <Check size={14} className="text-[#ff9900]" />
                <span>6-Stage Autonomous Failover SOP</span>
              </div>
              <div className="flex items-center gap-2 text-slate-200">
                <Check size={14} className="text-[#ff9900]" />
                <span>XGBoost Real-time Failure Prediction</span>
              </div>
              <div className="flex items-center gap-2 text-slate-200">
                <Check size={14} className="text-[#ff9900]" />
                <span>Sub-second CloudWatch Telemetry</span>
              </div>
              <div className="flex items-center gap-2 text-slate-200">
                <Check size={14} className="text-[#ff9900]" />
                <span>80.00% Operational Gate Tuning</span>
              </div>
              <div className="flex items-center gap-2 text-slate-200">
                <Check size={14} className="text-[#ff9900]" />
                <span>Full Terraform &amp; Code Sovereignty</span>
              </div>
            </div>
          </div>

          <div className="pt-6 mt-4 border-t border-[#2d3b4e]">
            <button
              onClick={() => onNavigateTab('migration')}
              className="w-full btn-amazon-primary font-bold py-2.5 text-xs shadow-md"
            >
              <span>Launch Failover Console</span>
            </button>
          </div>
        </div>

        {/* Card 2: Native AWS Direct Incurred Cost */}
        <div className="bg-[#1a222f] border border-[#2d3b4e] rounded-xl p-6 shadow-lg flex flex-col justify-between">
          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-bold text-white">AWS Direct Compute</h3>
              <p className="text-xs text-slate-400">Billed directly by AWS</p>
            </div>

            <div className="flex items-baseline gap-1">
              <span className="text-2xl sm:text-3xl font-black text-slate-200 font-mono">~$0.085</span>
              <span className="text-xs text-slate-400">/ instance hr</span>
            </div>

            <p className="text-xs text-slate-300">
              Only during failover drills or active DR staging.
            </p>

            <div className="space-y-2 pt-2 border-t border-[#2d3b4e] text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <Check size={14} className="text-cyan-400" />
                <span>EC2 c5.large in Singapore: $0.085/hr</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <Check size={14} className="text-cyan-400" />
                <span>Aurora Read Replica Sync: $0.07/hr</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <Check size={14} className="text-cyan-400" />
                <span>S3 Cross-Region: $0.023/GB</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <Check size={14} className="text-cyan-400" />
                <span>Route 53 DNS Queries: $0.40/million</span>
              </div>
            </div>
          </div>

          <div className="pt-6 mt-4 border-t border-[#2d3b4e]">
            <button
              onClick={() => onNavigateTab('metrics')}
              className="w-full btn-amazon-dark font-semibold py-2 text-xs"
            >
              <span>Inspect Compute Nodes</span>
            </button>
          </div>
        </div>

        {/* Card 3: Legacy Commercial DR Vendors */}
        <div className="bg-[#131921] border border-rose-900/40 rounded-xl p-6 shadow-lg flex flex-col justify-between opacity-80">
          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-400">Legacy SaaS Vendors</h3>
              <p className="text-xs text-rose-400 font-mono">Proprietary Lock-in</p>
            </div>

            <div className="flex items-baseline gap-1">
              <span className="text-2xl sm:text-3xl font-black text-rose-400 line-through">$3,500</span>
              <span className="text-xs text-slate-400">/ month + setup</span>
            </div>

            <p className="text-xs text-slate-400">
              High recurring subscription cost regardless of whether failover is ever used.
            </p>

            <div className="space-y-2 pt-2 border-t border-[#2d3b4e] text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <span className="text-rose-400 font-bold">✕</span>
                <span>$10,000 Upfront Setup Fee</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-rose-400 font-bold">✕</span>
                <span>Annual 36-Month Lock-in Contracts</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-rose-400 font-bold">✕</span>
                <span>Proprietary Agent Bloat &amp; Overhead</span>
              </div>
            </div>
          </div>

          <div className="pt-6 mt-4 border-t border-[#2d3b4e] text-center">
            <span className="text-xs text-emerald-400 font-bold">
              Multi-Cloud AI Saves 99.8% in TCO
            </span>
          </div>
        </div>

      </div>

      {/* Interactive Savings Calculator */}
      <div className="bg-[#1a222f] border border-[#2d3b4e] rounded-xl p-6 shadow-xl space-y-6">
        <div className="flex items-center justify-between border-b border-[#2d3b4e] pb-3">
          <div className="flex items-center gap-2">
            <TrendingDown size={20} className="text-emerald-400" />
            <h2 className="text-lg font-bold text-white">
              Interactive Zero-Subscription Cost Estimator
            </h2>
          </div>
          <span className="text-xs font-mono text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/30">
            Estimated Monthly Savings: ${savings}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          
          {/* Sliders */}
          <div className="space-y-5">
            <div>
              <div className="flex justify-between text-xs font-mono text-slate-300 mb-1.5">
                <span>Monthly Failover Drills / Synthetic Tests:</span>
                <span className="font-bold text-amber-400">{failoverRunsPerMonth} runs</span>
              </div>
              <input 
                type="range" 
                min="1" 
                max="20" 
                value={failoverRunsPerMonth} 
                onChange={(e) => setFailoverRunsPerMonth(Number(e.target.value))}
                className="w-full accent-[#ff9900] bg-[#131921] rounded-lg h-2"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-mono text-slate-300 mb-1.5">
                <span>Active Target Compute Staging Time:</span>
                <span className="font-bold text-cyan-400">{computeHours} hours / month</span>
              </div>
              <input 
                type="range" 
                min="1" 
                max="120" 
                value={computeHours} 
                onChange={(e) => setComputeHours(Number(e.target.value))}
                className="w-full accent-cyan-400 bg-[#131921] rounded-lg h-2"
              />
            </div>
          </div>

          {/* Breakdown Box */}
          <div className="bg-[#131921] border border-[#2d3b4e] rounded-lg p-4 space-y-2.5 text-xs font-mono">
            <div className="flex justify-between text-slate-300">
              <span>Subscription Fee:</span>
              <span className="text-emerald-400 font-bold">$0.00 (Zero Subscription)</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>EC2 Compute Incurred (AWS):</span>
              <span className="text-white">${awsComputeCost}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Aurora Replica Sync Incurred (AWS):</span>
              <span className="text-white">${auroraSyncCost}</span>
            </div>
            <div className="pt-2 border-t border-[#2d3b4e] flex justify-between text-sm">
              <span className="font-bold text-white">Total Expected Cost:</span>
              <span className="font-bold text-[#ff9900]">${totalDirectCost} / month</span>
            </div>
          </div>

        </div>
      </div>

    </div>
  );
}
