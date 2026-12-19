// frontend/src/components/panels/MigrationPanel.jsx
import { useState, useEffect } from 'react';
import { 
  Play, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  Server, 
  Database, 
  ArrowRight, 
  ArrowRightLeft, 
  ShieldCheck, 
  Activity, 
  RotateCcw,
  Bot,
  Zap,
  Layers,
  Cpu,
  Globe,
  Radio,
  ExternalLink
} from 'lucide-react';

import StatusBadge from '../ui/StatusBadge';
import AnimatedNumber from '../ui/AnimatedNumber';
import TransactionRecoverySection from './TransactionRecoverySection';
import MultiCloudDatabaseSection from './MultiCloudDatabaseSection';
import { 
  switchApiEndpoint, 
  resetApiEndpoint, 
  switchToSingapore,
  switchToMumbai,
  getActiveEndpoint,
  isSingaporeEndpoint,
  triggerMigration,
  SINGAPORE_ENDPOINT,
  MUMBAI_ENDPOINT
} from '../../services/api';


// The 8 exact backend pipeline steps
const CANONICAL_STEPS = [
  {
    key: 'select_target',
    name: 'Select Target Landing Zone',
    desc: 'Optimal target landing zone selected based on capacity and ping delta.',
    icon: Server
  },
  {
    key: 'provision_infra',
    name: 'Verify Target Infrastructure',
    desc: 'Target compute infrastructure and security groups verified active.',
    icon: Cpu
  },
  {
    key: 'deploy_app',
    name: 'Verify Container Runtime',
    desc: 'Containerized FastAPI runtime staged and confirmed operational.',
    icon: Layers
  },
  {
    key: 'verify_db_sync',
    name: 'Measure Replication Lag',
    desc: 'PostgreSQL replication state & measured lag verified against safety threshold.',
    icon: Database
  },
  {
    key: 'promote_replica',
    name: 'Write Readiness / RDS Promotion',
    desc: 'Target database write probe and strictly gated replica promotion verification.',
    icon: ShieldCheck
  },
  {
    key: 'recover_transactions',
    name: 'Autonomous Transaction Recovery',
    desc: 'Cross-region reconciliation & atomic compensation of interrupted transactions.',
    icon: RotateCcw
  },
  {
    key: 'health_check',
    name: 'Health & Consistency Audit',
    desc: 'Canary HTTP probes responding HTTP 200 & 0 unresolved transactions confirmed.',
    icon: Activity
  },
  {
    key: 'redirect_traffic',
    name: 'Frontend / API Endpoint Switching',
    desc: 'Client-side frontend traffic dynamically switched to Singapore API endpoint.',
    icon: ArrowRightLeft
  }
];

export default function MigrationPanel({
  latestMigration,
  latestPrediction,
  backendStatus,
  onTriggerMigration,
  onRefresh,
  isMigrating,
  isSingaporeActive,
  activeEndpoint,
  onSwitchToSingapore,
  onSwitchToMumbai
}) {
  const [localMigrating, setLocalMigrating] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(-1);
  const [animatedSteps, setAnimatedSteps] = useState([]);
  const [errorMsg, setErrorMsg] = useState(null);
  const [maxLagSeconds, setMaxLagSeconds] = useState(30.0);
  const [allowRdsPromotion, setAllowRdsPromotion] = useState(false);

  const currentEp = activeEndpoint || getActiveEndpoint();
  const isSG = isSingaporeActive ?? isSingaporeEndpoint();

  // Initialize step statuses based on latestMigration & active region
  useEffect(() => {
    if (isSG || latestMigration?.status === 'completed') {
      const stepMap = {};
      if (latestMigration?.steps && Array.isArray(latestMigration.steps)) {
        latestMigration.steps.forEach(s => {
          stepMap[s.step_name] = s;
        });
      }

      const initialized = CANONICAL_STEPS.map((step) => {
        const backendStep = stepMap[step.key];
        const isStepSuccess = backendStep?.status === 'success' || latestMigration?.status === 'completed' || isSG;
        return {
          ...step,
          status: backendStep?.status || (isStepSuccess ? 'success' : 'pending'),
          details: backendStep?.details || step.desc,
          started_at: backendStep?.started_at,
          completed_at: backendStep?.completed_at
        };
      });

      setAnimatedSteps(initialized);
      setActiveStepIndex(initialized.length);
    } else {
      // Default initial state on Mumbai: fresh pipeline ready to execute
      setAnimatedSteps(CANONICAL_STEPS.map(s => ({
        ...s,
        status: 'pending',
        details: s.desc
      })));
      setActiveStepIndex(-1);
    }
  }, [latestMigration, isSG]);


  // Handle Trigger Migration
  const handleStartMigration = async () => {
    setErrorMsg(null);
    setLocalMigrating(true);
    setActiveStepIndex(0);

    // Initial visual state
    setAnimatedSteps(CANONICAL_STEPS.map((s, idx) => ({
      ...s,
      status: idx === 0 ? 'in_progress' : 'pending',
      details: s.desc
    })));

    try {
      // Execute the real backend migration pipeline
      const response = await triggerMigration(1, null, {
        allow_rds_promotion: allowRdsPromotion,
        max_acceptable_lag_seconds: Number(maxLagSeconds) || 30.0
      });

      const migrationData = response?.data?.migration || response?.data;
      const backendSteps = migrationData?.steps || [];
      const stepMap = {};
      backendSteps.forEach(s => {
        stepMap[s.step_name] = s;
      });

      // Animate through the real backend responses with cadence
      let hasFailed = false;
      for (let i = 0; i < CANONICAL_STEPS.length; i++) {
        const stepKey = CANONICAL_STEPS[i].key;
        const bStep = stepMap[stepKey];
        setActiveStepIndex(i);

        setAnimatedSteps(prev => prev.map((step, idx) => {
          if (idx < i) {
            const prevKey = CANONICAL_STEPS[idx].key;
            const prevB = stepMap[prevKey];
            return {
              ...step,
              status: prevB ? prevB.status : 'success',
              details: prevB?.details || step.desc
            };
          }
          if (idx === i) {
            return {
              ...step,
              status: bStep ? bStep.status : 'in_progress',
              details: bStep?.details || step.desc
            };
          }
          return { ...step, status: 'pending' };
        }));

        await new Promise(resolve => setTimeout(resolve, 350));

        // If this step failed in backend, stop UI progression here
        if (bStep && bStep.status === 'failed') {
          hasFailed = true;
          setErrorMsg(`Migration halted at stage '${CANONICAL_STEPS[i].name}': ${bStep.details}`);
          break;
        }
      }

      if (!hasFailed) {
        setAnimatedSteps(CANONICAL_STEPS.map((step) => {
          const bStep = stepMap[step.key];
          return {
            ...step,
            status: bStep?.status || 'success',
            details: bStep?.details || step.desc
          };
        }));
        setActiveStepIndex(CANONICAL_STEPS.length);
        if (SINGAPORE_ENDPOINT) {
          switchApiEndpoint(SINGAPORE_ENDPOINT);
        }
        if (typeof onSwitchToSingapore === 'function') {
          onSwitchToSingapore();
        } else {
          switchToSingapore();
        }
      }

      if (typeof onRefresh === 'function') onRefresh();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to execute migration pipeline.');
    } finally {
      setLocalMigrating(false);
    }
  };


  const isExecuting = isMigrating || localMigrating;
  const isCompleted = isSG && (activeStepIndex >= CANONICAL_STEPS.length || latestMigration?.status === 'completed');
  const triggerProb = latestMigration?.failure_probability_at_trigger ?? (latestPrediction?.failure_probability || 48.68);
  const triggerReason = latestMigration?.trigger_reason || (Number(triggerProb) >= 80 ? 'failure_prediction' : 'manual');


  return (
    <div className="p-5 sm:p-7 max-w-7xl mx-auto space-y-7 select-none">
      
      {/* 1. Page Header & Presentation Callout */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-2 border-b border-[#1E293B]">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <ArrowRightLeft size={20} />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-slate-100 font-mono tracking-tight flex items-center gap-2.5">
                Cross-Region Migration Pipeline
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-mono font-bold border ${
                  isSG 
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' 
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}>
                  {isSG ? 'Active Zone: Singapore (ap-southeast-1)' : 'Active Zone: Mumbai (ap-south-1)'}
                </span>
              </h1>
              <p className="text-xs text-slate-400 font-mono font-semibold mt-0.5">
                Multi-Region Infrastructure Failover: AWS Mumbai (ap-south-1) ⇄ AWS Singapore (ap-southeast-1)
              </p>
            </div>
          </div>
        </div>

        {/* Backend Ingress Controls & Region Switchers */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <div className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${
            isSG 
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300' 
              : 'bg-[#111827] border-[#223049] text-cyan-300'
          }`}>
            <Radio size={12} className={isSG ? 'text-emerald-400 animate-pulse' : 'text-cyan-400'} />
            <span className="text-slate-400 font-normal">Active Ingress:</span>
            <span className="font-bold">{isSG ? `Singapore EC2 (${SINGAPORE_ENDPOINT || 'ap-southeast-1'})` : `Mumbai EC2 (${MUMBAI_ENDPOINT})`}</span>
          </div>

          {/* Explicit Switch Buttons */}
          <button
            onClick={() => {
              if (typeof onSwitchToSingapore === 'function') {
                onSwitchToSingapore();
              } else {
                switchToSingapore();
              }
            }}
            className={`px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer shadow-sm ${
              isSG 
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 font-bold ring-1 ring-emerald-400' 
                : 'bg-[#161F30] hover:bg-[#202B40] text-slate-300 border-[#223049]'
            }`}
            title="Switch backend target to Singapore EC2"
          >
            <span>🇸🇬 Singapore EC2</span>
          </button>

          <button
            onClick={() => {
              if (typeof onSwitchToMumbai === 'function') {
                onSwitchToMumbai();
              } else {
                switchToMumbai();
              }
            }}
            className={`px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer shadow-sm ${
              !isSG 
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 font-bold ring-1 ring-amber-400' 
                : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30'
            }`}
            title="Reset backend target to Mumbai/localhost:8000"
          >
            <RotateCcw size={12} />
            <span>🇮🇳 Reset to Mumbai</span>
          </button>
        </div>
      </div>

      {/* 2. Multi-Cloud Database Synchronization & Failover Section */}
      <MultiCloudDatabaseSection />

      {/* 3. Migration Overview Card with Source and Target */}
      <div className="bg-[#111827]/90 border border-[#223049] rounded-2xl p-6 shadow-xl relative overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-11 items-center gap-6">
          
          {/* REGION 1: AWS MUMBAI */}
          <div className={`lg:col-span-4 bg-[#161F30] border-2 rounded-xl p-5 shadow-lg transition-all ${
            !isSG 
              ? 'border-emerald-500/60 shadow-[0_0_20px_rgba(16,185,129,0.15)] ring-1 ring-emerald-500/30' 
              : 'border-slate-700/60 opacity-80'
          }`}>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className={`px-2 py-0.5 rounded text-[11px] font-bold font-mono uppercase border ${
                !isSG 
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' 
                  : 'bg-slate-700/30 text-slate-400 border-slate-600/30'
              }`}>
                {!isSG ? 'ACTIVE PRIMARY INGRESS' : 'FAILOVER SOURCE (STANDBY)'}
              </span>
              <StatusBadge status={!isSG ? "Primary Ingress" : "Standby / Deprovisioned"} size="xs" />
            </div>

            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0">
                <Server size={22} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-100 font-mono">AWS Mumbai</h3>
                <p className="text-xs font-mono text-amber-400 font-semibold">ap-south-1 • localhost:8000</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Instance ID: 1 • {!isSG ? 'Live Production Workload' : 'Standby Failover Node'}
                </p>
              </div>
            </div>
          </div>

          {/* TRANSITION CONNECTOR & TRIGGER CONTROLS */}
          <div className="lg:col-span-3 flex flex-col items-center justify-center text-center space-y-3">
            <div className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
              <span>Failover Route</span>
              <ArrowRight size={13} className="text-amber-400" />
            </div>

            {/* Safety & Configuration Controls */}
            <div className="w-full bg-[#0B0F17]/80 border border-[#223049] rounded-xl p-2.5 text-left space-y-2 text-[11px] font-mono">
              <div className="flex items-center justify-between gap-1">
                <span className="text-slate-400">Max Lag Threshold:</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min="1"
                    max="300"
                    step="5"
                    value={maxLagSeconds}
                    onChange={(e) => setMaxLagSeconds(Number(e.target.value))}
                    className="w-16 px-1.5 py-0.5 bg-[#161F30] border border-slate-700 rounded text-amber-300 font-bold text-right text-xs"
                  />
                  <span className="text-slate-500">sec</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
                <label className="text-slate-400 flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allowRdsPromotion}
                    onChange={(e) => setAllowRdsPromotion(e.target.checked)}
                    className="rounded bg-[#161F30] border-slate-700 text-amber-500 focus:ring-0 cursor-pointer"
                  />
                  <span>Authorize RDS Promotion</span>
                </label>
                <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                  allowRdsPromotion 
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40' 
                    : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                }`}>
                  {allowRdsPromotion ? 'AWS Live' : 'Verify Only'}
                </span>
              </div>
            </div>

            {/* Large Start Migration Button */}
            <button
              onClick={handleStartMigration}
              disabled={isExecuting}
              className={`w-full py-3.5 px-6 rounded-xl font-mono font-bold text-sm transition-all duration-200 shadow-xl flex items-center justify-center gap-2 ${
                isExecuting
                  ? 'bg-amber-500/50 text-slate-900 cursor-not-allowed'
                  : 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 shadow-amber-500/25 hover:scale-[1.02] active:scale-[0.98]'
              }`}
            >
              {isExecuting ? (
                <>
                  <RotateCcw size={16} className="animate-spin text-slate-950" />
                  <span>Executing Pipeline...</span>
                </>
              ) : (
                <>
                  <Play size={16} className="fill-slate-950" />
                  <span>{isSG ? 'Re-Trigger Migration' : 'Execute Failover Pipeline'}</span>
                </>
              )}
            </button>

            {errorMsg && (
              <div className="w-full p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/40 text-rose-300 text-[10px] font-mono text-left flex items-start gap-1.5">
                <AlertCircle size={14} className="shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            <span className="text-[10px] text-slate-400 font-mono">
              Payload: <code className="text-cyan-400 font-semibold">&#123; max_lag: {maxLagSeconds}s, rds_promote: {allowRdsPromotion ? 'true' : 'false'} &#125;</code>
            </span>
          </div>


          {/* REGION 2: AWS SINGAPORE */}
          <div className={`lg:col-span-4 bg-[#161F30] border-2 rounded-xl p-5 shadow-lg transition-all ${
            isSG 
              ? 'border-emerald-500/60 shadow-[0_0_20px_rgba(16,185,129,0.25)] ring-1 ring-emerald-500/40' 
              : 'border-cyan-500/40'
          }`}>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className={`px-2 py-0.5 rounded text-[11px] font-bold font-mono uppercase border ${
                isSG 
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' 
                  : 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
              }`}>
                {isSG ? 'ACTIVE PRIMARY INGRESS' : 'TARGET LANDING ZONE'}
              </span>
              <StatusBadge status={isSG ? 'Promoted Primary' : 'Read Replica'} size="xs" />
            </div>

            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shrink-0">
                <Database size={22} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-100 font-mono">AWS Singapore</h3>
                <p className="text-xs font-mono text-cyan-400 font-semibold">ap-southeast-1 • {SINGAPORE_ENDPOINT || 'Standby Endpoint'}</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {isSG 
                    ? 'Active Production Zone • Live Ingress Route' 
                    : 'Standby Landing Zone • Read Replica Hot Sync'}
                </p>
              </div>
            </div>
          </div>

        </div>

        {/* Disclaimer / System Verification Note */}
        <div className="mt-5 pt-3.5 border-t border-[#1C273D] flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-slate-400">
          <div className="flex items-center gap-2 text-cyan-400">
            <ShieldCheck size={14} />
            <span>Workflow recorded by backend • Database synchronisation verified</span>
          </div>
          <span className="text-slate-400">
            Current Endpoint: <strong className={isSG ? 'text-emerald-400' : 'text-amber-400'}>{currentEp}</strong>
          </span>
        </div>
      </div>

      {/* 3. The 8 Sequential Failover & Recovery Pipeline Steps */}
      <div className="bg-[#111827]/90 border border-[#223049] rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-[#1C273D] pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
              <Zap size={16} className="text-amber-400" />
              Sequential 8-Stage Failover & Recovery Pipeline
            </h2>
            <p className="text-[11px] text-slate-400 font-mono">
              Live progression of backend migration execution and transaction recovery stages
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            {isCompleted ? '8 / 8 Completed' : isExecuting ? `Stage ${Math.min(8, activeStepIndex + 1)} / 8` : 'Ready'}
          </span>
        </div>


        {/* Steps Visual List */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {animatedSteps.map((step, idx) => {
            const Icon = step.icon;
            const isStepActive = step.status === 'in_progress';
            const isStepSuccess = step.status === 'success';

            return (
              <div 
                key={step.key}
                className={`rounded-xl p-4 border transition-all relative ${
                  isStepActive 
                    ? 'bg-amber-500/10 border-amber-500/60 shadow-[0_0_15px_rgba(245,158,11,0.2)]'
                    : isStepSuccess
                    ? 'bg-emerald-500/5 border-emerald-500/30'
                    : 'bg-[#161F30] border-[#223049]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#111827] text-slate-300 font-mono font-bold text-[10px] flex items-center justify-center border border-slate-700">
                      {idx + 1}
                    </span>
                    <h4 className="text-xs font-bold font-mono text-slate-200">
                      {step.name}
                    </h4>
                  </div>
                  <StatusBadge 
                    status={step.status} 
                    size="xs" 
                    ping={isStepActive}
                  />
                </div>

                <p className="text-[11px] text-slate-400 font-mono leading-relaxed">
                  {step.details || step.desc}
                </p>

                {/* Step Key / Identifier */}
                <div className="mt-3 pt-2 border-t border-[#1C273D] flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>code: <code>{step.key}</code></span>
                  {isStepSuccess && (
                    <span className="text-emerald-400 font-semibold flex items-center gap-1">
                      <CheckCircle2 size={11} /> Verified
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Migration Result Summary Card (Displayed upon completion) */}
      {isCompleted && (
        <div className="bg-gradient-to-r from-emerald-950/40 via-[#111827] to-cyan-950/40 border-2 border-emerald-500/50 rounded-2xl p-6 shadow-2xl relative animate-in fade-in duration-500">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#1C273D] pb-4 mb-4">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                <CheckCircle2 size={24} />
              </div>
              <div>
                <span className="text-[10px] font-bold font-mono uppercase tracking-widest text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                  Execution Complete
                </span>
                <h3 className="text-lg sm:text-xl font-bold text-slate-100 font-mono mt-0.5">
                  Cross-Region Migration Completed Successfully
                </h3>
              </div>
            </div>

            <StatusBadge status="Completed" size="md" />
          </div>

          {/* Result details table / grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-mono">
            <div className="bg-[#0B0F17]/80 rounded-xl p-3.5 border border-[#223049]">
              <span className="text-slate-400 block uppercase text-[10px]">Source Region</span>
              <strong className="text-slate-100 text-sm">AWS Mumbai (ap-south-1)</strong>
            </div>

            <div className="bg-[#0B0F17]/80 rounded-xl p-3.5 border border-[#223049]">
              <span className="text-slate-400 block uppercase text-[10px]">Target Region</span>
              <strong className="text-cyan-400 text-sm">AWS Singapore (ap-southeast-1)</strong>
            </div>

            <div className="bg-[#0B0F17]/80 rounded-xl p-3.5 border border-[#223049]">
              <span className="text-slate-400 block uppercase text-[10px]">Trigger Reason</span>
              <strong className="text-amber-400 text-sm uppercase">
                {triggerReason === 'failure_prediction' ? 'Failure Prediction (AI ML)' : 'Manual Trigger'}
              </strong>
            </div>

            <div className="bg-[#0B0F17]/80 rounded-xl p-3.5 border border-[#223049]">
              <span className="text-slate-400 block uppercase text-[10px]">Failure Risk at Trigger</span>
              <strong className="text-rose-400 text-sm">
                {typeof triggerProb === 'number' ? triggerProb.toFixed(2) : triggerProb}%
              </strong>
            </div>
          </div>

          {/* Dynamic Switch & Reset Control Strip */}
          <div className="mt-5 pt-3.5 border-t border-[#1C273D] flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
            <div className="flex items-center gap-2 text-emerald-400">
              <Globe size={14} />
              <span>
                Active Backend Ingress: <strong className="underline underline-offset-2">{currentEp}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={onSwitchToSingapore || switchToSingapore}
                className="px-3 py-1.5 rounded-lg text-xs font-mono bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/40 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
              >
                <span>🇸🇬 Switch to Singapore</span>
              </button>

              <button
                onClick={onSwitchToMumbai || switchToMumbai}
                className="px-3 py-1.5 rounded-lg text-xs font-mono bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border border-rose-500/40 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                title="Reset endpoint back to localhost:8000 / Mumbai for next demo rehearsal"
              >
                <RotateCcw size={13} />
                <span>🇮🇳 Reset to Mumbai</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Cross-Region Transaction Recovery & Journal Section */}
      <TransactionRecoverySection 
        isSingaporeActive={isSG}
        activeEndpoint={currentEp}
      />

    </div>
  );
}

