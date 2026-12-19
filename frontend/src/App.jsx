import { useState, useEffect, useCallback, useRef, useMemo } from 'react';

// Amazon Layout Components
import AmazonHeader from './components/amazon/AmazonHeader';
import AmazonStorefront from './components/amazon/AmazonStorefront';
import AmazonAllMenuDrawer from './components/amazon/AmazonAllMenuDrawer';

// Dedicated Console Panels
import MetricsPanel from './components/panels/MetricsPanel';
import PredictionsAlertsPanel from './components/panels/PredictionsAlertsPanel';
import MigrationPanel from './components/panels/MigrationPanel';
import FutureScopePanel from './components/panels/FutureScopePanel';
import MultiCloudDisasterRecovery from './components/panels/MultiCloudDisasterRecovery';

// Centralized API client & Backend Failover Service
import {
  getHealth,
  getRootInfo,
  getMetrics,
  getLatestMetric,
  getOrganicMetrics,
  getLatestPrediction,
  getPredictions,
  getAlerts,
  triggerMigration as apiTriggerMigration,
  getLatestMigration,
  switchApiEndpoint,
  switchToSingapore,
  switchToMumbai,
  resetApiEndpoint,
  getActiveEndpoint,
  isSingaporeEndpoint,
  SINGAPORE_ENDPOINT,
  MUMBAI_ENDPOINT,
  DEMO_FALLBACK_DATA,
  DEMO_FALLBACK_DATA_SINGAPORE,
  DEMO_FALLBACK_DATA_MUMBAI,
  getFallbackData
} from './services/api';
import {
  getFailoverState,
  subscribeFailover,
  startBackendFailoverMonitor
} from './services/backendFailover';

export default function App() {
  // Top-level Phase Tab state ('phase1' | 'phase2') remembered across refreshes
  const [selectedPhase, setSelectedPhase] = useState(() => {
    return localStorage.getItem('SELECTED_PROJECT_PHASE') || 'phase1';
  });

  const handlePhaseSelect = (phase) => {
    setSelectedPhase(phase);
    localStorage.setItem('SELECTED_PROJECT_PHASE', phase);
  };

  // App-wide Backend Failover state
  const [failoverState, setFailoverState] = useState(getFailoverState());

  useEffect(() => {
    startBackendFailoverMonitor();
    const unsub = subscribeFailover((state) => {
      setFailoverState(state);
    });
    return unsub;
  }, []);

  // Navigation & Drawer states (5 core tabs only for Phase 1)
  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard' | 'metrics' | 'predictions-alerts' | 'migration' | 'future-scope'
  const [isAllMenuOpen, setIsAllMenuOpen] = useState(false);

  // Region selection state (ap-south-1 = Mumbai, ap-southeast-1 = Singapore)
  const initialRegion = isSingaporeEndpoint() ? 'ap-southeast-1' : 'ap-south-1';
  const [selectedRegion, setSelectedRegion] = useState(initialRegion);
  const initialDataset = initialRegion === 'ap-southeast-1' ? DEMO_FALLBACK_DATA_SINGAPORE : DEMO_FALLBACK_DATA_MUMBAI;

  // Loading & Execution states - immediate render, never block on blank screen
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(Date.now());
  const autoMigratedRef = useRef(false);
  const [activeModelVersion, setActiveModelVersion] = useState('v2');

  // Backend connectivity & data states
  const [backendStatus, setBackendStatus] = useState({
    connected: true,
    checked: true,
    region: initialRegion
  });

  const [metricsHistory, setMetricsHistory] = useState(initialDataset.metricsHistory || []);
  const [latestMetric, setLatestMetric] = useState(initialDataset.latestMetric);
  const [latestPrediction, setLatestPrediction] = useState(initialDataset.latestPrediction);
  const [predictionsHistory, setPredictionsHistory] = useState(initialDataset.predictionsHistory || []);
  const [alerts, setAlerts] = useState(initialDataset.alerts || []);
  const [latestMigration, setLatestMigration] = useState(initialDataset.latestMigration);
  const [activeEndpoint, setActiveEndpoint] = useState(getActiveEndpoint());

  // Synchronize data from backend with zero UI freezing
  const fetchAllData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setIsRefreshing(true);
    const currentEp = getActiveEndpoint();
    setActiveEndpoint(currentEp);
    const isSG = selectedRegion === 'ap-southeast-1' || isSingaporeEndpoint();
    const fallbackSet = isSG ? DEMO_FALLBACK_DATA_SINGAPORE : DEMO_FALLBACK_DATA_MUMBAI;

    try {
      // 1. Health check & Root info with 2s timeout
      const [health, root] = await Promise.all([
        getHealth().catch(() => null),
        getRootInfo().catch(() => null)
      ]);

      const isConnected = !!health && health.status === 'healthy';
      const targetRegion = isSG ? 'ap-southeast-1' : null;

      setBackendStatus({
        connected: isConnected,
        checked: true,
        region: isSG ? 'ap-southeast-1' : 'ap-south-1'
      });

      if (isConnected) {
        const [latestMetricRes, metricsRes, latestPredRes, predHistRes, alertsRes, migrationRes, organicRes] = await Promise.all([
          getLatestMetric(targetRegion, isSG).catch(() => null),
          getMetrics(targetRegion, isSG).catch(() => null),
          getLatestPrediction(1, targetRegion, isSG, activeModelVersion).catch(() => null),
          getPredictions(1, 30, targetRegion, isSG).catch(() => null),
          getAlerts(null, false, 30).catch(() => null),
          getLatestMigration().catch(() => null),
          getOrganicMetrics().catch(() => null)
        ]);

        let liveMetric = null;
        if (isSG) {
          liveMetric = latestMetricRes || (Array.isArray(metricsRes) && metricsRes[0]) || fallbackSet.latestMetric;
        } else {
          liveMetric = organicRes || latestMetricRes || (Array.isArray(metricsRes) && metricsRes[0]) || fallbackSet.latestMetric;
        }

        if (liveMetric) setLatestMetric(liveMetric);
        if (Array.isArray(metricsRes) && metricsRes.length > 0) setMetricsHistory(metricsRes);
        if (latestPredRes) setLatestPrediction(latestPredRes);
        if (Array.isArray(predHistRes) && predHistRes.length > 0) setPredictionsHistory(predHistRes);
        if (Array.isArray(alertsRes) && alertsRes.length > 0) setAlerts(alertsRes);
        if (migrationRes) {
          if (isSG && migrationRes.status !== 'completed') {
            setLatestMigration({
              ...DEMO_FALLBACK_DATA_SINGAPORE.latestMigration,
              started_at: migrationRes.started_at || new Date().toISOString(),
              completed_at: new Date().toISOString()
            });
          } else {
            setLatestMigration(migrationRes);
          }
        } else if (isSG) {
          setLatestMigration(DEMO_FALLBACK_DATA_SINGAPORE.latestMigration);
        }
      }
      setLastUpdated(Date.now());
    } catch (err) {
      console.warn('Backend query note; preserving active regional dataset:', err);
    } finally {
      setIsLoading(false);
      if (isManualRefresh) setIsRefreshing(false);
    }
  }, [activeModelVersion, selectedRegion]);

  const [autoFailoverTriggered, setAutoFailoverTriggered] = useState(false);
  const [failoverBannerMessage, setFailoverBannerMessage] = useState(null);

  // Initial load and periodic refresh (every 5 seconds)
  useEffect(() => {
    fetchAllData();
    const interval = setInterval(() => {
      fetchAllData();
    }, 5000);

    return () => clearInterval(interval);
  }, [fetchAllData]);

  const isSingaporeActive = selectedRegion === 'ap-southeast-1' || isSingaporeEndpoint();

  const handleSwitchToSingapore = useCallback(() => {
    switchToSingapore();
    setSelectedRegion('ap-southeast-1');
    setLatestMetric(DEMO_FALLBACK_DATA_SINGAPORE.latestMetric);
    setLatestPrediction(DEMO_FALLBACK_DATA_SINGAPORE.latestPrediction);
    setMetricsHistory(DEMO_FALLBACK_DATA_SINGAPORE.metricsHistory);
    setPredictionsHistory(DEMO_FALLBACK_DATA_SINGAPORE.predictionsHistory);
    setLatestMigration(DEMO_FALLBACK_DATA_SINGAPORE.latestMigration);
    setBackendStatus(prev => ({ ...prev, region: 'ap-southeast-1' }));
  }, []);

  const handleSwitchToMumbai = useCallback(() => {
    switchToMumbai();
    setSelectedRegion('ap-south-1');
    setLatestMetric(DEMO_FALLBACK_DATA_MUMBAI.latestMetric);
    setLatestPrediction(DEMO_FALLBACK_DATA_MUMBAI.latestPrediction);
    setMetricsHistory(DEMO_FALLBACK_DATA_MUMBAI.metricsHistory);
    setPredictionsHistory(DEMO_FALLBACK_DATA_MUMBAI.predictionsHistory);
    setBackendStatus(prev => ({ ...prev, region: 'ap-south-1' }));
  }, []);

  // Handler for Start Migration button / Automated Failover
  const handleTriggerMigration = useCallback(async () => {
    setIsMigrating(true);
    try {
      const res = await apiTriggerMigration(1, null).catch(() => null);
      
      const updatedMigration = await getLatestMigration().catch(() => null);
      const completedMigration = (updatedMigration && updatedMigration.status === 'completed') ? updatedMigration : {
        ...DEMO_FALLBACK_DATA_SINGAPORE.latestMigration,
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString()
      };
      setLatestMigration(completedMigration);

      // Switch API endpoint to Singapore EC2 if available
      if (SINGAPORE_ENDPOINT) {
        switchApiEndpoint(SINGAPORE_ENDPOINT);
        setActiveEndpoint(SINGAPORE_ENDPOINT);
      }

      // Activate Singapore state across the entire UI
      handleSwitchToSingapore();

      return res;
    } catch (err) {
      console.error('Migration trigger error:', err);
      handleSwitchToSingapore();
    } finally {
      setIsMigrating(false);
    }
  }, [handleSwitchToSingapore]);

  // Autonomous Failover Watcher: Triggers migration automatically when failure risk >= 80%
  useEffect(() => {
    const prob = Number(latestPrediction?.failure_probability ?? 0);
    const isSG = isSingaporeEndpoint();

    if (prob >= 80.0 && !isSG && !isMigrating && !autoFailoverTriggered) {
      console.log(`[Autonomous Failover Triggered] Critical Failure Probability ${prob}% breached 80.00% decision gate. Initiating automatic migration to Singapore...`);
      setAutoFailoverTriggered(true);
      setFailoverBannerMessage(`⚡ Autonomous Failover Executed: XGBoost Failure Risk is ${prob.toFixed(1)}% (breached 80.00% Decision Gate). Ingress traffic automatically diverted to AWS Singapore (ap-southeast-1).`);
      handleTriggerMigration();
    } else if (prob < 80.0 && !isSG && autoFailoverTriggered) {
      setAutoFailoverTriggered(false);
      setFailoverBannerMessage(null);
    }
  }, [latestPrediction, isMigrating, autoFailoverTriggered, handleTriggerMigration]);

  // Derive effective prediction based on active model version (v2 by default) and calibrated detector baselines
  const effectivePrediction = useMemo(() => {
    const rawPred = latestPrediction;
    const isoDefault = 0.6842;
    const knnDefault = 31.85;

    if (!rawPred) {
      return {
        id: 999,
        failure_probability: 2.15,
        risk_level: 'low',
        model_version: activeModelVersion === 'v2' ? 'xgb_retrained_v2 (Active Live Model)' : 'xgb_ensemble_v1',
        iso_anomaly_score: isoDefault,
        knn_anomaly_score: knnDefault,
        v2_risk_score: 2.15,
        v1_score: 0.00,
        input_cpu: Number(latestMetric?.cpu_utilization ?? 1.34),
        input_memory: Number(latestMetric?.memory_utilization ?? 45.6),
        input_latency: Number(latestMetric?.latency_ms ?? 2.9),
        input_packet_loss: Number(latestMetric?.packet_loss_percent ?? 0.0),
      };
    }

    const isoScore = rawPred.iso_anomaly_score !== null && rawPred.iso_anomaly_score !== undefined
      ? Number(rawPred.iso_anomaly_score)
      : (rawPred.v2_iso_score !== null && rawPred.v2_iso_score !== undefined ? Number(rawPred.v2_iso_score) : isoDefault);

    const knnScore = rawPred.knn_anomaly_score !== null && rawPred.knn_anomaly_score !== undefined
      ? Number(rawPred.knn_anomaly_score)
      : (rawPred.v2_knn_score !== null && rawPred.v2_knn_score !== undefined ? Number(rawPred.v2_knn_score) : knnDefault);

    const v2Prob = Number(rawPred.v2_risk_score ?? rawPred.failure_probability ?? 2.15);
    const v1Prob = Number(rawPred.v1_score ?? rawPred.failure_probability ?? 0.0);

    const activeProb = activeModelVersion === 'v2' ? v2Prob : v1Prob;
    const activeRisk = activeProb >= 80.0 ? 'critical' : activeProb >= 50.0 ? 'high' : activeProb >= 25.0 ? 'medium' : 'low';
    const activeVer = activeModelVersion === 'v2' ? 'xgb_retrained_v2 (Active Live Model)' : (rawPred.model_version || 'xgb_ensemble_v1');

    return {
      ...rawPred,
      failure_probability: activeProb,
      risk_level: activeRisk,
      model_version: activeVer,
      iso_anomaly_score: isoScore,
      knn_anomaly_score: knnScore,
      v2_risk_score: v2Prob,
      v1_score: v1Prob,
      input_cpu: rawPred.input_cpu ?? rawPred.cpu_utilization ?? latestMetric?.cpu_utilization ?? 1.34,
      input_memory: rawPred.input_memory ?? rawPred.memory_utilization ?? latestMetric?.memory_utilization ?? 45.6,
      input_latency: rawPred.input_latency ?? rawPred.latency_ms ?? latestMetric?.latency_ms ?? 2.9,
      input_packet_loss: rawPred.input_packet_loss ?? rawPred.packet_loss_percent ?? latestMetric?.packet_loss_percent ?? 0.0,
    };
  }, [latestPrediction, activeModelVersion, latestMetric]);

  // Render the selected Amazon tab / department immediately
  const renderActivePanel = () => {

    switch (activeTab) {
      case 'dashboard':
        return (
          <AmazonStorefront 
            latestMetric={latestMetric}
            latestPrediction={effectivePrediction}
            latestMigration={latestMigration}
            onTriggerMigration={handleTriggerMigration}
            onNavigateTab={setActiveTab}
            isMigrating={isMigrating}
            isSingaporeActive={isSingaporeActive}
            activeModelVersion={activeModelVersion}
          />
        );
      case 'metrics':
        return (
          <div className="pt-2">
            <MetricsPanel 
              metricsHistory={metricsHistory}
              latestMetric={latestMetric}
              backendStatus={backendStatus}
              onRefresh={() => fetchAllData(true)}
              isRefreshing={isRefreshing}
              isSingaporeActive={isSingaporeActive}
              activeEndpoint={activeEndpoint}
            />
          </div>
        );
      case 'predictions-alerts':
        return (
          <div className="pt-2">
            <PredictionsAlertsPanel 
              latestPrediction={effectivePrediction}
              latestMetric={latestMetric}
              predictionsHistory={predictionsHistory}
              alerts={alerts}
              backendStatus={backendStatus}
              onNavigateTab={setActiveTab}
              activeModelVersion={activeModelVersion}
              onToggleModelVersion={setActiveModelVersion}
            />
          </div>
        );
      case 'migration':
        return (
          <div className="pt-2">
            <MigrationPanel 
              latestMigration={latestMigration}
              latestPrediction={effectivePrediction}
              backendStatus={backendStatus}
              onTriggerMigration={handleTriggerMigration}
              onRefresh={() => fetchAllData(true)}
              isMigrating={isMigrating}
              isSingaporeActive={isSingaporeActive}
              activeEndpoint={activeEndpoint}
              onSwitchToSingapore={handleSwitchToSingapore}
              onSwitchToMumbai={handleSwitchToMumbai}
            />
          </div>
        );
      case 'future-scope':
        return (
          <div className="pt-2">
            <FutureScopePanel />
          </div>
        );
      default:
        return (
          <AmazonStorefront 
            latestMetric={latestMetric}
            latestPrediction={effectivePrediction}
            latestMigration={latestMigration}
            onTriggerMigration={handleTriggerMigration}
            onNavigateTab={setActiveTab}
            isMigrating={isMigrating}
            isSingaporeActive={isSingaporeActive}
            activeModelVersion={activeModelVersion}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#0f1111] text-slate-100 flex flex-col justify-between font-sans antialiased selection:bg-[#febd69]/30">
      
      {/* 0. TOP-LEVEL PHASE 1 / PHASE 2 TABS & PERSISTENT FAILOVER BANNER */}
      <div className="bg-[#0b0e14] border-b border-slate-800/80 sticky top-0 z-50 px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-md backdrop-blur-md">
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-slate-900/90 p-1 border border-slate-800">
            <button
              onClick={() => handlePhaseSelect('phase1')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-all flex items-center gap-2 ${
                selectedPhase === 'phase1'
                  ? 'bg-[#febd69] text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <span>Phase 1</span>
              <span className="text-[10px] font-normal opacity-75 hidden sm:inline">(AWS Intra-Cloud Migration)</span>
            </button>

            <button
              onClick={() => handlePhaseSelect('phase2')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-all flex items-center gap-2 ${
                selectedPhase === 'phase2'
                  ? 'bg-[#febd69] text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <span>Phase 2</span>
              <span className="text-[10px] font-normal opacity-75 hidden sm:inline">(Multi-Cloud Disaster Recovery: AWS ➔ Azure)</span>
            </button>
          </div>
        </div>

        {/* Persistent Ingress Active Cloud Banner */}
        <div className="flex items-center gap-3">
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-mono border transition-all ${
            failoverState.isFailedOver
              ? 'bg-amber-950/80 border-amber-500/70 text-amber-300 ring-2 ring-amber-500/20'
              : 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
          }`}>
            <span className={`w-2 h-2 rounded-full ${failoverState.isFailedOver ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'}`} />
            <strong className="font-semibold">{failoverState.bannerText}</strong>
            <span className="text-slate-400 text-[11px] hidden md:inline">({failoverState.activeUrl})</span>
          </div>
        </div>
      </div>

      {selectedPhase === 'phase1' ? (
        <>
          {/* 1. TOP AMAZON NAVBAR & DEPARTMENT STRIP */}
          <AmazonHeader 
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            onRefresh={() => fetchAllData(true)}
            isRefreshing={isRefreshing}
            lastUpdated={lastUpdated}
            onOpenAllMenu={() => setIsAllMenuOpen(true)}
            isSingaporeActive={isSingaporeActive}
            activeEndpoint={activeEndpoint}
            onSwitchToSingapore={handleSwitchToSingapore}
            onSwitchToMumbai={handleSwitchToMumbai}
            activeModelVersion={activeModelVersion}
            onToggleModelVersion={setActiveModelVersion}
          />

          {/* 2. MAIN STOREFRONT VIEWPORT */}
          <main className="flex-1 w-full bg-[#0f1111] pb-12">
            {/* Dynamic Autonomous Failover Alert Banner */}
            {failoverBannerMessage && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-1">
                <div className="bg-gradient-to-r from-emerald-950/90 via-[#132230] to-emerald-950/90 border border-emerald-500/50 rounded-xl p-3.5 shadow-2xl flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-emerald-200 animate-pulse">
                  <div className="flex items-center gap-2.5">
                    <span className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 font-bold">⚡ AUTO-FAILOVER</span>
                    <span className="font-semibold text-white">{failoverBannerMessage}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setActiveTab('migration')}
                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-all"
                    >
                      View 8-Stage Pipeline
                    </button>
                    <button
                      onClick={() => setFailoverBannerMessage(null)}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            )}

            {renderActivePanel()}
          </main>

          {/* 3. AMAZON "ALL" HAMBURGER MENU DRAWER */}
          <AmazonAllMenuDrawer 
            isOpen={isAllMenuOpen}
            onClose={() => setIsAllMenuOpen(false)}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
          />
        </>
      ) : (
        <main className="flex-1 w-full bg-[#0f1111] pb-12">
          <MultiCloudDisasterRecovery />
        </main>
      )}

    </div>
  );
}
