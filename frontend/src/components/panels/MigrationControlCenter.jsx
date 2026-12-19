import { useState, useEffect } from 'react';
import { 
  Play, 
  CheckCircle2, 
  Hourglass, 
  RefreshCw, 
  Cloud, 
  ChevronRight, 
  ShieldCheck, 
  Server, 
  AlertTriangle, 
  Database,
  Bot,
  ArrowRight,
  RotateCcw
} from 'lucide-react';
import AnimatedNumber from '../ui/AnimatedNumber';
import InfoTooltip from '../ui/InfoTooltip';

const PIPELINE_STEPS = [
  { id: 1, label: 'Select Target', desc: 'Determining optimal landing zone based on cost, latency & SLO headroom' },
  { id: 2, label: 'Provision Infrastructure', desc: 'Terraform provisioning target cloud infrastructure & network VPC' },
  { id: 3, label: 'Deploy Application', desc: 'Deploying Kubernetes manifests & Docker container workloads' },
  { id: 4, label: 'Verify DB Sync', desc: 'Validating cross-cloud database consistency & replication delta' },
  { id: 5, label: 'Health Check', desc: 'Validating live SLO canary endpoints and health probes on target' },
  { id: 6, label: 'Redirect Traffic', desc: 'Updating DNS weight configurations to transition incoming live traffic' }
];

export default function MigrationControlCenter({ data, onTriggerMigration }) {
  const { migration, currentCloud, clouds, predictions } = data;
  const { isMigrating, sourceCloud, targetCloud, elapsedTime, progress } = migration;

  // Auto-set source to current active cloud
  const [srcSelect, setSrcSelect] = useState(currentCloud);
  const [tgtSelect, setTgtSelect] = useState(currentCloud === 'AWS' ? 'Azure' : 'AWS');

  // Autonomous Migration Auto-Trigger State
  const isMigrateRecommended = !!predictions?.[currentCloud]?.migrateRecommended;
  const [autoCountdown, setAutoCountdown] = useState(null);
  const [isOverridden, setIsOverridden] = useState(false);

  // Keep source & target sync when currentCloud changes
  useEffect(() => {
    setSrcSelect(currentCloud);
    if (currentCloud === 'AWS') setTgtSelect('Azure');
    else if (currentCloud === 'Azure') setTgtSelect('GCP');
    else setTgtSelect('AWS');
  }, [currentCloud]);

  const activeSource = clouds[isMigrating ? sourceCloud : srcSelect] || { workloads: 24, healthScore: 94, status: 'Healthy' };
  const activeTarget = clouds[isMigrating ? targetCloud : tgtSelect] || { workloads: 16, capacity: 45, healthScore: 98, status: 'Healthy' };

  // Preflight validation checks
  const targetHasCapacity = (activeSource.workloads + activeTarget.workloads) <= (activeTarget.capacity || 45);
  const targetIsHealthy = activeTarget.status === 'Healthy';
  const canMigrate = !isMigrating && targetHasCapacity && targetIsHealthy;

  // Auto-trigger countdown logic: When failure is predicted & migrateRecommended is true
  useEffect(() => {
    if (isMigrateRecommended && !isMigrating && canMigrate && !isOverridden) {
      if (autoCountdown === null) {
        setAutoCountdown(5);
      }
    } else if (!isMigrateRecommended || isMigrating) {
      if (autoCountdown !== null) {
        setAutoCountdown(null);
      }
      if (!isMigrating && !isMigrateRecommended) {
        setIsOverridden(false);
      }
    }
  }, [isMigrateRecommended, isMigrating, canMigrate, isOverridden, autoCountdown]);

  // Timer countdown decrement
  useEffect(() => {
    if (autoCountdown === null || isOverridden || isMigrating) return;
    
    if (autoCountdown <= 0) {
      setAutoCountdown(null);
      onTriggerMigration(srcSelect, tgtSelect);
      return;
    }

    const timer = setTimeout(() => {
      setAutoCountdown(prev => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearTimeout(timer);
  }, [autoCountdown, isOverridden, isMigrating, srcSelect, tgtSelect, onTriggerMigration]);

  const handleCancelAutoTrigger = () => {
    setIsOverridden(true);
    setAutoCountdown(null);
  };

  const handleResumeAutoTrigger = () => {
    setIsOverridden(false);
    setAutoCountdown(5);
  };

  const handleExecuteNow = () => {
    setAutoCountdown(null);
    onTriggerMigration(srcSelect, tgtSelect);
  };

  const handleManualStartMigration = () => {
    setAutoCountdown(null);
    onTriggerMigration(srcSelect, tgtSelect);
  };

  // 6-step progress calculation (10.5s duration / 6 steps = 1.75s per step)
  const activeStep = isMigrating 
    ? Math.min(6, Math.floor(elapsedTime / 1.75) + 1) 
    : (progress === 100 ? 6 : 0);

  const displayProgress = isMigrating 
    ? Math.min(100, Math.round((elapsedTime / 10.5) * 100)) 
    : (progress === 100 ? 100 : 0);

  const getStepStatusClass = (stepId) => {
    if (!isMigrating) {
      if (displayProgress === 100) {
        return 'text-emerald-800 border-emerald-200 bg-emerald-50/50 shadow-xs';
      }
      return 'text-slate-600 border-[#E4E0F5] bg-slate-50/50';
    }
    if (stepId < activeStep) return 'text-emerald-800 border-emerald-200 bg-emerald-50/60 shadow-xs';
    if (stepId === activeStep) return 'text-purple-800 border-purple-300 bg-purple-50/70 shadow-xs';
    return 'text-slate-400 border-slate-200 bg-slate-50/40';
  };

  const getStepIcon = (stepId) => {
    if (!isMigrating) {
      if (displayProgress === 100) return <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />;
      return <div className="h-2 w-2 rounded-full bg-slate-300"></div>;
    }
    if (stepId < activeStep) return <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />;
    if (stepId === activeStep) return <RefreshCw size={16} className="text-purple-600 animate-spin shrink-0" />;
    return <div className="h-2 w-2 rounded-full bg-slate-300"></div>;
  };

  const getCloudIconColor = (name) => {
    switch (name) {
      case 'AWS': return 'text-orange-700 border-orange-200 bg-orange-50';
      case 'Azure': return 'text-blue-700 border-blue-200 bg-blue-50';
      case 'GCP': return 'text-rose-700 border-rose-200 bg-rose-50';
      default: return 'text-slate-700 border-slate-200 bg-slate-50';
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 select-none w-full">
      
      {/* Autonomous Migration Auto-Trigger Banner (when countdown is active) */}
      {autoCountdown !== null && (
        <div className="bg-purple-50 border-2 border-purple-400 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-[0_6px_20px_rgba(147,51,234,0.15)] animate-pulse-slow">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-purple-600 text-white shrink-0 shadow-md">
              <Bot size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-purple-700 bg-purple-100 px-2 py-0.5 rounded">
                  Autonomous Failover Protocol
                </span>
                <span className="text-xs font-mono font-bold text-purple-900">
                  Trigger in {autoCountdown}s
                </span>
              </div>
              <p className="text-sm font-semibold text-slate-900 mt-1">
                AI predicted failure threshold breach on <span className="font-bold text-purple-800">{srcSelect}</span>. Initiating automated failover to <span className="font-bold text-purple-800">{tgtSelect}</span> in {autoCountdown}s...
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 self-end sm:self-center shrink-0">
            <button
              onClick={handleCancelAutoTrigger}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-semibold shadow-xs transition-all duration-150"
            >
              Cancel / Override
            </button>
            <button
              onClick={handleExecuteNow}
              className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all duration-150"
            >
              <span>Execute Now</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Manual Override Active Notice */}
      {isOverridden && !isMigrating && isMigrateRecommended && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex items-center justify-between text-xs shadow-xs">
          <div className="flex items-center gap-2.5 text-amber-800">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span className="font-semibold">
              Autonomous failover was paused by manual operator override. AI recommends immediate migration from {srcSelect} to {tgtSelect}.
            </span>
          </div>
          <button
            onClick={handleResumeAutoTrigger}
            className="px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1 shrink-0 shadow-xs transition-colors"
          >
            <RotateCcw size={12} />
            <span>Resume Auto-Trigger</span>
          </button>
        </div>
      )}

      {/* 1. Flow Diagram Panel */}
      <div className="bg-white border border-[#E4E0F5] rounded-xl p-6 relative overflow-hidden flex flex-col justify-between min-h-[230px] shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200">
        <div className="flex justify-between items-center z-10">
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-wide">
              Terraform + Kubernetes Migration Pipeline
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Autonomous container and state synchronization failover with zero-downtime routing.
            </p>
          </div>
          {isMigrating ? (
            <span className="text-xs font-bold text-purple-700 bg-purple-50 border border-purple-200 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-xs">
              <RefreshCw size={12} className="animate-spin text-purple-600" />
              <span>ACTIVE WORKLOAD CUTOVER</span>
            </span>
          ) : (
            <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-3 py-1 rounded-full border border-[#E4E0F5]">
              STANDBY READY
            </span>
          )}
        </div>

        {/* Visual Diagram */}
        <div className="my-7 flex items-center justify-center space-x-8 sm:space-x-14 z-10">
          {/* Source node */}
          <div className={`p-4.5 border rounded-xl flex flex-col items-center w-36 transition-all shadow-xs ${getCloudIconColor(isMigrating ? sourceCloud : srcSelect)}`}>
            <Cloud size={28} />
            <span className="text-sm font-bold mt-2 uppercase tracking-wider">{isMigrating ? sourceCloud : srcSelect}</span>
            <span className="text-xs opacity-75 font-mono">
              <AnimatedNumber value={activeSource.workloads} suffix=" VMs Active" />
            </span>
          </div>

          {/* Dotted Connection with Animated Flow Dot */}
          <div className="flex-1 max-w-[240px] h-8 flex flex-col justify-center relative">
            <div className="w-full border-t-2 border-dashed border-slate-300"></div>
            {isMigrating && (
              <div 
                className="absolute h-4 w-4 rounded-full bg-purple-600 shadow-[0_0_10px_rgba(147,51,234,0.6)]"
                style={{
                  left: `${displayProgress}%`,
                  transform: 'translateY(-50%)',
                  top: '50%',
                  transition: 'left 0.1s linear'
                }}
              />
            )}
            <ChevronRight className={`mx-auto text-slate-400 ${isMigrating ? 'text-purple-600' : ''}`} size={18} />
          </div>

          {/* Target node */}
          <div className={`p-4.5 border rounded-xl flex flex-col items-center w-36 transition-all shadow-xs ${getCloudIconColor(isMigrating ? targetCloud : tgtSelect)}`}>
            <Cloud size={28} />
            <span className="text-sm font-bold mt-2 uppercase tracking-wider">{isMigrating ? targetCloud : tgtSelect}</span>
            <span className="text-xs opacity-75 font-mono">
              <AnimatedNumber value={activeTarget.workloads} suffix=" VMs Staged" />
            </span>
          </div>
        </div>

        {/* Status Text Bar */}
        <div className="flex justify-between items-center border-t border-slate-100 pt-4 text-xs z-10">
          <span className="text-slate-600 font-medium">
            {isMigrating 
              ? `Migrating workloads: ${sourceCloud} (${activeSource.workloads} VMs) → ${targetCloud} (${activeTarget.workloads} VMs)` 
              : `Standby: ${activeSource.workloads} active workloads ready for autonomous policy failover`}
          </span>
          {isMigrating && (
            <div className="flex items-center space-x-2 text-slate-600 font-mono text-xs">
              <Hourglass size={13} className="animate-spin text-purple-600" />
              <span>Elapsed: <span className="font-bold text-slate-900"><AnimatedNumber value={elapsedTime} decimals={1} suffix="s" /></span> (Budget: 10.5s)</span>
            </div>
          )}
        </div>
      </div>

      {/* 2. Controls & Step Tracker split (12 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Side: Launch Form */}
        <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 lg:col-span-4 flex flex-col justify-between shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200">
          <div>
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Server size={14} className="text-purple-600" />
              <span>Pre-Flight Validation & Controller</span>
            </h4>

            <div className="space-y-4">
              <div>
                <label className="text-xs text-slate-600 font-semibold block mb-1">Source Host Node (Locked)</label>
                <div className="w-full bg-slate-50 border border-[#E4E0F5] text-slate-800 text-xs rounded-lg p-2.5 font-bold flex items-center justify-between">
                  <span>{srcSelect} Node (Active Host)</span>
                  <span className="text-[11px] font-mono text-slate-500"><AnimatedNumber value={activeSource.workloads} suffix=" VMs" /></span>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-600 font-semibold block mb-1">Target Destination</label>
                <select
                  disabled={isMigrating}
                  value={tgtSelect}
                  onChange={(e) => setTgtSelect(e.target.value)}
                  className="w-full bg-slate-50 border border-[#E4E0F5] text-slate-800 text-xs rounded-lg p-2.5 outline-none focus:border-purple-500 font-semibold cursor-pointer transition-colors"
                >
                  {srcSelect !== 'AWS' && <option value="AWS">AWS Node (us-east-1)</option>}
                  {srcSelect !== 'Azure' && <option value="Azure">Azure Node (eastus-2)</option>}
                  {srcSelect !== 'GCP' && <option value="GCP">GCP Node (us-central1)</option>}
                </select>
              </div>

              {/* Preflight Checks Checklist */}
              <div className="p-3.5 bg-slate-50/80 rounded-lg border border-[#E4E0F5] text-xs space-y-2.5">
                <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">Pre-Flight Gates</span>
                
                <div className="flex justify-between items-center">
                  <span className="text-slate-600">Target Health Check:</span>
                  <span className={`font-semibold flex items-center gap-1 ${targetIsHealthy ? 'text-emerald-700' : 'text-rose-700'}`}>
                    <ShieldCheck size={12} />
                    <span>{targetIsHealthy ? 'Ready (Health >= 80)' : 'Target Unhealthy'}</span>
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-600 flex items-center gap-1">
                    <span>Headroom Capacity:</span>
                    <InfoTooltip term="headroom" />
                  </span>
                  <span className={`font-mono ${targetHasCapacity ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}`}>
                    <AnimatedNumber value={activeSource.workloads + activeTarget.workloads} /> / {activeTarget.capacity || 45} VMs ({targetHasCapacity ? 'OK' : 'Exceeded'})
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-600">State Replication Delta:</span>
                  <span className="font-mono text-slate-700 font-medium">4.2ms (&lt; 8ms threshold)</span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-600">Estimated Egress:</span>
                  <span className="font-mono text-slate-700 font-medium">~14.2 GB container layers</span>
                </div>
              </div>

              {/* Rollback Safety Policy */}
              <div className="p-2.5 rounded-lg bg-slate-50 border border-[#E4E0F5] flex items-start gap-2 text-[11px] text-slate-600 leading-snug">
                <AlertTriangle size={13} className="text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Rollback trigger: If error rate exceeds 1.5% during canary check, traffic reverts automatically.
                  <InfoTooltip term="canary" />
                </span>
              </div>
            </div>
          </div>

          {/* Trigger Button with Autonomous Countdown support */}
          <div className="mt-6 space-y-2">
            {autoCountdown !== null ? (
              <div className="space-y-2">
                <button
                  onClick={handleExecuteNow}
                  className="w-full py-2.5 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white shadow-xs flex items-center justify-center gap-2 transition-all duration-150 cursor-pointer animate-pulse"
                >
                  <Bot size={14} />
                  <span>AI Initiating Failover in {autoCountdown}s (Click to Run)</span>
                </button>
                <button
                  onClick={handleCancelAutoTrigger}
                  className="w-full py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-[#E4E0F5] transition-colors shadow-xs"
                >
                  Cancel / Manual Override
                </button>
              </div>
            ) : (
              <button
                onClick={handleManualStartMigration}
                disabled={!canMigrate}
                className={`w-full flex items-center justify-center space-x-2 py-2.5 rounded-lg text-xs font-bold transition-all duration-200 ${
                  isMigrating 
                    ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed' 
                    : canMigrate
                    ? 'bg-purple-600 hover:bg-purple-700 text-white shadow-xs hover:shadow-[0_4px_12px_rgba(147,51,234,0.25)] cursor-pointer'
                    : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                }`}
              >
                {isMigrating ? (
                  <>
                    <RefreshCw size={13} className="animate-spin text-purple-600" />
                    <span>Failover Sequence In Progress...</span>
                  </>
                ) : (
                  <>
                    <Play size={13} />
                    <span>{isOverridden ? 'Trigger AI Failover Sequence (Manual)' : 'Trigger AI Failover Sequence'}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Right Side: Step Tracker & Progress bar (Exact 6 Steps) */}
        <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 lg:col-span-8 shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200 flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-4">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                Terraform + Kubernetes 6-Stage Pipeline (<AnimatedNumber value={displayProgress} suffix="%" />)
              </h4>
              {isMigrating && (
                <span className="text-xs text-purple-700 font-mono font-bold">
                  Active: Stage {activeStep} of 6
                </span>
              )}
            </div>

            {/* Progress Bar */}
            <div className="w-full bg-slate-100 rounded-full h-2 mb-6 overflow-hidden border border-[#E4E0F5]">
              <div 
                className="bg-purple-600 h-2 rounded-full transition-all duration-300 shadow-xs"
                style={{ width: `${displayProgress}%` }}
              />
            </div>

            {/* 6 Steps Grid: Select Target -> Provision Infra -> Deploy App -> Verify DB Sync -> Health Check -> Redirect Traffic */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-1">
              {PIPELINE_STEPS.map((step) => (
                <div 
                  key={step.id} 
                  className={`p-3.5 border rounded-lg flex items-start space-x-3 transition-all duration-150 ${getStepStatusClass(step.id)}`}
                >
                  <div className="mt-0.5">
                    {getStepIcon(step.id)}
                  </div>
                  <div>
                    <h5 className="text-xs font-bold tracking-wide flex items-center gap-1">
                      <span>{step.id}. {step.label}</span>
                      {step.id === 5 && <InfoTooltip term="canary" />}
                      {step.id === 6 && <InfoTooltip term="dns_weight" />}
                    </h5>
                    <p className="text-xs opacity-80 mt-0.5 leading-snug">
                      {step.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <Database size={12} className="text-purple-600" />
              <span>Pipeline Logic: SIMULATED (Terraform + Kubernetes protocol automation based on dataset capacity bounds)</span>
            </span>
            <span className="font-mono text-slate-600 font-medium">Stage 5: Health Check &rarr; Stage 6: Redirect Traffic</span>
          </div>
        </div>
      </div>
    </div>
  );
}
