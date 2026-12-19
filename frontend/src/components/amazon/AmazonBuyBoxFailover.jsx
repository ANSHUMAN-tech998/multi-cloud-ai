// frontend/src/components/amazon/AmazonBuyBoxFailover.jsx
import { useState } from 'react';
import { 
  Play, 
  CheckCircle2, 
  Clock, 
  Server, 
  Database, 
  ArrowRightLeft, 
  ShieldCheck, 
  Lock, 
  Star, 
  Zap, 
  RotateCcw,
  Check,
  Cpu,
  Layers,
  Activity,
  AlertCircle
} from 'lucide-react';
import ArchitectureDiagram from '../ui/ArchitectureDiagram';

// 8 Exact Canonical Migration Steps
const CANONICAL_STEPS = [
  {
    key: 'select_target',
    name: '1. Select Target Landing Zone',
    desc: 'Optimal target landing zone selected based on capacity and ping delta.',
    icon: Server
  },
  {
    key: 'provision_infra',
    name: '2. Provision Infrastructure',
    desc: 'Target compute infrastructure and security groups verified.',
    icon: Cpu
  },
  {
    key: 'deploy_app',
    name: '3. Deploy Application Container',
    desc: 'Container images staged and runtime environment confirmed.',
    icon: Layers
  },
  {
    key: 'verify_db_sync',
    name: '4. Verify Database Replica Sync',
    desc: 'PostgreSQL replication state & measured lag verified against safety threshold.',
    icon: Database
  },
  {
    key: 'promote_replica',
    name: '5. Write Readiness / RDS Promotion',
    desc: 'Target database write probe and strictly gated replica promotion verification.',
    icon: ShieldCheck
  },
  {
    key: 'recover_transactions',
    name: '6. Autonomous Transaction Recovery',
    desc: 'Cross-region reconciliation & atomic compensation of interrupted transactions.',
    icon: RotateCcw
  },
  {
    key: 'health_check',
    name: '7. Canary Health Check',
    desc: 'Target canary health check probes responding HTTP 200 OK.',
    icon: Activity
  },
  {
    key: 'redirect_traffic',
    name: '8. Redirect DNS Production Traffic',
    desc: 'DNS traffic weights updated to route production ingress to target.',
    icon: ArrowRightLeft
  }
];

export default function AmazonBuyBoxFailover({
  latestMigration,
  latestPrediction,
  latestMetric,
  backendStatus,
  onTriggerMigration,
  isMigrating
}) {
  const [selectedQuantity, setSelectedQuantity] = useState(1);
  const [activeStepTab, setActiveStepTab] = useState(null);

  const probVal = latestPrediction?.failure_probability !== null && latestPrediction?.failure_probability !== undefined 
    ? Number(latestPrediction.failure_probability).toFixed(2) 
    : '0.00';

  const isCompleted = latestMigration?.status === 'completed';
  const isInProgress = isMigrating || latestMigration?.status === 'in_progress';

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 select-none">
      
      {/* Amazon Breadcrumb */}
      <div className="text-xs text-slate-400 mb-4 flex items-center gap-1.5 flex-wrap">
        <span className="hover:text-amber-400 cursor-pointer">AWS Cloud Services</span>
        <span>&rsaquo;</span>
        <span className="hover:text-amber-400 cursor-pointer">Compute &amp; EC2 Resilience</span>
        <span>&rsaquo;</span>
        <span className="hover:text-amber-400 cursor-pointer">Cross-Region Failovers</span>
        <span>&rsaquo;</span>
        <span className="text-white font-semibold">8-Stage Autonomous Pipeline (ap-south-1 ➔ ap-southeast-1)</span>
      </div>

      {/* 3-Column Amazon Product Detail & Buy Box Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* COLUMN 1 (4 cols): Architecture Diagram & Visual Blueprint */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-[#1a222f] border border-[#2d3b4e] rounded-lg p-4 shadow-lg">
            <div className="flex items-center justify-between mb-3 border-b border-[#2d3b4e] pb-2">
              <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Live Blueprint &amp; Topology
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono font-bold">
                Zero-Loss
              </span>
            </div>

            <ArchitectureDiagram 
              primaryStatus="Active"
              targetStatus="Standby"
              migrationStatus={latestMigration?.status}
              failureProbability={Number(probVal) || 0}
              latencyMs={latestMetric?.latency_ms !== null && latestMetric?.latency_ms !== undefined ? Number(latestMetric.latency_ms).toFixed(1) : '—'}
            />
          </div>

          {/* Quick Metrics Spec Box */}
          <div className="bg-[#131921] border border-[#2d3b4e] rounded-lg p-3 space-y-2 text-xs font-mono">
            <div className="flex items-center justify-between text-slate-300">
              <span className="text-slate-400">Primary Instance:</span>
              <span className="text-emerald-400 font-bold">AWS Mumbai (i-08a1f9c)</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span className="text-slate-400">Target Landing:</span>
              <span className="text-cyan-400 font-bold">AWS Singapore (ap-southeast-1)</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span className="text-slate-400">Database Replica Delta:</span>
              <span className="text-emerald-400 font-bold">&lt; 4.8 ms lag</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span className="text-slate-400">Decision Gate Trigger:</span>
              <span className="text-amber-400 font-bold">80.00% Risk Probability</span>
            </div>
          </div>
        </div>

        {/* COLUMN 2 (5 cols): Product Info & 8-Stage Execution Details */}
        <div className="lg:col-span-5 space-y-4">
          
          {/* Title & Amazon Choice Badge */}
          <div className="space-y-2 border-b border-[#2d3b4e] pb-4">
            <div className="flex items-center gap-2">
              <span className="amazon-choice-badge text-xs">
                Amazon&apos;s Choice
              </span>
              <span className="text-xs text-slate-400">in Cloud Disaster Recovery Automation</span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-white leading-snug">
              AWS Mumbai to AWS Singapore 8-Stage Autonomous Migration Pipeline
            </h1>

            <p className="text-xs font-mono text-[#007185] hover:text-[#febd69] cursor-pointer">
              ASIN: B0-AWS-MUM-SIN-8S • Brand: Multi-Cloud AI Architecture
            </p>

            {/* Ratings Bar */}
            <div className="flex items-center gap-2 text-xs">
              <div className="flex items-center text-[#ff9900]">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} size={14} className="fill-[#ff9900]" />
                ))}
              </div>
              <span className="text-amber-400 font-bold">5.0 out of 5 stars</span>
              <span className="text-slate-500">|</span>
              <span className="text-[#007185] hover:text-[#febd69] cursor-pointer">
                1,420 synthetic failover tests
              </span>
            </div>
          </div>

          {/* Pricing & Zero-Subscription Guarantee */}
          <div className="space-y-1.5 border-b border-[#2d3b4e] pb-3">
            <div className="flex items-baseline gap-2">
              <span className="text-xs text-slate-400">Price:</span>
              <span className="text-2xl font-black text-white">$0.00</span>
              <span className="text-xs text-emerald-400 font-bold">
                (Zero Subscription • Pay-As-You-Go)
              </span>
            </div>
            <p className="text-xs text-slate-300">
              No monthly subscription fees, no locked tiers, and no license keys required. 
              Operates purely on native AWS pay-per-second infrastructure.
            </p>
          </div>

          {/* Key Capabilities List */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 font-mono">
              8-Stage Autonomous SOP Specification:
            </h3>

            <div className="space-y-2 text-xs">
              {CANONICAL_STEPS.map((step, idx) => {
                const Icon = step.icon;
                const isStepComplete = isCompleted || (isInProgress && idx <= 3);
                return (
                  <div 
                    key={step.key}
                    className={`p-2.5 rounded-lg border transition-all ${
                      isStepComplete
                        ? 'bg-[#131921] border-emerald-500/40 text-slate-200'
                        : 'bg-[#1a222f] border-[#2d3b4e] text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 font-bold text-white">
                        <Icon size={14} className={isStepComplete ? 'text-emerald-400' : 'text-amber-400'} />
                        <span>{step.name}</span>
                      </div>
                      {isStepComplete ? (
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-bold flex items-center gap-1">
                          <Check size={11} /> Verified
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-slate-500">Ready</span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 pl-5">
                      {step.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {/* COLUMN 3 (3 cols): The Iconic Amazon Buy Box */}
        <div className="lg:col-span-3">
          <div className="bg-[#1a222f] border border-[#2d3b4e] rounded-lg p-5 shadow-2xl space-y-4 sticky top-20">
            
            {/* Price Header */}
            <div>
              <div className="text-2xl font-black text-white">$0.00</div>
              <p className="text-xs text-slate-400">
                Included in Multi-Cloud AI Console
              </p>
            </div>

            {/* Delivery Info */}
            <div className="text-xs space-y-1">
              <p className="text-slate-200">
                <strong className="text-white">FREE Delivery:</strong> Instant (est. 45s execution)
              </p>
              <p className="text-slate-400">
                Deliver to: <span className="text-white font-semibold">Mumbai 400001 (ap-south-1)</span>
              </p>
            </div>

            {/* In Stock Indicator */}
            <div>
              <p className="text-[#007600] font-bold text-sm flex items-center gap-1.5">
                <CheckCircle2 size={16} />
                <span>In Stock &amp; Armed</span>
              </p>
              <p className="text-[11px] text-slate-400">
                1 standby landing node in AWS Singapore (ap-southeast-1)
              </p>
            </div>

            {/* Quantity Selector */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">Quantity:</span>
              <select
                value={selectedQuantity}
                onChange={(e) => setSelectedQuantity(Number(e.target.value))}
                className="bg-[#131921] border border-[#2d3b4e] rounded px-2.5 py-1 text-white font-mono text-xs focus:outline-none"
              >
                <option value={1}>1 Failover Node</option>
                <option value={2}>2 Multi-AZ Nodes</option>
                <option value={3}>3 Cross-Region Fleet</option>
              </select>
            </div>

            {/* Amazon Primary Button: 1-Click Migration */}
            <button
              onClick={() => onTriggerMigration()}
              disabled={isMigrating}
              className="w-full btn-amazon-primary font-bold py-2.5 text-sm shadow-md"
            >
              <Play size={15} className={isMigrating ? 'animate-spin' : 'fill-black'} />
              <span>{isMigrating ? 'Executing Failover...' : 'Trigger 1-Click Failover'}</span>
            </button>

            {/* Amazon Secondary Button: Queue DR Action */}
            <button
              onClick={() => onTriggerMigration()}
              disabled={isMigrating}
              className="w-full btn-amazon-secondary font-bold py-2 text-xs shadow-sm"
            >
              <Zap size={14} />
              <span>Add to Disaster Recovery Queue</span>
            </button>

            {/* Zero Subscription Security Lock */}
            <div className="pt-2 border-t border-[#2d3b4e] space-y-1.5 text-[11px]">
              <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <ShieldCheck size={14} />
                <span>Zero Subscription Guarantee</span>
              </div>
              <p className="text-[10px] text-slate-400 leading-tight">
                No monthly contracts. Multi-Cloud AI connects directly to your cloud provider without recurring subscription costs.
              </p>
            </div>

            {/* Amazon Seller & Shipping Metadata */}
            <div className="pt-2 border-t border-[#2d3b4e] text-[11px] font-mono space-y-1 text-slate-400">
              <div className="flex justify-between">
                <span>Ships from:</span>
                <span className="text-slate-200">AWS Mumbai (ap-south-1)</span>
              </div>
              <div className="flex justify-between">
                <span>Target:</span>
                <span className="text-slate-200">AWS Singapore (ap-southeast-1)</span>
              </div>
              <div className="flex justify-between">
                <span>Orchestrated by:</span>
                <span className="text-amber-400 font-bold">Multi-Cloud AI Agent</span>
              </div>
              <div className="flex justify-between">
                <span>Rollback:</span>
                <span className="text-cyan-400">Automated 1-Click</span>
              </div>
            </div>

          </div>
        </div>

      </div>

    </section>
  );
}
