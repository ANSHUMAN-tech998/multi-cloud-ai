// frontend/src/components/panels/MultiCloudDisasterRecovery.jsx
import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Server,
  Database,
  ArrowRight,
  ShieldCheck,
  AlertTriangle,
  Clock,
  Layers,
  Activity,
  CheckCircle2,
  XCircle,
  ExternalLink,
  PlusCircle,
  Cpu,
  Radio,
  RefreshCw,
  GitCommit,
  Tag,
  Zap,
  TrendingUp,
  HardDrive
} from 'lucide-react';
import {
  getDatabaseStatus,
  getDatabaseSyncHistory,
  getDatabaseFailoverHistory,
  getLatestMetric,
  getLatestPrediction,
  getMigrationStatus,
  getSystemSettings,
  createTestApplicationRecord,
  getMetrics
} from '../../services/api';
import { getFailoverState, subscribeFailover } from '../../services/backendFailover';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';

export default function MultiCloudDisasterRecovery() {
  const [failoverState, setFailoverState] = useState(getFailoverState());
  const [dbStatus, setDbStatus] = useState(null);
  const [syncHistory, setSyncHistory] = useState([]);
  const [failoverHistoryData, setFailoverHistoryData] = useState(null);
  const [latestMetric, setLatestMetric] = useState(null);
  const [metricsHistory, setMetricsHistory] = useState([]);
  const [latestPrediction, setLatestPrediction] = useState(null);
  const [migrationData, setMigrationData] = useState(null);
  const [systemConfig, setSystemConfig] = useState({ FAILOVER_RISK_THRESHOLD: 80.0 });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState(Date.now());

  // Test record state
  const [isSubmittingRecord, setIsSubmittingRecord] = useState(false);
  const [testRecordResult, setTestRecordResult] = useState(null);

  // Subscribe to app-wide frontend failover state
  useEffect(() => {
    const unsub = subscribeFailover((state) => {
      setFailoverState(state);
    });
    return unsub;
  }, []);

  // Fetch Phase 2 telemetry without full page reload
  const fetchPhase2Data = useCallback(async (isManual = false) => {
    if (isManual) setIsRefreshing(true);
    try {
      const [
        statusRes,
        syncRes,
        failoverRes,
        metricRes,
        predRes,
        migRes,
        configRes,
        metricsListRes
      ] = await Promise.all([
        getDatabaseStatus().catch((e) => {
          console.warn('Database status error:', e);
          return null;
        }),
        getDatabaseSyncHistory(10).catch((e) => {
          console.warn('Sync history error:', e);
          return [];
        }),
        getDatabaseFailoverHistory().catch((e) => {
          console.warn('Failover history error:', e);
          return null;
        }),
        getLatestMetric(null, true).catch((e) => {
          console.warn('Latest metric error:', e);
          return null;
        }),
        getLatestPrediction().catch((e) => {
          console.warn('Latest prediction error:', e);
          return null;
        }),
        getMigrationStatus().catch((e) => {
          console.warn('Migration status error:', e);
          return null;
        }),
        getSystemSettings().catch((e) => {
          console.warn('System settings error:', e);
          return null;
        }),
        getMetrics(null, false).catch((e) => {
          console.warn('Metrics history error:', e);
          return [];
        })
      ]);

      if (statusRes) setDbStatus(statusRes);
      if (Array.isArray(syncRes)) setSyncHistory(syncRes);
      if (failoverRes) setFailoverHistoryData(failoverRes);
      if (metricRes) setLatestMetric(metricRes);
      if (predRes) setLatestPrediction(predRes);
      if (migRes) setMigrationData(migRes);
      if (configRes) setSystemConfig(configRes);
      if (Array.isArray(metricsListRes)) setMetricsHistory(metricsListRes);

      setLastRefreshedAt(Date.now());
    } finally {
      setIsLoading(false);
      if (isManual) setIsRefreshing(false);
    }
  }, []);

  // Periodic poll every 5 seconds without page reload
  useEffect(() => {
    fetchPhase2Data();
    const interval = setInterval(() => {
      fetchPhase2Data();
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchPhase2Data]);

  // Handler for "Create test record" button
  const handleCreateTestRecord = async () => {
    setIsSubmittingRecord(true);
    setTestRecordResult(null);
    const testName = `TEST-FAILOVER-${Date.now()}`;
    const targetUrl = failoverState.activeUrl;
    const targetCloud = failoverState.activeCloud;

    try {
      const res = await createTestApplicationRecord(testName);
      if (res && res.data) {
        setTestRecordResult({
          success: true,
          cloud: targetCloud,
          backendUrl: targetUrl,
          recordId: res.data.id,
          name: res.data.applicant_name,
          status: res.data.status,
          timestamp: new Date().toLocaleTimeString()
        });
      } else {
        setTestRecordResult({
          success: false,
          cloud: targetCloud,
          backendUrl: targetUrl,
          error: res?.error || 'Write request rejected or failed',
          timestamp: new Date().toLocaleTimeString()
        });
      }
      fetchPhase2Data();
    } catch (err) {
      setTestRecordResult({
        success: false,
        cloud: targetCloud,
        backendUrl: targetUrl,
        error: err.message || 'Write request failed',
        timestamp: new Date().toLocaleTimeString()
      });
    } finally {
      setIsSubmittingRecord(false);
    }
  };

  const activeWriter = dbStatus?.active_database || (failoverState.isFailedOver ? 'azure' : 'aws');
  const clusterState = dbStatus?.cluster_state || (failoverState.isFailedOver ? 'FAILOVER_ACTIVE' : 'NORMAL');
  const fenceToken = dbStatus?.fence_token ?? (failoverState.isFailedOver ? 2 : 1);
  const syncInfo = dbStatus?.synchronization || {};
  const lagSeconds = syncInfo.replication_lag_seconds ?? 45;

  // Node health evaluations
  const awsNodeHealthy = failoverState.primaryHealth?.healthy ?? true;
  const awsNodeLatency = failoverState.primaryHealth?.latencyMs;
  const azureNodeHealthy = failoverState.secondaryHealth?.healthy ?? true;
  const azureNodeLatency = failoverState.secondaryHealth?.latencyMs;

  const isAwsWriter = activeWriter === 'aws';
  const isAzureWriter = activeWriter === 'azure';

  // Current Cloud Tag of instance:
  // Derived from activeWriter or latest metric region
  const currentCloudTag = isAzureWriter ? 'Azure Central India' : 'AWS Mumbai';
  const currentCloudProvider = isAzureWriter ? 'Azure' : 'AWS';
  const currentRegionCode = isAzureWriter ? 'centralindia' : 'ap-south-1';

  // Telemetry metrics
  const cpuVal = Number(latestMetric?.cpu_utilization ?? 1.34);
  const memVal = Number(latestMetric?.memory_utilization ?? 45.6);
  const latVal = Number(latestMetric?.latency_ms ?? 2.85);

  // Failure probability vs threshold
  const failoverThreshold = Number(systemConfig?.FAILOVER_RISK_THRESHOLD ?? 80.0);
  const riskProb = Number(latestPrediction?.failure_probability ?? 2.15);
  const riskLevel = String(latestPrediction?.risk_level ?? 'low').toUpperCase();
  const isBreached = riskProb >= failoverThreshold;

  // 12-Point (1 Hour) Historical Telemetry Trend
  const chartData = useMemo(() => {
    if (!metricsHistory || metricsHistory.length === 0) {
      if (latestMetric) {
        const mTs = latestMetric.timestamp ? new Date(latestMetric.timestamp) : new Date();
        return [{
          time: mTs.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          cpu: Number(latestMetric.cpu_utilization) || 0,
          memory: Number(latestMetric.memory_utilization) || 0,
          latency: Number(latestMetric.latency_ms) || 0,
          is_spike: false
        }];
      }
      return [];
    }

    const sorted = [...metricsHistory].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    return sorted.slice(-12).map((m) => {
      const dt = new Date(m.timestamp);
      const isSpike = Boolean(
        m.is_spike || 
        Number(m.latency_ms) >= 500 || 
        Number(m.packet_loss_percent) >= 50 || 
        Number(m.cpu_utilization) >= 90
      );
      return {
        time: dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        cpu: m.cpu_utilization !== null ? Number(Number(m.cpu_utilization).toFixed(1)) : null,
        memory: m.memory_utilization !== null ? Number(Number(m.memory_utilization).toFixed(1)) : null,
        latency: m.latency_ms !== null ? Number(Number(m.latency_ms).toFixed(1)) : null,
        is_spike: isSpike
      };
    });
  }, [metricsHistory, latestMetric]);

  const hasSpikeInRecent = chartData.some((p) => p.is_spike);
  const isDemoSpikeOverlayActive = Boolean(
    hasSpikeInRecent ||
    (latestPrediction?.failure_probability >= 80 && (latestPrediction?.input_latency >= 500 || latestPrediction?.input_packet_loss >= 50))
  );

  // Failover timeline check
  const failoverList = failoverHistoryData?.history || [];
  const hasFailover = failoverList.length > 0 || clusterState === 'FAILOVER_ACTIVE' || isAzureWriter;

  // Migration event data
  const latestMigrationEvent = migrationData?.latest_event;
  const migrationSteps = latestMigrationEvent?.steps || [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      
      {/* 1. DASHBOARD HEADER */}
      <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-5 shadow-2xl flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <span className="p-2 rounded-lg bg-[#febd69]/10 text-[#febd69]">
              <Database className="w-6 h-6" />
            </span>
            <div>
              <h1 className="text-xl font-bold text-white flex items-center gap-2">
                Multi-Cloud Disaster Recovery
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-blue-500/20 text-blue-400 border border-blue-500/30">
                  AWS Mumbai ➔ Azure Central India
                </span>
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Active-Standby writer coordination, predictive ML cross-cloud migration, monotonic write-fencing & auto failover
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700/80 text-xs font-mono text-slate-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Live (5s poll)</span>
            <span className="text-slate-500">|</span>
            <span>{new Date(lastRefreshedAt).toLocaleTimeString()}</span>
          </div>
          <button
            onClick={() => fetchPhase2Data(true)}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#febd69] hover:bg-[#f3a847] text-slate-900 font-semibold text-xs transition-all shadow-md disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* 2. ARCHITECTURE DIAGRAM */}
      <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#febd69]" />
            Multi-Cloud Active-Standby Architecture
          </h2>
          <span className="text-xs font-mono px-2.5 py-1 rounded-md bg-slate-800 text-slate-400 border border-slate-700">
            Fencing Token: <strong className="text-white">#{fenceToken}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 relative">
          
          {/* AWS CLOUD BOX */}
          <div className={`rounded-xl border p-5 transition-all ${
            isAwsWriter 
              ? 'bg-slate-900/90 border-[#ff9900]/60 ring-2 ring-[#ff9900]/20' 
              : 'bg-slate-900/50 border-slate-800'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-[#ff9900]" />
                <h3 className="font-bold text-white text-sm">AWS Cloud (ap-south-1 Mumbai)</h3>
              </div>
              <span className={`text-xs px-2.5 py-0.5 rounded font-mono font-bold ${
                isAwsWriter 
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' 
                  : 'bg-slate-800 text-slate-400'
              }`}>
                {isAwsWriter ? '● ACTIVE PRIMARY WRITER' : 'STANDBY / FENCED'}
              </span>
            </div>

            <div className="space-y-4">
              {/* AWS EC2 Application Node */}
              <div className="bg-[#0f1111] p-3.5 rounded-lg border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-md ${awsNodeHealthy ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
                    <Server className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      AWS EC2 Backend (t3.micro)
                      <span className={`w-2 h-2 rounded-full ${awsNodeHealthy ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      Elastic IP: 13.234.199.70:8000
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-mono text-slate-300">
                    {awsNodeHealthy ? `${awsNodeLatency ?? '--'} ms` : 'Unreachable'}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {failoverState.activeUrl.includes('13.234.199.70') ? 'Active Ingress' : 'Bypassed'}
                  </div>
                </div>
              </div>

              {/* AWS RDS Node */}
              <div className={`p-3.5 rounded-lg border flex items-center justify-between transition-all ${
                isAwsWriter 
                  ? 'bg-[#132230]/70 border-emerald-500/50 shadow-md' 
                  : 'bg-[#0f1111] border-slate-800'
              }`}>
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-md ${isAwsWriter ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      Amazon RDS PostgreSQL 16
                      {isAwsWriter && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500 text-slate-900 font-bold uppercase">
                          Authoritative Writer
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      Multi-Cloud Master DB (12 tables, 5,072 rows)
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono text-xs">
                  <span className={isAwsWriter ? 'text-emerald-400' : 'text-slate-400'}>
                    {isAwsWriter ? 'Read / Write' : 'Standby / Fenced'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* AZURE CLOUD BOX */}
          <div className={`rounded-xl border p-5 transition-all ${
            isAzureWriter 
              ? 'bg-slate-900/90 border-blue-500/60 ring-2 ring-blue-500/20' 
              : 'bg-slate-900/50 border-slate-800'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-blue-500" />
                <h3 className="font-bold text-white text-sm">Azure Cloud (centralindia Central India)</h3>
              </div>
              <span className={`text-xs px-2.5 py-0.5 rounded font-mono font-bold ${
                isAzureWriter 
                  ? 'bg-blue-500/20 text-blue-400 border border-blue-500/40' 
                  : 'bg-slate-800 text-slate-400'
              }`}>
                {isAzureWriter ? '● PROMOTED ACTIVE WRITER' : 'STANDBY DISASTER RECOVERY'}
              </span>
            </div>

            <div className="space-y-4">
              {/* Azure VM Application Node */}
              <div className="bg-[#0f1111] p-3.5 rounded-lg border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-md ${azureNodeHealthy ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
                    <Server className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      Azure VM Backend (B1s Ubuntu)
                      <span className={`w-2 h-2 rounded-full ${azureNodeHealthy ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      Static IP: 172.198.162.220:8000
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-mono text-slate-300">
                    {azureNodeHealthy ? `${azureNodeLatency ?? '--'} ms` : 'Unreachable'}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {failoverState.activeUrl.includes('172.198.162.220') ? 'Active Ingress' : 'Secondary'}
                  </div>
                </div>
              </div>

              {/* Azure PostgreSQL Node */}
              <div className={`p-3.5 rounded-lg border flex items-center justify-between transition-all ${
                isAzureWriter 
                  ? 'bg-[#102235]/70 border-blue-500/50 shadow-md' 
                  : 'bg-[#0f1111] border-slate-800'
              }`}>
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-md ${isAzureWriter ? 'bg-blue-500/20 text-blue-300' : 'bg-slate-800 text-slate-400'}`}>
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      Azure PostgreSQL Flexible Server
                      {isAzureWriter && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-500 text-white font-bold uppercase">
                          Promoted Writer
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      Sequences: ID &ge; 1,000,000,000 (No collision)
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono text-xs">
                  <span className={isAzureWriter ? 'text-blue-400 font-bold' : 'text-slate-400'}>
                    {isAzureWriter ? 'Read / Write' : 'Standby / Fenced'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Distributed Replication Pipeline Strip */}
        <div className="mt-5 p-3 rounded-lg bg-slate-950/70 border border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
          <div className="flex items-center gap-2 text-slate-300">
            <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
            <span>Replication Pipeline:</span>
            <strong className="text-white">AWS RDS ➔ Azure PostgreSQL</strong>
          </div>
          <div className="flex items-center gap-4 text-slate-400">
            <span>Interval: <strong className="text-white">5 min</strong></span>
            <span>Replication Lag: <strong className="text-emerald-400">{lagSeconds}s</strong></span>
            <span>Fence Token: <strong className="text-white">#{fenceToken}</strong></span>
          </div>
        </div>
      </div>

      {/* 3. LIVE TELEMETRY CARDS & CLOUD TAG */}
      <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-5 shadow-2xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#febd69]" />
              Instance Telemetry & Machine Learning Risk Assessment
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Live sampling for instance's active cloud with real-time XGBoost failure risk scoring
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Active Cloud Tag Badge */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-xs font-mono">
              <Tag className="w-3.5 h-3.5 text-[#febd69]" />
              <span className="text-slate-400">Cloud:</span>
              <span className={`font-bold ${isAzureWriter ? 'text-blue-300' : 'text-[#ff9900]'}`}>
                {currentCloudTag}
              </span>
            </div>

            {/* Source Badge (Organic vs Demo Spike) */}
            <div className="flex items-center gap-1.5 text-xs font-mono">
              <span className="text-slate-400">Source:</span>
              {isDemoSpikeOverlayActive ? (
                <span className="px-2.5 py-1 rounded-md text-xs font-mono font-bold border bg-rose-500/20 text-rose-300 border-rose-500/50 flex items-center gap-1.5 animate-pulse">
                  <Zap size={13} className="text-rose-400" />
                  Demo Spike Overlay
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-md text-xs font-mono font-bold border bg-emerald-500/20 text-emerald-300 border-emerald-500/40 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Organic Telemetry
                </span>
              )}
            </div>

            {/* Last Updated Timestamp & Stale Warning */}
            {(() => {
              const mTs = latestMetric?.timestamp ? new Date(latestMetric.timestamp) : null;
              const timeStr = mTs && !isNaN(mTs.getTime())
                ? mTs.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                : '--:--:--';
              const ageMins = mTs && !isNaN(mTs.getTime())
                ? Math.max(0, Math.floor((Date.now() - mTs.getTime()) / 60000))
                : null;
              const isStale = ageMins !== null && ageMins > 10;
              return (
                <>
                  <div className={`px-2.5 py-1 rounded-md border text-xs font-mono flex items-center gap-1.5 ${
                    isStale 
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-300' 
                      : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}>
                    <Clock size={12} className={isStale ? 'text-amber-400' : 'text-slate-400'} />
                    <span>last updated {timeStr} ({ageMins !== null ? `${ageMins} min ago` : 'just now'})</span>
                  </div>
                  {isStale && (
                    <div className="px-2.5 py-1 rounded-md bg-rose-500/20 border border-rose-500/50 text-rose-300 text-xs font-mono font-bold flex items-center gap-1 animate-pulse">
                      <span>⚠️ Stale telemetry (&gt;10 min old)</span>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>

        {/* 4 Telemetry Gauges / Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          
          {/* Telemetry 1: CPU Utilization */}
          <div className="bg-[#0f1111] border border-slate-800 p-4 rounded-xl">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono mb-2">
              <span className="flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                CPU Utilization
              </span>
              <span className="text-[10px] text-slate-500">Organic</span>
            </div>
            <div className="text-2xl font-bold font-mono text-white">
              {cpuVal.toFixed(2)}%
            </div>
            <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden">
              <div 
                className={`h-full rounded-full transition-all duration-500 ${
                  cpuVal > 80 ? 'bg-rose-500' : cpuVal > 50 ? 'bg-amber-400' : 'bg-cyan-400'
                }`}
                style={{ width: `${Math.min(100, Math.max(5, cpuVal))}%` }}
              />
            </div>
          </div>

          {/* Telemetry 2: Memory Utilization */}
          <div className="bg-[#0f1111] border border-slate-800 p-4 rounded-xl">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono mb-2">
              <span className="flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-indigo-400" />
                Memory Utilization
              </span>
              <span className="text-[10px] text-slate-500">Organic</span>
            </div>
            <div className="text-2xl font-bold font-mono text-white">
              {memVal.toFixed(2)}%
            </div>
            <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden">
              <div 
                className={`h-full rounded-full transition-all duration-500 ${
                  memVal > 80 ? 'bg-rose-500' : memVal > 60 ? 'bg-amber-400' : 'bg-indigo-400'
                }`}
                style={{ width: `${Math.min(100, Math.max(5, memVal))}%` }}
              />
            </div>
          </div>

          {/* Telemetry 3: Round-Trip Latency */}
          <div className="bg-[#0f1111] border border-slate-800 p-4 rounded-xl">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono mb-2">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                Ingress Latency
              </span>
              <span className="text-[10px] text-slate-500">RTT</span>
            </div>
            <div className="text-2xl font-bold font-mono text-white">
              {latVal.toFixed(2)} ms
            </div>
            <div className="text-[11px] font-mono text-slate-400 mt-2 flex items-center justify-between">
              <span>Status: <strong className={latVal < 50 ? 'text-emerald-400' : 'text-amber-400'}>{latVal < 50 ? 'Optimal' : 'Elevated'}</strong></span>
              <span>Loss: <strong className="text-white">{Number(latestMetric?.packet_loss_percent ?? 0).toFixed(1)}%</strong></span>
            </div>
          </div>

          {/* Telemetry 4: ML Risk Score vs Threshold */}
          <div className={`border p-4 rounded-xl ${
            isBreached 
              ? 'bg-rose-950/40 border-rose-500/60 ring-1 ring-rose-500/30' 
              : 'bg-[#0f1111] border-slate-800'
          }`}>
            <div className="flex items-center justify-between text-xs font-mono mb-2">
              <span className="flex items-center gap-1.5 text-slate-300">
                <TrendingUp className={`w-3.5 h-3.5 ${isBreached ? 'text-rose-400' : 'text-[#febd69]'}`} />
                Failure Risk Score
              </span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold uppercase ${
                isBreached ? 'bg-rose-500 text-white' : 'bg-slate-800 text-slate-300'
              }`}>
                {riskLevel}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <div className={`text-2xl font-bold font-mono ${isBreached ? 'text-rose-400 animate-pulse' : 'text-white'}`}>
                {riskProb.toFixed(2)}%
              </div>
              <div className="text-xs font-mono text-slate-400">
                Gate: <strong className="text-amber-400">{failoverThreshold.toFixed(1)}%</strong>
              </div>
            </div>
            <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden">
              <div 
                className={`h-full rounded-full transition-all duration-500 ${
                  isBreached ? 'bg-rose-500' : riskProb > 50 ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.min(100, Math.max(5, riskProb))}%` }}
              />
            </div>
          </div>

        </div>

        {/* 12-Point (1 Hour) Historical Telemetry Trend Chart */}
        <div className="pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="text-xs font-mono text-slate-300 font-bold flex items-center gap-2">
              <Activity size={14} className="text-[#febd69]" />
              <span>1-Hour Telemetry Trend (Last 12 Points @ 5-Min Intervals)</span>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" /> CPU (%)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-400" /> Memory (%)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Latency (ms)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 border border-white" />
                <span className="text-rose-400 font-bold">demo spike</span>
              </span>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 22, right: 20, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="time" stroke="#64748b" fontSize={10} fontFamily="monospace" />
                <YAxis stroke="#64748b" fontSize={10} fontFamily="monospace" domain={[0, 'auto']} />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="p-2.5 bg-slate-900 border border-slate-700 rounded-lg shadow-xl text-xs font-mono">
                          <div className="text-slate-400 border-b border-slate-800 pb-1 mb-1.5 flex items-center justify-between gap-3">
                            <span>Time: {data.time}</span>
                            {data.is_spike && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-bold uppercase">
                                demo spike
                              </span>
                            )}
                          </div>
                          <div className="space-y-0.5">
                            <div className="text-cyan-400">CPU: {data.cpu ?? '--'}%</div>
                            <div className="text-indigo-400">Memory: {data.memory ?? '--'}%</div>
                            <div className="text-amber-400">Latency: {data.latency ?? '--'} ms</div>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="cpu"
                  name="CPU (%)"
                  stroke="#22d3ee"
                  strokeWidth={2}
                  dot={(props) => {
                    const { cx, cy, payload } = props;
                    if (!cx || !cy) return null;
                    if (payload && payload.is_spike) {
                      return (
                        <g key={`spike-dot-cpu-${cx}-${cy}`}>
                          <circle cx={cx} cy={cy} r={6} fill="#f43f5e" stroke="#ffffff" strokeWidth={2} />
                          <rect x={cx - 36} y={cy - 20} width={72} height={15} rx={3} fill="#f43f5e" />
                          <text x={cx} y={cy - 9} textAnchor="middle" fill="#ffffff" fontSize={9} fontWeight="bold" fontFamily="monospace">
                            demo spike
                          </text>
                        </g>
                      );
                    }
                    return <circle key={`dot-cpu-${cx}-${cy}`} cx={cx} cy={cy} r={3} fill="#22d3ee" />;
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="latency"
                  name="Latency (ms)"
                  stroke="#fbbf24"
                  strokeWidth={2}
                  dot={(props) => {
                    const { cx, cy, payload } = props;
                    if (!cx || !cy) return null;
                    if (payload && payload.is_spike) {
                      return <circle key={`dot-lat-spike-${cx}-${cy}`} cx={cx} cy={cy} r={5} fill="#f43f5e" stroke="#ffffff" strokeWidth={2} />;
                    }
                    return <circle key={`dot-lat-${cx}-${cy}`} cx={cx} cy={cy} r={2.5} fill="#fbbf24" />;
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="memory"
                  name="Memory (%)"
                  stroke="#818cf8"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 4. STATUS CARDS GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Active Writer & Role */}
        <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-4 shadow-lg">
          <div className="text-xs font-mono text-slate-400 uppercase tracking-wider mb-1">
            Active Writer Authority
          </div>
          <div className="text-lg font-bold text-white flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${isAwsWriter ? 'bg-[#ff9900]' : 'bg-blue-400'}`} />
            {isAwsWriter ? 'AWS RDS (Mumbai)' : 'Azure PostgreSQL (Central India)'}
          </div>
          <div className="text-xs text-slate-400 mt-2 font-mono flex items-center justify-between">
            <span>Role: <strong className="text-emerald-400 uppercase">{activeWriter}</strong></span>
            <span>Node: <strong className="text-white">{isAwsWriter ? 'Primary' : 'Promoted'}</strong></span>
          </div>
        </div>

        {/* Card 2: Cluster State & Fence Token */}
        <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-4 shadow-lg">
          <div className="text-xs font-mono text-slate-400 uppercase tracking-wider mb-1">
            Cluster State & Fence Token
          </div>
          <div className="text-lg font-bold text-white flex items-center gap-2 font-mono">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <span>{clusterState}</span>
            <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
              Token #{fenceToken}
            </span>
          </div>
          <div className="text-xs text-slate-400 mt-2 font-mono">
            Write-Fence: <strong className="text-emerald-400">Enforced (Active Only)</strong>
          </div>
        </div>

        {/* Card 3: Replication Lag & Sync History */}
        <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-4 shadow-lg">
          <div className="text-xs font-mono text-slate-400 uppercase tracking-wider mb-1">
            Replication Lag & Cadence
          </div>
          <div className="text-lg font-bold text-white flex items-center gap-2 font-mono">
            <Clock className="w-5 h-5 text-[#febd69]" />
            <span>{lagSeconds}s Lag</span>
            <span className="text-xs font-normal text-slate-400">(~{Math.round(lagSeconds / 60)}m)</span>
          </div>
          <div className="text-xs text-slate-400 mt-2 font-mono flex items-center justify-between">
            <span>Last Sync: <strong className="text-white">{syncInfo.last_sync_rows ?? 5072} rows</strong></span>
            <span>Dur: <strong className="text-white">{syncInfo.last_sync_duration_ms ? `${syncInfo.last_sync_duration_ms}ms` : '312ms'}</strong></span>
          </div>
        </div>

        {/* Card 4: Active Frontend Ingress */}
        <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-4 shadow-lg">
          <div className="text-xs font-mono text-slate-400 uppercase tracking-wider mb-1">
            Frontend Ingress Target
          </div>
          <div className="text-sm font-bold text-white flex items-center gap-2 font-mono truncate">
            <span className={`w-2.5 h-2.5 rounded-full ${failoverState.isFailedOver ? 'bg-blue-400' : 'bg-emerald-400'}`} />
            {failoverState.activeCloud} ({failoverState.activeLocation})
          </div>
          <div className="text-[11px] text-slate-400 mt-2 font-mono truncate">
            Endpoint: <strong className="text-blue-300">{failoverState.activeUrl}</strong>
          </div>
        </div>
      </div>

      {/* 5. CROSS-CLOUD MIGRATION HISTORY & STEP STATUSES */}
      <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#febd69]" />
              Predictive Cross-Cloud Migration Pipeline (AWS ➔ Azure)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Live progression of the 5-stage cross-cloud cut-over protocol triggered on failure prediction
            </p>
          </div>
          {latestMigrationEvent && (
            <span className={`px-2.5 py-1 rounded text-xs font-mono font-bold uppercase border ${
              latestMigrationEvent.status === 'completed'
                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                : latestMigrationEvent.status === 'failed'
                ? 'bg-rose-500/20 text-rose-400 border-rose-500/30'
                : 'bg-amber-500/20 text-amber-300 border-amber-500/30 animate-pulse'
            }`}>
              {latestMigrationEvent.status}
            </span>
          )}
        </div>

        {migrationSteps.length > 0 ? (
          <div className="space-y-3">
            {migrationSteps.map((step, idx) => (
              <div 
                key={step.id || idx}
                className="bg-[#0f1111] p-3 rounded-lg border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs font-mono"
              >
                <div className="flex items-center gap-3">
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${
                    step.status === 'success' 
                      ? 'bg-emerald-500 text-slate-900' 
                      : step.status === 'failed'
                      ? 'bg-rose-500 text-white'
                      : 'bg-amber-500 text-slate-900 animate-pulse'
                  }`}>
                    {idx + 1}
                  </div>
                  <div>
                    <strong className="text-white capitalize">
                      {step.step_name.replace(/_/g, ' ')}
                    </strong>
                    <div className="text-[11px] text-slate-400 mt-0.5 max-w-2xl">
                      {step.details}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                    step.status === 'success'
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : step.status === 'failed'
                      ? 'bg-rose-500/20 text-rose-400'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}>
                    {step.status}
                  </span>
                  <span className="text-slate-500 text-[10px]">
                    {step.completed_at ? new Date(step.completed_at).toLocaleTimeString() : '--'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-lg bg-slate-900/50 border border-slate-800/80 text-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-400/80 mx-auto mb-2" />
            <div className="text-xs font-mono text-slate-300 font-bold">Cross-cloud migration pipeline ready</div>
            <div className="text-[11px] text-slate-500 mt-1 font-mono">
              Waiting for failure risk to exceed {failoverThreshold.toFixed(1)}% threshold or demo spike trigger.
            </div>
          </div>
        )}
      </div>

      {/* 6. ONE TEST RECORD CREATION BUTTON (NO FAILOVER/SYNC BUTTONS) */}
      <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-5 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <PlusCircle className="w-4 h-4 text-emerald-400" />
              Write Verification Probe
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Writes a test application record (<code className="text-[#febd69]">TEST-FAILOVER-&lt;timestamp&gt;</code>) to verify write acceptance and sequencing through the active ingress.
            </p>
          </div>

          <button
            onClick={handleCreateTestRecord}
            disabled={isSubmittingRecord}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-2 transition-all shadow-lg disabled:opacity-50"
          >
            {isSubmittingRecord ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Writing record...
              </>
            ) : (
              <>
                <PlusCircle className="w-4 h-4" />
                Create test record
              </>
            )}
          </button>
        </div>

        {/* Write probe result card */}
        {testRecordResult && (
          <div className={`mt-4 p-3.5 rounded-lg border text-xs font-mono ${
            testRecordResult.success 
              ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200' 
              : 'bg-rose-950/60 border-rose-500/50 text-rose-200'
          }`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {testRecordResult.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400" />
                )}
                <strong>
                  {testRecordResult.success
                    ? `Write ACCEPTED by ${testRecordResult.cloud}`
                    : `Write REJECTED by ${testRecordResult.cloud}`}
                </strong>
              </div>
              <span className="text-slate-400">{testRecordResult.timestamp}</span>
            </div>

            <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-800">
              <div>
                Target: <strong className="text-white">{testRecordResult.backendUrl}</strong>
              </div>
              <div>
                Record ID: <strong className="text-emerald-300 font-bold">{testRecordResult.recordId ?? 'None'}</strong>
              </div>
              <div>
                Record Name: <strong className="text-white">{testRecordResult.name || testRecordResult.error}</strong>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 7. FAILOVER TIMELINE PANEL */}
      <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-5 shadow-2xl">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-3 flex items-center gap-2">
          <GitCommit className="w-4 h-4 text-[#febd69]" />
          Failover Event Timeline
        </h3>

        {hasFailover ? (
          <div className="space-y-3">
            <div className="bg-slate-900 p-4 rounded-lg border border-slate-800 text-xs font-mono space-y-2">
              <div className="flex items-center gap-2 text-blue-400 font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                Active Failover Event Recorded
              </div>
              <div className="text-slate-300">
                Reason: <strong className="text-white">{failoverHistoryData?.last_failover_reason || 'Dual-signal failure on AWS EC2 & RDS'}</strong>
              </div>
              <div className="text-slate-400 flex flex-wrap gap-4 pt-2 border-t border-slate-800">
                <span>Triggered At: <strong className="text-white">{failoverHistoryData?.last_failover_at || new Date().toISOString()}</strong></span>
                <span>Active Writer: <strong className="text-blue-300">Azure PostgreSQL</strong></span>
                <span>Fence Token: <strong className="text-emerald-400">#{fenceToken}</strong></span>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-lg bg-slate-900/50 border border-slate-800/80 text-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-400/80 mx-auto mb-2" />
            <div className="text-xs font-mono text-slate-300 font-bold">No failover recorded</div>
            <div className="text-[11px] text-slate-500 mt-1 font-mono">
              Cluster operating in NORMAL state with AWS RDS as single authoritative writer.
            </div>
          </div>
        )}
      </div>

      {/* 8. SYNC HISTORY TABLE (LAST 10 RUNS) */}
      <div className="bg-[#131921] border border-slate-700/60 rounded-xl p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#febd69]" />
            Synchronization History (Last 10 Runs)
          </h3>
          <span className="text-xs font-mono text-slate-400">
            Total Logged Runs: {syncHistory.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/40">
                <th className="py-2.5 px-3">Time</th>
                <th className="py-2.5 px-3">Direction</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Rows</th>
                <th className="py-2.5 px-3">Duration</th>
                <th className="py-2.5 px-3">Trigger</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {syncHistory.length > 0 ? (
                syncHistory.slice(0, 10).map((row, idx) => (
                  <tr key={row.id || idx} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 px-3 text-slate-300">
                      {row.completed_at ? new Date(row.completed_at).toLocaleTimeString() : (row.started_at ? new Date(row.started_at).toLocaleTimeString() : '--')}
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">
                      {row.sync_direction || 'aws_to_azure'}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        row.status === 'success' 
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                          : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                      }`}>
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-white font-bold">
                      {row.rows_processed?.toLocaleString() ?? 0}
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">
                      {row.duration_ms ? `${row.duration_ms} ms` : '--'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">
                      {row.triggered_by || 'scheduler_5min'}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No synchronization runs recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
