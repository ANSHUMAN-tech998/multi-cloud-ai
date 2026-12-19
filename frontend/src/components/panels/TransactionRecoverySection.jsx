// frontend/src/components/panels/TransactionRecoverySection.jsx
import { useState, useEffect, useCallback } from 'react';
import {
  RotateCcw,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  ArrowRight,
  Layers,
  Activity,
  Play,
  FileText,
  RefreshCw,
  Zap,
  Radio,
  Server,
  CornerDownRight,
  Plus
} from 'lucide-react';

import StatusBadge from '../ui/StatusBadge';
import {
  getApplications,
  createApplication,
  getTransactions,
  startTransaction,
  completeTransaction,
  rollbackTransaction,
  runRecovery,
  simulateTransactionFailure
} from '../../services/api';

export default function TransactionRecoverySection({ isSingaporeActive, activeEndpoint }) {
  const [applications, setApplications] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [demoStep, setDemoStep] = useState(0); // 0 = ready, 1 = created, 2 = started, 3 = interrupted, 4 = recovering, 5 = restored
  const [activeDemoTxn, setActiveDemoTxn] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);
  const [newAppName, setNewAppName] = useState('');
  const [showNewAppModal, setShowNewAppModal] = useState(false);

  // Fetch applications and transaction journal entries
  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [apps, txns] = await Promise.all([
        getApplications(20).catch(() => []),
        getTransactions(30).catch(() => [])
      ]);
      setApplications(apps || []);
      setTransactions(txns || []);
    } catch (err) {
      console.warn('Could not load transactions/apps from backend:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 4000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // Handle Safe Demo Simulation Step
  const handleSimulateFailure = async () => {
    setActionLoading(true);
    setStatusMessage(null);
    try {
      const res = await simulateTransactionFailure(null, 'ABC Pvt Ltd', 'ap-south-1');
      if (res && res.status === 'success') {
        setActiveDemoTxn(res.transaction_id);
        setDemoStep(3); // Interrupted state
        setStatusMessage({
          type: 'warning',
          text: `[SIMULATION ACTIVE] Mumbai failure simulated. Application 'ABC Pvt Ltd' is in APPROVAL_STARTED. Transaction '${res.transaction_id}' is INTERRUPTED.`
        });
      }
      await fetchData();
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Simulation trigger failed' });
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Batch Recovery
  const handleRunRecovery = async () => {
    setActionLoading(true);
    setStatusMessage(null);
    try {
      const res = await runRecovery();
      if (res && res.status === 'success') {
        setDemoStep(5); // Restored state
        setStatusMessage({
          type: 'success',
          text: `[RECOVERY COMPLETE] ${res.recovered_count} interrupted transaction(s) recovered. Business records restored to consistent PENDING state.`
        });
      }
      await fetchData();
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Recovery execution failed' });
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Individual Transaction Rollback
  const handleSingleRollback = async (txnId) => {
    setActionLoading(true);
    try {
      await rollbackTransaction(txnId, 'Manual operator compensating rollback post-failover');
      setStatusMessage({
        type: 'success',
        text: `Transaction '${txnId}' rolled back successfully. Business record restored to previous state.`
      });
      await fetchData();
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Rollback failed' });
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Starting Approval for an Application
  const handleStartApproval = async (appId) => {
    setActionLoading(true);
    try {
      const res = await startTransaction(appId, 'APPROVE_APPLICATION', 'ap-south-1');
      setStatusMessage({
        type: 'info',
        text: `Transaction started: '${res.transaction_id}'. Application moved to APPROVAL_STARTED.`
      });
      await fetchData();
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Failed to start transaction' });
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Completing Approval
  const handleCompleteApproval = async (txnId) => {
    setActionLoading(true);
    try {
      await completeTransaction(txnId, 'APPROVED');
      setStatusMessage({
        type: 'success',
        text: `Transaction '${txnId}' COMMITTED atomically. Application status is now APPROVED.`
      });
      await fetchData();
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Failed to complete transaction' });
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Create Application
  const handleCreateApp = async (e) => {
    e.preventDefault();
    if (!newAppName.trim()) return;
    setActionLoading(true);
    try {
      await createApplication(newAppName.trim(), 'Business Application record for approval');
      setNewAppName('');
      setShowNewAppModal(false);
      setStatusMessage({
        type: 'success',
        text: `Created new application record: '${newAppName.trim()}' (PENDING)`
      });
      await fetchData();
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Failed to create application' });
    } finally {
      setActionLoading(false);
    }
  };

  // Count summaries
  const inProgressCount = transactions.filter(t => t.transaction_status === 'IN_PROGRESS').length;
  const interruptedCount = transactions.filter(t => t.transaction_status === 'INTERRUPTED').length;
  const committedCount = transactions.filter(t => t.transaction_status === 'COMMITTED').length;
  const rolledBackCount = transactions.filter(t => t.transaction_status === 'ROLLED_BACK').length;

  return (
    <div className="bg-[#111827]/90 border border-[#223049] rounded-2xl p-6 shadow-xl space-y-6 select-none">
      
      {/* 1. Header & Architectural Concept */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-[#1C273D] pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <Database size={20} />
            </span>
            <div>
              <h2 className="text-xl font-bold text-slate-100 font-mono tracking-tight flex items-center gap-2.5">
                Cross-Region Transaction Recovery & Journal
                <span className="text-[11px] px-2 py-0.5 rounded-full font-mono font-semibold bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
                  PostgreSQL ACID + Compensating Journal
                </span>
              </h2>
              <p className="text-xs text-slate-400 font-mono mt-0.5">
                Protects business transaction consistency when Mumbai EC2 interrupts before replication completes.
              </p>
            </div>
          </div>
        </div>

        {/* Global Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <button
            onClick={handleSimulateFailure}
            disabled={actionLoading}
            className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 transition-all flex items-center gap-1.5 shadow-sm active:scale-95 cursor-pointer font-bold"
            title="Safe simulation: initiates an approval on ABC Pvt Ltd and marks transaction INTERRUPTED"
          >
            <AlertTriangle size={14} className="text-amber-400" />
            <span>Simulate Mumbai Crash (Safe Demo)</span>
          </button>

          <button
            onClick={handleRunRecovery}
            disabled={actionLoading}
            className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold border border-cyan-400 transition-all flex items-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
            title="Scans journal and idempotently recovers all incomplete transactions"
          >
            <RotateCcw size={14} className={actionLoading ? 'animate-spin' : ''} />
            <span>Run Recovery Service</span>
          </button>

          <button
            onClick={fetchData}
            className="p-2 rounded-xl bg-[#161F30] hover:bg-[#202B40] text-slate-300 border border-[#223049] transition-all cursor-pointer"
            title="Refresh tables"
          >
            <RefreshCw size={14} className={isLoading ? 'animate-spin text-cyan-400' : ''} />
          </button>
        </div>
      </div>

      {/* 2. Status Alert Message Banner */}
      {statusMessage && (
        <div className={`p-4 rounded-xl border flex items-start justify-between gap-3 text-xs font-mono animate-in fade-in duration-300 ${
          statusMessage.type === 'warning'
            ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
            : statusMessage.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
            : statusMessage.type === 'error'
            ? 'bg-rose-500/10 border-rose-500/40 text-rose-200'
            : 'bg-cyan-500/10 border-cyan-500/40 text-cyan-200'
        }`}>
          <div className="flex items-center gap-2.5">
            {statusMessage.type === 'warning' && <AlertTriangle size={16} className="text-amber-400 shrink-0" />}
            {statusMessage.type === 'success' && <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />}
            {statusMessage.type === 'error' && <AlertTriangle size={16} className="text-rose-400 shrink-0" />}
            {statusMessage.type === 'info' && <Radio size={16} className="text-cyan-400 shrink-0" />}
            <span>{statusMessage.text}</span>
          </div>
          <button
            onClick={() => setStatusMessage(null)}
            className="text-slate-400 hover:text-slate-200 text-xs cursor-pointer font-bold px-1.5"
          >
            ✕
          </button>
        </div>
      )}

      {/* 3. Transaction State Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
        <div className="bg-[#161F30] p-3.5 rounded-xl border border-[#223049]">
          <span className="text-slate-400 block text-[10px] uppercase">In Progress</span>
          <div className="flex items-center justify-between mt-1">
            <span className="text-lg font-bold text-amber-400">{inProgressCount}</span>
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse"></span>
          </div>
        </div>

        <div className="bg-[#161F30] p-3.5 rounded-xl border border-[#223049]">
          <span className="text-slate-400 block text-[10px] uppercase">Interrupted (Pending Recovery)</span>
          <div className="flex items-center justify-between mt-1">
            <span className="text-lg font-bold text-rose-400">{interruptedCount}</span>
            <span className="h-2 w-2 rounded-full bg-rose-400"></span>
          </div>
        </div>

        <div className="bg-[#161F30] p-3.5 rounded-xl border border-[#223049]">
          <span className="text-slate-400 block text-[10px] uppercase">Rolled Back (Restored)</span>
          <div className="flex items-center justify-between mt-1">
            <span className="text-lg font-bold text-cyan-400">{rolledBackCount}</span>
            <span className="h-2 w-2 rounded-full bg-cyan-400"></span>
          </div>
        </div>

        <div className="bg-[#161F30] p-3.5 rounded-xl border border-[#223049]">
          <span className="text-slate-400 block text-[10px] uppercase">Committed (Completed)</span>
          <div className="flex items-center justify-between mt-1">
            <span className="text-lg font-bold text-emerald-400">{committedCount}</span>
            <span className="h-2 w-2 rounded-full bg-emerald-400"></span>
          </div>
        </div>
      </div>

      {/* 4. Interactive 6-Step Demo Workflow Tracker */}
      <div className="bg-[#0B0F17]/90 border border-[#1C273D] rounded-xl p-4.5 space-y-3">
        <div className="flex items-center justify-between border-b border-[#1C273D] pb-2.5">
          <div className="flex items-center gap-2">
            <Zap size={15} className="text-amber-400" />
            <span className="text-xs font-bold font-mono text-slate-200">
              Guided Demo Flow: Cross-Region Interruption & Recovery
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            {demoStep === 5 ? 'Step 5/5: Restored Consistent' : demoStep === 3 ? 'Step 3/5: Interrupted' : 'Ready'}
          </span>
        </div>

        {/* 5 Horizontal Workflow Step Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-[11px] font-mono">
          
          <div className={`p-2.5 rounded-lg border transition-all ${
            demoStep >= 1 ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-300' : 'bg-[#161F30] border-[#223049] text-slate-400'
          }`}>
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold">1. Create Record</span>
              <span className="text-[10px] opacity-70">PENDING</span>
            </div>
            <p className="text-[10px] text-slate-400 leading-tight">ABC Pvt Ltd created in Mumbai</p>
          </div>

          <div className={`p-2.5 rounded-lg border transition-all ${
            demoStep >= 2 ? 'bg-amber-500/10 border-amber-500/40 text-amber-300' : 'bg-[#161F30] border-[#223049] text-slate-400'
          }`}>
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold">2. Start Approval</span>
              <span className="text-[10px] opacity-70">IN_PROGRESS</span>
            </div>
            <p className="text-[10px] text-slate-400 leading-tight">State: APPROVAL_STARTED</p>
          </div>

          <div className={`p-2.5 rounded-lg border transition-all ${
            demoStep >= 3 ? 'bg-rose-500/10 border-rose-500/40 text-rose-300 ring-1 ring-rose-500/50' : 'bg-[#161F30] border-[#223049] text-slate-400'
          }`}>
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold">3. Region Crash</span>
              <span className="text-[10px] font-bold text-rose-400">INTERRUPTED</span>
            </div>
            <p className="text-[10px] text-slate-400 leading-tight">Mumbai EC2 down mid-flight</p>
          </div>

          <div className={`p-2.5 rounded-lg border transition-all ${
            isSingaporeActive ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300' : 'bg-[#161F30] border-[#223049] text-slate-400'
          }`}>
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold">4. Singapore Ingress</span>
              <span className="text-[10px] opacity-70">FAILOVER</span>
            </div>
            <p className="text-[10px] text-slate-400 leading-tight">Database replicated to SG</p>
          </div>

          <div className={`p-2.5 rounded-lg border transition-all ${
            demoStep >= 5 ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300 ring-1 ring-cyan-400' : 'bg-[#161F30] border-[#223049] text-slate-400'
          }`}>
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold">5. Recovery Restored</span>
              <span className="text-[10px] font-bold text-cyan-400">ROLLED_BACK</span>
            </div>
            <p className="text-[10px] text-slate-400 leading-tight">State safely back to PENDING</p>
          </div>

        </div>
      </div>

      {/* 5. Two Live Data Tables: Applications & Transaction Journal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Business Applications Table (5 Cols) */}
        <div className="lg:col-span-5 bg-[#0B0F17]/80 rounded-xl border border-[#1C273D] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[#1C273D] pb-3 mb-3">
              <div className="flex items-center gap-2">
                <FileText size={15} className="text-cyan-400" />
                <h3 className="text-xs font-bold font-mono text-slate-200">
                  Business Applications (Entities)
                </h3>
              </div>
              
              <button
                onClick={() => setShowNewAppModal(true)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-mono bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 flex items-center gap-1 transition-all cursor-pointer"
              >
                <Plus size={12} />
                <span>New Record</span>
              </button>
            </div>

            {/* Modal for adding application */}
            {showNewAppModal && (
              <form onSubmit={handleCreateApp} className="mb-3 p-3 bg-[#161F30] border border-cyan-500/40 rounded-xl space-y-2.5 text-xs font-mono animate-in fade-in">
                <div className="flex justify-between items-center text-slate-300 font-bold">
                  <span>Create Application Record</span>
                  <button type="button" onClick={() => setShowNewAppModal(false)} className="text-slate-400 hover:text-slate-200">✕</button>
                </div>
                <input
                  type="text"
                  placeholder="Applicant Name (e.g. Acme Corp)"
                  value={newAppName}
                  onChange={(e) => setNewAppName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-[#0B0F17] border border-[#223049] rounded-lg text-slate-200 outline-none focus:border-cyan-500"
                  autoFocus
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewAppModal(false)}
                    className="px-2.5 py-1 rounded bg-[#0B0F17] text-slate-400 hover:text-slate-300 border border-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newAppName.trim() || actionLoading}
                    className="px-3 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold"
                  >
                    Create
                  </button>
                </div>
              </form>
            )}

            {/* List */}
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {applications.length === 0 ? (
                <div className="p-4 text-center text-xs font-mono text-slate-500">
                  No applications recorded yet. Click &quot;New Record&quot; or &quot;Simulate Mumbai Crash&quot; to generate one.
                </div>
              ) : (
                applications.map((app) => {
                  const isPending = app.status === 'PENDING';
                  const isApprovalStarted = app.status === 'APPROVAL_STARTED';
                  const isApproved = app.status === 'APPROVED';

                  return (
                    <div
                      key={app.id}
                      className="p-3 bg-[#161F30] border border-[#223049] rounded-xl hover:border-slate-600 transition-all text-xs font-mono flex flex-col justify-between space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-slate-100">{app.applicant_name}</span>
                            <span className="text-[10px] text-slate-400">({app.application_number})</span>
                          </div>
                          <p className="text-[10px] text-slate-400 mt-0.5">Region: {app.region}</p>
                        </div>

                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          isApproved
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : isApprovalStarted
                            ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                            : 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                        }`}>
                          {app.status}
                        </span>
                      </div>

                      {/* Action trigger */}
                      <div className="pt-2 border-t border-[#1C273D] flex items-center justify-between">
                        <span className="text-[10px] text-slate-500">ID: {app.id}</span>

                        {isPending && (
                          <button
                            onClick={() => handleStartApproval(app.id)}
                            disabled={actionLoading}
                            className="px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Play size={10} />
                            <span>Start Approval</span>
                          </button>
                        )}

                        {isApprovalStarted && (
                          <span className="text-[10px] text-amber-400 flex items-center gap-1">
                            <Activity size={11} className="animate-spin" /> In Progress
                          </span>
                        )}

                        {isApproved && (
                          <span className="text-[10px] text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 size={11} /> Completed
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Transaction Journal Table (7 Cols) */}
        <div className="lg:col-span-7 bg-[#0B0F17]/80 rounded-xl border border-[#1C273D] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[#1C273D] pb-3 mb-3">
              <div className="flex items-center gap-2">
                <Database size={15} className="text-amber-400" />
                <h3 className="text-xs font-bold font-mono text-slate-200">
                  Transaction Journal (Cross-Region Log)
                </h3>
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                {transactions.length} recorded entries
              </span>
            </div>

            {/* Transactions Journal List */}
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {transactions.length === 0 ? (
                <div className="p-4 text-center text-xs font-mono text-slate-500">
                  No transaction journal entries recorded yet.
                </div>
              ) : (
                transactions.map((txn) => {
                  const isInProgress = txn.transaction_status === 'IN_PROGRESS';
                  const isInterrupted = txn.transaction_status === 'INTERRUPTED';
                  const isCommitted = txn.transaction_status === 'COMMITTED';
                  const isRolledBack = txn.transaction_status === 'ROLLED_BACK';

                  return (
                    <div
                      key={txn.id}
                      className={`p-3 rounded-xl border transition-all text-xs font-mono space-y-2 ${
                        isInterrupted
                          ? 'bg-rose-500/5 border-rose-500/40'
                          : isInProgress
                          ? 'bg-amber-500/5 border-amber-500/40'
                          : isRolledBack
                          ? 'bg-cyan-500/5 border-cyan-500/30'
                          : 'bg-[#161F30] border-[#223049]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <code className="font-bold text-slate-100">{txn.transaction_id}</code>
                            <span className="text-[10px] text-slate-400 font-normal">
                              (App ID: {txn.application_id} • {txn.operation})
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mt-1">
                            <span>Origin: <strong className="text-slate-300">{txn.source_region}</strong></span>
                            <span>•</span>
                            <span>State: <strong className="text-slate-300">{txn.previous_status}</strong> &rarr; <strong className="text-cyan-300">{txn.current_status}</strong></span>
                          </div>
                        </div>

                        {/* Status Badge */}
                        <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold border uppercase ${
                          isCommitted
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : isInterrupted
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/40 animate-pulse'
                            : isInProgress
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                            : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                        }`}>
                          {txn.transaction_status}
                        </span>
                      </div>

                      {/* Details / Recovery Notes */}
                      {(txn.details || txn.recovery_notes) && (
                        <p className="text-[10px] text-slate-400 bg-[#0B0F17]/60 p-1.5 rounded border border-slate-800 leading-snug">
                          {txn.recovery_notes || txn.details}
                        </p>
                      )}

                      {/* Action Bar */}
                      <div className="pt-2 border-t border-[#1C273D] flex items-center justify-between text-[10px]">
                        <span className="text-slate-500">
                          {new Date(txn.created_at).toLocaleTimeString()}
                        </span>

                        <div className="flex items-center gap-2">
                          {isInProgress && (
                            <button
                              onClick={() => handleCompleteApproval(txn.transaction_id)}
                              disabled={actionLoading}
                              className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 font-bold cursor-pointer"
                            >
                              Commit
                            </button>
                          )}

                          {(isInterrupted || isInProgress) && (
                            <button
                              onClick={() => handleSingleRollback(txn.transaction_id)}
                              disabled={actionLoading}
                              className="px-2.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 font-bold cursor-pointer flex items-center gap-1"
                              title="Reverts business record to previous state and marks journal ROLLED_BACK"
                            >
                              <RotateCcw size={10} />
                              <span>Rollback</span>
                            </button>
                          )}

                          {isRolledBack && (
                            <span className="text-cyan-400 font-semibold flex items-center gap-1">
                              <CheckCircle2 size={11} /> Restored
                            </span>
                          )}

                          {isCommitted && (
                            <span className="text-emerald-400 font-semibold flex items-center gap-1">
                              <CheckCircle2 size={11} /> Committed (No Rollback)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

      </div>

      {/* 6. Footer Disclaimer / Engineering Guardrails */}
      <div className="pt-3 border-t border-[#1C273D] flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-slate-400">
        <div className="flex items-center gap-2 text-cyan-400">
          <ShieldCheck size={14} />
          <span>Application-level recovery verified: Uses PostgreSQL ACID local transactions &amp; idempotent compensating journal</span>
        </div>
        <span className="text-slate-500">
          Target Endpoint: <strong className="text-slate-300">{activeEndpoint || 'localhost:8000'}</strong>
        </span>
      </div>

    </div>
  );
}
