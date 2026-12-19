import { useState, useMemo } from 'react';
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
import { 
  TrendingDown, 
  Activity, 
  DollarSign, 
  ShieldCheck, 
  Radio, 
  AlertTriangle,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Database
} from 'lucide-react';

import AttentionBanner from '../ui/AttentionBanner';
import FleetHealthCard from '../ui/FleetHealthCard';
import InvestigationDrawer from '../ui/InvestigationDrawer';
import AnimatedNumber from '../ui/AnimatedNumber';
import InfoTooltip from '../ui/InfoTooltip';
import { BASELINES, PROVENANCE } from '../../services/telemetryBaselines';

export default function OverviewPanel({ 
  data, 
  onTriggerMigration, 
  globalCurrency = 'INR',
  cloudFilter = 'All',
  timeRange = '1h'
}) {
  const [chartMetric, setChartMetric] = useState('cpu'); // 'cpu' | 'memory' | 'latency'
  const [localTimeRange, setLocalTimeRange] = useState(timeRange);
  const [investigationTarget, setInvestigationTarget] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [detailTab, setDetailTab] = useState('telemetry'); // 'telemetry' | 'anomalies'
  const [isDetailsExpanded, setIsDetailsExpanded] = useState(true);

  const { clouds, summary, currentCloud, predictions, incidents = [] } = data;

  // Format currency helper
  const formatCost = (inrValue) => {
    if (globalCurrency === 'USD') {
      const usd = Math.round(inrValue / 84);
      return `$${usd.toLocaleString('en-US')}`;
    }
    return `₹${inrValue.toLocaleString('en-IN')}`;
  };

  // Calculate overall fleet health index (average of monitored clouds)
  const overallFleetHealth = useMemo(() => {
    const awsH = clouds.AWS?.healthScore || 95;
    const azH = clouds.Azure?.healthScore || 98;
    const gcpH = clouds.GCP?.healthScore || 99;
    return Math.round((awsH + azH + gcpH) / 3);
  }, [clouds]);

  const primaryRisk = predictions[currentCloud]?.probability || 6;

  // Compile active actionable alerts directly from single source of truth incidents
  const alerts = useMemo(() => {
    const actionable = incidents.filter(i => i.severity === 'CRITICAL' || i.severity === 'WARNING');
    if (actionable.length > 0) {
      return actionable.map(item => ({
        id: item.id,
        severity: item.severity,
        cloud: item.cloud,
        region: item.region,
        riskScore: predictions[item.cloud]?.probability || (item.severity === 'CRITICAL' ? 88 : 24),
        message: item.title,
        symptom: item.symptom || `${item.metric} observed at ${item.observedValue}`,
        targetCloud: item.targetCloud || (item.cloud === 'AWS' ? 'Azure' : 'AWS'),
        metricType: item.metric,
        value: item.observedValue,
        baselineValue: item.baselineValue,
        deviation: item.deviation,
        probableCause: item.probableCause,
        recommendedAction: item.recommendedAction,
        provenance: item.provenance || PROVENANCE.DERIVED
      }));
    }
    return [];
  }, [incidents, predictions]);

  // Handle drill-down trigger
  const handleOpenInvestigation = (targetDetails) => {
    setInvestigationTarget(targetDetails);
    setIsDrawerOpen(true);
  };

  // Handle cloud card drill-down
  const handleCloudViewDetails = (cloudKey) => {
    const node = clouds[cloudKey];
    handleOpenInvestigation({
      cloud: cloudKey,
      region: node.region,
      metricType: 'Cluster Diagnostic Summary',
      value: `${node.cpu}% CPU / ${node.latency}ms`,
      baselineValue: `${BASELINES.cpu.mean}% CPU / ${BASELINES.latency.mean}ms`,
      deviation: node.cpu > BASELINES.cpu.mean ? `+${Math.round(((node.cpu - BASELINES.cpu.mean) / BASELINES.cpu.mean) * 100)}%` : 'Normal',
      status: node.status,
      severity: node.status === 'Critical' ? 'CRITICAL' : node.status === 'Warning' ? 'WARNING' : 'INFO',
      symptoms: [
        `Active workload container allocation: ${node.workloads} VMs (Capacity: ${node.capacity})`,
        `Average request round-trip latency: ${node.latency}ms (Baseline: ${BASELINES.latency.mean}ms)`,
        `Memory buffer consumption: ${node.memory}% (Baseline: ${BASELINES.memory.mean}%)`,
        `Network transmission loss: ${node.packetLoss}% (Baseline: ${BASELINES.packetLoss.mean}%)`
      ],
      affectedResources: [
        { name: `${cloudKey.toLowerCase()}-core-api-gw`, type: 'API Ingress Gateway', status: node.status },
        { name: `${cloudKey.toLowerCase()}-redis-state-sync`, type: 'Distributed Cache', status: 'Healthy' },
        { name: `${cloudKey.toLowerCase()}-worker-autoscaler`, type: 'Compute Node Pool', status: node.cpu > 70 ? 'Warning' : 'Healthy' }
      ],
      recommendedAction: node.status === 'Critical' 
        ? `Pre-emptively trigger zero-downtime failover to standby cluster (${cloudKey === 'AWS' ? 'Azure' : 'AWS'}).`
        : `Node is operating within safe operational parameters. Continue telemetry monitoring.`,
      targetCloud: cloudKey === 'AWS' ? 'Azure' : 'AWS',
      provenance: PROVENANCE.DATA_CALIBRATED
    });
  };

  // Handle individual metric inspection
  const handleMetricInspect = (cloudKey, metricName, metricValue) => {
    const node = clouds[cloudKey];
    const baseVal = metricName === 'CPU' ? `${BASELINES.cpu.mean}%` 
                  : metricName === 'Memory' ? `${BASELINES.memory.mean}%` 
                  : metricName === 'Latency' ? `${BASELINES.latency.mean}ms` 
                  : 'N/A';
    
    handleOpenInvestigation({
      cloud: cloudKey,
      region: node.region,
      metricType: `${metricName} Diagnostic`,
      value: `${metricValue}${metricName === 'Latency' ? 'ms' : metricName === 'Workloads' ? ' VMs' : '%'}`,
      baselineValue: baseVal,
      deviation: metricName === 'CPU' && metricValue > BASELINES.cpu.mean 
        ? `+${Math.round(((metricValue - BASELINES.cpu.mean) / BASELINES.cpu.mean) * 100)}%`
        : 'Within normal variation',
      status: node.status,
      severity: metricName === 'CPU' && metricValue > 80 ? 'CRITICAL' : node.status === 'Critical' ? 'CRITICAL' : 'WARNING',
      symptoms: [
        `Sampled from reference dataset distribution: ${metricName} observed at ${metricValue}`,
        `Current network packet loss rate: ${node.packetLoss}%`,
        `Active workload container count: ${node.workloads} VMs assigned to cluster`
      ],
      affectedResources: [
        { name: `${cloudKey.toLowerCase()}-telemetry-agent`, type: 'Metrics Collector DaemonSet', status: 'Healthy' },
        { name: `${cloudKey.toLowerCase()}-microservice-mesh`, type: 'Service Mesh Envoy Proxy', status: node.status }
      ],
      recommendedAction: metricValue > 80 
        ? 'Scale node pool horizontally or execute failover to prevent SLO violation.'
        : 'Telemetry operating within acceptable limits.',
      targetCloud: cloudKey === 'AWS' ? 'Azure' : 'AWS',
      provenance: PROVENANCE.DATA_CALIBRATED
    });
  };

  // Prepare correlated multi-cloud chart data
  const chartData = useMemo(() => {
    const pointsCount = 20;
    return Array.from({ length: pointsCount }, (_, idx) => {
      const step = localTimeRange === '15m' ? '45s' : localTimeRange === '24h' ? '1.2h' : '3m';
      const label = idx === pointsCount - 1 ? 'Now' : `-${(pointsCount - 1 - idx)} * ${step}`;
      
      const awsVal = chartMetric === 'cpu' 
        ? clouds.AWS.cpuHistory[idx]?.value || 0
        : chartMetric === 'memory'
        ? clouds.AWS.memoryHistory[idx]?.value || 55
        : clouds.AWS.latencyHistory[idx]?.value || 0;

      const azureVal = chartMetric === 'cpu' 
        ? clouds.Azure.cpuHistory[idx]?.value || 0
        : chartMetric === 'memory'
        ? clouds.Azure.memoryHistory[idx]?.value || 50
        : clouds.Azure.latencyHistory[idx]?.value || 0;

      const gcpVal = chartMetric === 'cpu' 
        ? clouds.GCP.cpuHistory[idx]?.value || 0
        : chartMetric === 'memory'
        ? clouds.GCP.memoryHistory[idx]?.value || 42
        : clouds.GCP.latencyHistory[idx]?.value || 0;

      return {
        time: label,
        AWS: awsVal,
        Azure: azureVal,
        GCP: gcpVal
      };
    });
  }, [clouds, chartMetric, localTimeRange]);

  // Overall multi-cloud health calculation
  const totalWorkloads = clouds.AWS.workloads + clouds.Azure.workloads + clouds.GCP.workloads;
  const costOpportunity = summary.totalCost - summary.totalCostOptimized;

  // Filter clouds according to global context filter
  const visibleCloudKeys = useMemo(() => {
    if (cloudFilter === 'All') return ['AWS', 'Azure', 'GCP'];
    return [cloudFilter];
  }, [cloudFilter]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 w-full select-none">
      
      {/* 1. Attention Banner (Only rendered when there's an actual active alert) */}
      {alerts.length > 0 && (
        <AttentionBanner 
          alerts={alerts}
          onInvestigate={(alert) => handleOpenInvestigation({
            cloud: alert.cloud,
            region: alert.region,
            metricType: alert.metricType,
            value: alert.value,
            baselineValue: alert.baselineValue,
            deviation: alert.deviation,
            status: alert.severity === 'CRITICAL' ? 'Critical' : 'Warning',
            severity: alert.severity,
            symptoms: [alert.symptom],
            probableCause: alert.probableCause,
            recommendedAction: alert.recommendedAction || `Execute automated failover to standby node (${alert.targetCloud}) to guarantee service continuity.`,
            targetCloud: alert.targetCloud,
            provenance: alert.provenance
          })}
          onReviewFailover={(src, tgt) => onTriggerMigration(src, tgt)}
        />
      )}

      {/* 2. Hero Metric: The BIGGEST, BOLDEST Number on the page (Overall Fleet Health Index) */}
      <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-center gap-4 sm:gap-5">
          <div className="p-3 sm:p-3.5 rounded-2xl bg-purple-50 border border-purple-100 text-purple-700 shadow-xs shrink-0">
            <Radio size={24} className="text-purple-600 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded">
                Fleet Operations Core
              </span>
              <span className="text-xs text-slate-500 font-mono">
                Active Host: <span className="font-bold text-purple-700">{currentCloud}</span>
              </span>
            </div>
            <h2 className="text-base sm:text-xl font-bold text-slate-900 tracking-tight mt-1">
              Multi-Cloud Fleet Reliability & Status
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
              Real-time calibrated SLO telemetry streaming across 50 benchmark compute nodes.
              <InfoTooltip term="SLO" />
            </p>
          </div>
        </div>

        {/* Commanding Hero Stat: The Single Most Important Number */}
        <div className="flex items-center gap-6 sm:gap-8 self-stretch md:self-auto justify-between md:justify-end border-t md:border-t-0 md:border-l border-slate-100 md:pl-8 pt-4 md:pt-0">
          <div className="text-left md:text-right">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center md:justify-end gap-1">
              <span>Overall Fleet Health</span>
              <InfoTooltip term="SLO" />
            </span>
            <div className="flex items-baseline md:justify-end gap-1 mt-0.5">
              <span className="text-4xl sm:text-5xl font-black font-mono tracking-tight text-purple-700">
                <AnimatedNumber value={overallFleetHealth} />
              </span>
              <span className="text-sm font-bold text-slate-400 font-mono">/ 100</span>
            </div>
            <span className={`text-[11px] font-bold ${overallFleetHealth >= 80 ? 'text-emerald-700' : overallFleetHealth >= 55 ? 'text-amber-700' : 'text-rose-700'}`}>
              {overallFleetHealth >= 80 ? 'Optimal SLO Compliance' : overallFleetHealth >= 55 ? 'SLO Degradation Warning' : 'Critical Failure Risk'}
            </span>
          </div>

          <div className="text-right pl-4 sm:pl-6 border-l border-slate-100">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
              Failure Risk
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold font-mono tracking-tight mt-0.5">
              <span className={primaryRisk >= 80 ? 'text-rose-600' : primaryRisk >= 50 ? 'text-amber-600' : 'text-emerald-600'}>
                <AnimatedNumber value={primaryRisk} suffix="%" />
              </span>
            </div>
            <span className="text-[10px] font-mono font-semibold text-slate-400 block">
              Gate: 80%
            </span>
          </div>
        </div>
      </div>

      {/* 3. Primary Focus: One row of the 3 Cloud Health Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck size={15} className="text-purple-600" />
              <span>Connected Cloud Clusters</span>
            </h3>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 font-mono bg-white px-3 py-1.5 rounded-lg border border-[#E4E0F5] shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
            <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
            <span>3 Simulated Clusters • 50 Monitored VMs</span>
          </div>
        </div>

        {/* 3 Cloud Cards in a Single Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleCloudKeys.map((cloudKey) => (
            <FleetHealthCard
              key={cloudKey}
              cloudKey={cloudKey}
              data={clouds[cloudKey]}
              isPrimary={currentCloud === cloudKey}
              onViewDetails={handleCloudViewDetails}
              onInspectMetric={handleMetricInspect}
            />
          ))}
        </div>
      </div>

      {/* 4. Condensed 4-Metric Strip (Visually Secondary to the Hero Health Index) */}
      <div className="bg-white border border-[#E4E0F5] rounded-xl p-3 sm:p-4 shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 gap-3 sm:gap-0">
          
          {/* Daily Spend */}
          <div className="px-3 sm:px-4 py-1.5 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-purple-50 text-purple-600 shrink-0 border border-purple-100">
              <DollarSign size={16} />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Daily Spend</span>
              <span className="text-sm sm:text-base font-bold font-mono text-slate-800 tracking-tight">
                <AnimatedNumber value={`${formatCost(summary.totalCost)}/d`} />
              </span>
              <span className="text-[11px] text-slate-500 block truncate font-medium">Target: {formatCost(summary.totalCostOptimized)}</span>
            </div>
          </div>

          {/* Optimization Opportunity */}
          <div className="px-3 sm:px-4 py-1.5 flex items-center gap-3 pt-3 sm:pt-1.5">
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 shrink-0 border border-emerald-100">
              <TrendingDown size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Opportunity</span>
                <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">-31%</span>
              </div>
              <span className="text-sm sm:text-base font-bold font-mono text-slate-800 tracking-tight">
                <AnimatedNumber value={`${formatCost(costOpportunity)}/d`} />
              </span>
              <span className="text-[11px] text-slate-500 block truncate font-medium">Rightsizing 10 Idle VMs</span>
            </div>
          </div>

          {/* Active Workloads */}
          <div className="px-3 sm:px-4 py-1.5 flex items-center gap-3 pt-3 sm:pt-1.5">
            <div className="p-2 rounded-lg bg-cyan-50 text-cyan-600 shrink-0 border border-cyan-100">
              <ShieldCheck size={16} />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block flex items-center gap-1">
                <span>Active Workloads</span>
                <InfoTooltip term="headroom" />
              </span>
              <span className="text-sm sm:text-base font-bold font-mono text-slate-800 tracking-tight">
                <AnimatedNumber value={totalWorkloads} suffix=" VMs" />
              </span>
              <span className="text-[11px] text-slate-500 block truncate font-medium">Across 3 Clouds</span>
            </div>
          </div>

          {/* Failover Status */}
          <div className="px-3 sm:px-4 py-1.5 flex items-center gap-3 pt-3 sm:pt-1.5">
            <div className={`p-2 rounded-lg shrink-0 border ${summary.activeMigrations > 0 ? 'bg-amber-50 text-amber-600 border-amber-200' : 'bg-purple-50 text-purple-600 border-purple-100'}`}>
              <Activity size={16} />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Failover Status</span>
              <span className={`text-sm sm:text-base font-bold font-mono tracking-tight ${summary.activeMigrations > 0 ? 'text-amber-600' : 'text-slate-800'}`}>
                {summary.activeMigrations > 0 ? `${summary.activeMigrations} Migrating` : 'Standby Idle'}
              </span>
              <span className="text-[11px] text-slate-500 block truncate font-medium">
                {summary.activeMigrations > 0 ? 'Workload cutover in progress' : 'Zero active failovers'}
              </span>
            </div>
          </div>

        </div>
      </div>

      {/* 5. Tabbed & Expandable Deep Diagnostics Section */}
      <div className="bg-white border border-[#E4E0F5] rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200">
        {/* Section Header with Tabs and Collapse Toggle */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-[#F8F6FD]/70">
          <div className="flex items-center gap-3">
            <div className="flex bg-slate-100 p-1 rounded-lg border border-[#E4E0F5] text-xs">
              <button
                onClick={() => { setDetailTab('telemetry'); setIsDetailsExpanded(true); }}
                className={`px-3 py-1.5 rounded-md font-bold transition-all duration-150 flex items-center gap-1.5 ${
                  detailTab === 'telemetry' && isDetailsExpanded
                    ? 'bg-purple-600 text-white shadow-xs' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Activity size={14} />
                <span>Correlated Telemetry</span>
              </button>
              <button
                onClick={() => { setDetailTab('anomalies'); setIsDetailsExpanded(true); }}
                className={`px-3 py-1.5 rounded-md font-bold transition-all duration-150 flex items-center gap-1.5 ${
                  detailTab === 'anomalies' && isDetailsExpanded
                    ? 'bg-purple-600 text-white shadow-xs' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <AlertTriangle size={14} />
                <span>Active Anomaly Radar</span>
                {incidents.length > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                    detailTab === 'anomalies' && isDetailsExpanded ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {incidents.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            {/* Metric & Time Controls (only shown when in telemetry tab and expanded) */}
            {isDetailsExpanded && detailTab === 'telemetry' && (
              <div className="flex items-center gap-2">
                <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
                  <button
                    onClick={() => setChartMetric('cpu')}
                    className={`px-2 py-1 rounded font-semibold transition-all duration-150 ${
                      chartMetric === 'cpu' ? 'bg-white text-purple-700 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                    }`}
                  >
                    CPU %
                  </button>
                  <button
                    onClick={() => setChartMetric('memory')}
                    className={`px-2 py-1 rounded font-semibold transition-all duration-150 ${
                      chartMetric === 'memory' ? 'bg-white text-purple-700 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                    }`}
                  >
                    Mem %
                  </button>
                  <button
                    onClick={() => setChartMetric('latency')}
                    className={`px-2 py-1 rounded font-semibold transition-all duration-150 ${
                      chartMetric === 'latency' ? 'bg-white text-purple-700 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                    }`}
                  >
                    Lat ms
                  </button>
                </div>

                <div className="hidden md:flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
                  {['15m', '1h', '24h'].map((tr) => (
                    <button
                      key={tr}
                      onClick={() => setLocalTimeRange(tr)}
                      className={`px-2 py-1 rounded font-semibold transition-all duration-150 ${
                        localTimeRange === tr ? 'bg-white text-purple-700 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                      }`}
                    >
                      {tr}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Expand / Collapse Button */}
            <button
              onClick={() => setIsDetailsExpanded(!isDetailsExpanded)}
              className="p-1.5 rounded-lg bg-white hover:bg-purple-50 text-slate-600 hover:text-purple-700 border border-[#E4E0F5] transition-all duration-150 text-xs flex items-center gap-1 font-semibold shadow-xs"
              title={isDetailsExpanded ? "Collapse Details" : "Expand Details"}
            >
              <span>{isDetailsExpanded ? 'Hide' : 'Expand'}</span>
              {isDetailsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          </div>
        </div>

        {/* Tab Content (Collapsible) */}
        {isDetailsExpanded && (
          <div className="p-5">
            {detailTab === 'telemetry' ? (
              /* Tab 1: Correlated Telemetry Stream */
              <div>
                <div className="mb-2">
                  <h4 className="text-sm font-bold text-slate-900 tracking-wide">
                    Live Correlated Telemetry Stream
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Comparative multi-cloud metrics sampled in real time across AWS, Azure, and GCP.
                  </p>
                </div>

                <div className="h-72 w-full mt-3">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 10, right: 15, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis 
                        dataKey="time" 
                        stroke="#94a3b8" 
                        style={{ fontSize: 11 }} 
                        tickLine={false} 
                      />
                      <YAxis 
                        stroke="#94a3b8" 
                        style={{ fontSize: 11 }} 
                        domain={chartMetric === 'latency' ? ['auto', 'auto'] : [0, 100]}
                        tickLine={false} 
                      />
                      <Tooltip 
                        contentStyle={{ 
                          backgroundColor: '#ffffff', 
                          borderColor: '#E4E0F5',
                          borderRadius: '8px',
                          boxShadow: '0 8px 24px rgba(147, 51, 234, 0.12)'
                        }}
                        labelStyle={{ color: '#475569', fontSize: 12, fontWeight: 600 }}
                        itemStyle={{ fontSize: 12, padding: '2px 0' }}
                        formatter={(val, name) => [
                          `${val}${chartMetric === 'latency' ? 'ms' : '%'}`,
                          `${name} Node`
                        ]}
                      />
                      <Legend 
                        verticalAlign="top" 
                        height={32} 
                        wrapperStyle={{ fontSize: 12, fontWeight: 500, color: '#64748b' }} 
                      />

                      <Line 
                        type="monotone" 
                        dataKey="AWS" 
                        stroke="#f97316" 
                        strokeWidth={2} 
                        dot={false} 
                        activeDot={{ r: 4 }} 
                        name="AWS (us-east-1)" 
                      />
                      <Line 
                        type="monotone" 
                        dataKey="Azure" 
                        stroke="#3b82f6" 
                        strokeWidth={2} 
                        dot={false} 
                        activeDot={{ r: 4 }} 
                        name="Azure (eastus-2)" 
                      />
                      <Line 
                        type="monotone" 
                        dataKey="GCP" 
                        stroke="#f43f5e" 
                        strokeWidth={2} 
                        dot={false} 
                        activeDot={{ r: 4 }} 
                        name="GCP (us-central1)" 
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 mt-2">
                  <span>Sampling: 2.5s pub/sub stream (Calibrated)</span>
                  <span className="font-mono text-slate-700 font-semibold">Primary Host: {currentCloud}</span>
                </div>
              </div>
            ) : (
              /* Tab 2: Active Anomaly Radar */
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 tracking-wide">
                      Active Anomaly Radar
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Live anomalies triaged against reference dataset statistical baselines.
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold bg-purple-50 text-purple-700 border border-purple-200 px-2.5 py-1 rounded shadow-xs">
                    {incidents.length} Triaged Anomalies
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 max-h-[380px] overflow-y-auto pr-1">
                  {incidents.map((incident) => (
                    <div 
                      key={incident.id}
                      onClick={() => handleOpenInvestigation({
                        cloud: incident.cloud,
                        region: incident.region,
                        metricType: incident.title,
                        value: incident.observedValue || incident.value,
                        baselineValue: incident.baselineValue,
                        deviation: incident.deviation,
                        status: incident.severity === 'CRITICAL' ? 'Critical' : incident.severity === 'WARNING' ? 'Warning' : 'Healthy',
                        severity: incident.severity,
                        symptoms: [incident.symptom],
                        probableCause: incident.probableCause,
                        recommendedAction: incident.recommendedAction,
                        targetCloud: incident.targetCloud,
                        provenance: incident.provenance || PROVENANCE.DERIVED
                      })}
                      className="p-3.5 rounded-lg bg-slate-50/70 border border-[#E4E0F5] hover:border-purple-300 hover:bg-purple-50/30 hover:-translate-y-0.5 cursor-pointer transition-all duration-200 shadow-xs group"
                    >
                      <div className="flex items-start justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase ${
                            incident.severity === 'CRITICAL' 
                              ? 'bg-rose-100 text-rose-800 border-rose-200' 
                              : incident.severity === 'WARNING'
                              ? 'bg-amber-100 text-amber-800 border-amber-200'
                              : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          }`}>
                            {incident.severity}
                          </span>
                          <span className="text-xs font-bold text-slate-800 font-mono">
                            {incident.cloud} Node
                          </span>
                        </div>

                        <span className="text-slate-400 text-xs font-mono shrink-0">
                          {incident.time}
                        </span>
                      </div>

                      <h5 className="text-xs font-bold text-slate-900 group-hover:text-purple-700 transition-colors">
                        {incident.title}
                      </h5>
                      
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-2">
                        {incident.symptom || incident.description}
                      </p>

                      <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs">
                        <span className="font-mono text-slate-500 text-[11px] font-medium">
                          Observed: {incident.observedValue || incident.value}
                        </span>
                        <span className="text-xs text-purple-600 font-bold flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                          <span>Investigate</span>
                          <ChevronRight size={13} />
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 mt-3">
                  <span>Automated AI correlation active across 50 reference nodes</span>
                  <button 
                    onClick={() => handleCloudViewDetails(currentCloud)}
                    className="text-purple-600 hover:text-purple-700 font-bold hover:underline"
                  >
                    Inspect Active Host ({currentCloud}) →
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 6. Telemetry Investigation Flyout Drawer */}
      <InvestigationDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        targetData={investigationTarget}
        onTriggerFailover={(src, tgt) => {
          setIsDrawerOpen(false);
          onTriggerMigration(src, tgt);
        }}
      />

      {/* 7. Provenance Footer Notice */}
      <div className="bg-white border border-[#E4E0F5] rounded-xl p-3.5 flex items-center justify-between text-xs text-slate-500 shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
        <div className="flex items-center gap-2">
          <Database size={14} className="text-purple-600 shrink-0" />
          <span className="font-bold text-slate-700">Simulation Grounding Notice:</span>
          <span>Telemetry distributions & anomaly thresholds calibrated from reference datasets (100k samples). Node VM IDs (vm-000 to vm-049) are reference data; AWS/Azure/GCP roles & regions are simulated.</span>
        </div>
        <span className="text-[11px] font-mono text-slate-400 shrink-0">DATA_CALIBRATED</span>
      </div>

    </div>
  );
}
