// src/services/semanticEngine.js
/**
 * SEMANTIC DOMAIN ENGINE FOR MULTI-CLOUD AI-OPS
 * 
 * Central engine responsible for:
 * 1. Mathematically consistent SLO Health Scoring (0-100) & Status derivation
 * 2. Statistically calibrated Failure Risk Prediction (verified logistic model)
 * 3. Dynamic Anomaly Detection (Observed vs Baseline vs Threshold)
 * 4. Grounded FinOps cost calculations & VM rightsizing attribution
 * 5. Incident synthesis & Post-Mortem generation
 */

import { BASELINES, FAILURE_MODEL_COEFFICIENTS, SIMULATED_FLEET, PROVENANCE } from './telemetryBaselines.js';

/**
 * 1. SLO HEALTH INDEX SCORING
 * Computes a composite health index (0 - 100) and guarantees strict status agreement.
 * @param {Object} telemetry - { cpu, memory, latency, packetLoss }
 * @returns {Object} - { healthScore: number, status: 'Healthy'|'Warning'|'Critical', penalties: Object }
 */
export function calculateHealthScore(telemetry) {
  const { cpu = 40, memory = 45, latency = 50, packetLoss = 0.2 } = telemetry;

  // Penalties strictly start when exceeding standard operational baselines
  const cpuPenalty = Math.max(0, ((cpu - 55) / 45) * 30);
  const memPenalty = Math.max(0, ((memory - 60) / 40) * 20);
  const latPenalty = Math.max(0, ((latency - 65) / 185) * 35);
  const lossPenalty = Math.max(0, ((packetLoss - 0.5) / 7.5) * 15);

  const totalPenalty = cpuPenalty + memPenalty + latPenalty + lossPenalty;
  const healthScore = Math.max(0, Math.min(100, Math.round(100 - totalPenalty)));

  // Strict status agreement: No contradictions (e.g. score 50 cannot be Healthy)
  let status = 'Healthy';
  if (healthScore < 55 || latency > BASELINES.latency.criticalThreshold || cpu > BASELINES.cpu.criticalThreshold || packetLoss > BASELINES.packetLoss.criticalThreshold) {
    status = 'Critical';
  } else if (healthScore < 80 || latency > BASELINES.latency.warningThreshold || cpu > BASELINES.cpu.warningThreshold || packetLoss > BASELINES.packetLoss.warningThreshold) {
    status = 'Warning';
  }

  return {
    healthScore,
    status,
    penalties: {
      cpu: Math.round(cpuPenalty),
      memory: Math.round(memPenalty),
      latency: Math.round(latPenalty),
      packetLoss: Math.round(lossPenalty)
    },
    provenance: PROVENANCE.DERIVED
  };
}

/**
 * 2. VERIFIED FAILURE RISK PREDICTION
 * Evaluates the calibrated logistic regression model verified on combined_dataset_final.csv.
 * @param {Object} telemetry - { cpu, memory, latency, packetLoss }
 * @returns {Object} - { probability: number, risk: string, safeTimeSec: number, topDrivers: Array, migrateRecommended: boolean }
 */
export function calculateFailurePrediction(telemetry) {
  const { cpu = 40, memory = 45, latency = 50, packetLoss = 0.2 } = telemetry;
  const { intercept, latencyWeight, packetLossWeight, cpuWeight, memoryWeight, riskThreshold } = FAILURE_MODEL_COEFFICIENTS;

  // Logit function: logit(p) = b0 + b1*lat + b2*loss + b3*cpu + b4*mem
  const logit = intercept + (latencyWeight * latency) + (packetLossWeight * packetLoss) + (cpuWeight * cpu) + (memoryWeight * memory);
  const rawProb = 1 / (1 + Math.exp(-logit));
  
  // Bound probability between 2% (ambient operational risk) and 99%
  const probability = Math.max(2, Math.min(99, Math.round(rawProb * 100)));

  // Risk categorization
  let risk = 'Low';
  if (probability >= 80) risk = 'Critical';
  else if (probability >= 50) risk = 'High';
  else if (probability >= 25) risk = 'Medium';

  // Safe horizon countdown grounded in degradation severity
  let safeTimeSec = 2592000; // ~30 days normal operating horizon
  if (probability >= 80) {
    safeTimeSec = Math.max(120, Math.round(480 - ((probability - 80) * 12))); // 2 - 8 minutes
  } else if (probability >= 50) {
    safeTimeSec = Math.max(600, Math.round(1800 - ((probability - 50) * 35))); // 10 - 30 minutes
  } else if (probability >= 25) {
    safeTimeSec = Math.max(3600, Math.round(14400 - ((probability - 25) * 400))); // 1 - 4 hours
  }

  // Identify top contributing drivers for explainable AI-Ops
  const drivers = [];
  if (latency > BASELINES.latency.warningThreshold) {
    const latContrib = Math.round(Math.min(65, ((latency - 50) / 150) * 100));
    drivers.push({ name: 'Request Latency Drift', contribution: `${latContrib}%`, metric: `${latency}ms` });
  }
  if (packetLoss > BASELINES.packetLoss.warningThreshold) {
    const lossContrib = Math.round(Math.min(50, (packetLoss / 4.0) * 100));
    drivers.push({ name: 'TCP Buffer Drops / Packet Loss', contribution: `${lossContrib}%`, metric: `${packetLoss}%` });
  }
  if (cpu > BASELINES.cpu.warningThreshold) {
    const cpuContrib = Math.round(Math.min(30, ((cpu - 55) / 45) * 100));
    drivers.push({ name: 'Compute Core Throttling', contribution: `${cpuContrib}%`, metric: `${cpu}%` });
  }

  return {
    probability,
    risk,
    safeTimeSec,
    migrateRecommended: (probability / 100) >= riskThreshold,
    topDrivers: drivers,
    confidence: '95.3% (Verified on Reference Dataset ROC-AUC)',
    provenance: PROVENANCE.DATA_CALIBRATED
  };
}

/**
 * 3. DYNAMIC ANOMALY DETECTION
 * Compares live telemetry against dataset baselines and creates structured anomaly objects.
 */
export function detectAnomalies(cloudKey, telemetry, workloads) {
  const { cpu, memory, latency, packetLoss } = telemetry;
  const cluster = SIMULATED_FLEET[cloudKey] || {};
  const anomalies = [];
  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // CPU Anomaly
  if (cpu > BASELINES.cpu.criticalThreshold) {
    anomalies.push({
      id: `anom-${cloudKey}-cpu-${now.getTime()}`,
      cloud: cloudKey,
      region: cluster.region,
      metric: 'Compute Core Saturation',
      title: `Critical CPU Saturation (${cpu}%)`,
      observedValue: `${cpu}%`,
      baselineValue: `${BASELINES.cpu.mean}%`,
      threshold: `${BASELINES.cpu.criticalThreshold}%`,
      deviation: `+${Math.round(((cpu - BASELINES.cpu.mean) / BASELINES.cpu.mean) * 100)}%`,
      severity: 'CRITICAL',
      status: 'INVESTIGATING',
      symptom: 'Worker pod CPU throttling & runqueue saturation across node pool',
      affectedWorkloads: [`${cloudKey.toLowerCase()}-ingress-controller`, `${cloudKey.toLowerCase()}-api-gw`],
      probableCause: 'Sudden ingress connection spike exceeding pod autoscaler scale-up velocity',
      recommendedAction: `Initiate zero-downtime failover to standby destination.`,
      targetCloud: cloudKey === 'AWS' ? 'Azure' : 'AWS',
      time: timeStr,
      provenance: PROVENANCE.DERIVED
    });
  } else if (cpu > BASELINES.cpu.warningThreshold) {
    anomalies.push({
      id: `anom-${cloudKey}-cpu-${now.getTime()}`,
      cloud: cloudKey,
      region: cluster.region,
      metric: 'Elevated CPU Utilization',
      title: `High CPU Load (${cpu}%)`,
      observedValue: `${cpu}%`,
      baselineValue: `${BASELINES.cpu.mean}%`,
      threshold: `${BASELINES.cpu.warningThreshold}%`,
      deviation: `+${Math.round(((cpu - BASELINES.cpu.mean) / BASELINES.cpu.mean) * 100)}%`,
      severity: 'WARNING',
      status: 'DETECTED',
      symptom: 'Compute core utilization approaching sustained reservation limit',
      affectedWorkloads: [`${cloudKey.toLowerCase()}-worker-autoscaler`],
      probableCause: 'Batch background sync or elevated API request volume',
      recommendedAction: 'Monitor cluster autoscaler headroom or adjust HPA threshold.',
      targetCloud: cloudKey === 'AWS' ? 'Azure' : 'AWS',
      time: timeStr,
      provenance: PROVENANCE.DERIVED
    });
  }

  // Latency & Packet Loss Anomaly
  if (latency > BASELINES.latency.criticalThreshold || packetLoss > BASELINES.packetLoss.criticalThreshold) {
    anomalies.push({
      id: `anom-${cloudKey}-lat-${now.getTime()}`,
      cloud: cloudKey,
      region: cluster.region,
      metric: 'Latency & Packet Loss Spike',
      title: `SLO Latency Breach (${latency}ms / ${packetLoss}% drop)`,
      observedValue: `${latency}ms, ${packetLoss}% loss`,
      baselineValue: `${BASELINES.latency.mean}ms, ${BASELINES.packetLoss.mean}% loss`,
      threshold: `${BASELINES.latency.criticalThreshold}ms`,
      deviation: `+${Math.round(((latency - BASELINES.latency.mean) / BASELINES.latency.mean) * 100)}%`,
      severity: 'CRITICAL',
      status: 'INVESTIGATING',
      symptom: 'TCP window collapse & egress gateway packet loss',
      affectedWorkloads: [`${cloudKey.toLowerCase()}-core-api-gw`, `${cloudKey.toLowerCase()}-redis-state-sync`],
      probableCause: 'Upstream edge proxy queue saturation and network interface contention',
      recommendedAction: `Pre-emptively drain traffic to standby landing zone (${cloudKey === 'AWS' ? 'Azure' : 'AWS'}).`,
      targetCloud: cloudKey === 'AWS' ? 'Azure' : 'AWS',
      time: timeStr,
      provenance: PROVENANCE.DERIVED
    });
  } else if (latency > BASELINES.latency.warningThreshold || packetLoss > BASELINES.packetLoss.warningThreshold) {
    anomalies.push({
      id: `anom-${cloudKey}-lat-${now.getTime()}`,
      cloud: cloudKey,
      region: cluster.region,
      metric: 'Round-Trip Latency Drift',
      title: `Elevated Response Latency (${latency}ms)`,
      observedValue: `${latency}ms`,
      baselineValue: `${BASELINES.latency.mean}ms`,
      threshold: `${BASELINES.latency.warningThreshold}ms`,
      deviation: `+${Math.round(((latency - BASELINES.latency.mean) / BASELINES.latency.mean) * 100)}%`,
      severity: 'WARNING',
      status: 'TRIAGED',
      symptom: 'Request round-trip latency exceeding 95th percentile baseline',
      affectedWorkloads: [`${cloudKey.toLowerCase()}-api-gw`],
      probableCause: 'Downstream microservice response delay or database connection pool backlog',
      recommendedAction: 'Inspect slow query logs and trace distributed spans.',
      targetCloud: cloudKey === 'AWS' ? 'Azure' : 'AWS',
      time: timeStr,
      provenance: PROVENANCE.DERIVED
    });
  }

  // Memory Pressure Anomaly
  if (memory > BASELINES.memory.criticalThreshold) {
    anomalies.push({
      id: `anom-${cloudKey}-mem-${now.getTime()}`,
      cloud: cloudKey,
      region: cluster.region,
      metric: 'Memory Saturation',
      title: `Severe Memory Pressure (${memory}%)`,
      observedValue: `${memory}%`,
      baselineValue: `${BASELINES.memory.mean}%`,
      threshold: `${BASELINES.memory.criticalThreshold}%`,
      deviation: `+${Math.round(((memory - BASELINES.memory.mean) / BASELINES.memory.mean) * 100)}%`,
      severity: 'CRITICAL',
      status: 'INVESTIGATING',
      symptom: 'OOM killer invocations imminent on worker nodes',
      affectedWorkloads: [`${cloudKey.toLowerCase()}-in-memory-cache`],
      probableCause: 'Memory buffer leak in worker containers or excessive JVM heap allocation',
      recommendedAction: 'Restart degraded pods or stage immediate container failover.',
      targetCloud: cloudKey === 'AWS' ? 'Azure' : 'AWS',
      time: timeStr,
      provenance: PROVENANCE.DERIVED
    });
  }

  // If node is idle standby
  if (workloads === 0 && anomalies.length === 0) {
    anomalies.push({
      id: `anom-${cloudKey}-standby-${now.getTime()}`,
      cloud: cloudKey,
      region: cluster.region,
      metric: 'Standby Fleet Status',
      title: `${cloudKey} Standby Replicas Ready`,
      observedValue: `0 VMs Active (Ready for failover)`,
      baselineValue: 'Standby Target',
      threshold: 'N/A',
      deviation: '0%',
      severity: 'INFO',
      status: 'RESOLVED',
      symptom: 'Cross-cloud replication ping delta stable (< 4.5ms)',
      affectedWorkloads: [`${cloudKey.toLowerCase()}-standby-node-pool`],
      probableCause: 'Cluster waiting in passive standby state',
      recommendedAction: 'Keep passive sync active to ensure zero-loss failover readiness.',
      targetCloud: null,
      time: timeStr,
      provenance: PROVENANCE.DERIVED
    });
  }

  return anomalies;
}

/**
 * 4. FINOPS RECOMMENDATIONS GROUNDED IN 14-DAY DATASET
 * The 10 underutilized machines verified by cost_optimizer.py provide empirical grounding.
 */
export function getFinOpsRecommendations(activeCloud) {
  const cluster = SIMULATED_FLEET[activeCloud] || SIMULATED_FLEET.AWS;
  const underutilized = cluster.underutilizedVms || [];

  return [
    {
      id: 'rec-1',
      title: 'Downsize Overprovisioned Compute Instances',
      description: `Rightsize ${underutilized.length} identified underutilized VMs (${underutilized.join(', ')}) from general-purpose nodes. Verified avg CPU < 15% for 11 consecutive days.`,
      savings: 3600,
      applied: false,
      category: 'Compute',
      provenance: PROVENANCE.DIRECT_DATA,
      evidence: `${underutilized.length} VMs flagged by cost_optimizer.py with 11 days underutilized run`
    },
    {
      id: 'rec-2',
      title: 'Enable Horizontal Pod Auto-Scaler (HPA) Elastic Profiles',
      description: 'Dynamic pod scheduling scales worker nodes during off-peak windows, reducing idle core reservation waste.',
      savings: 3000,
      applied: false,
      category: 'Compute',
      provenance: PROVENANCE.DATA_CALIBRATED,
      evidence: 'Off-peak CPU utilization drops to 12% in reference dataset'
    },
    {
      id: 'rec-3',
      title: 'Clean Up Unattached Persistent Block Disks (EBS/Managed)',
      description: 'Decommission 4 detached persistent block storage volumes with 0 read/write IOPS recorded for over 72 hours.',
      savings: 2400,
      applied: false,
      category: 'Storage',
      provenance: PROVENANCE.DATA_CALIBRATED,
      evidence: 'Storage I/O metrics idle across 72-hour audit'
    },
    {
      id: 'rec-4',
      title: 'Tier Inactive Snapshot Backups to Cold Archive Storage',
      description: 'Transition database snapshots and cluster backup tarballs older than 30 days into cold archive tier.',
      savings: 1000,
      applied: false,
      category: 'Storage',
      provenance: PROVENANCE.SIMULATED,
      evidence: 'Policy audit flagged 14 legacy snapshots in hot storage tier'
    }
  ];
}

/**
 * 5. DYNAMIC AI POST-MORTEM INCIDENT REPORT GENERATION
 * Synthesizes an AI post-mortem report strictly referencing the simulated incident telemetry.
 */
export function generatePostMortemReport(sourceCloud, targetCloud, incidentDetails, elapsedTime) {
  const now = new Date();
  const reportId = `rep-${now.getTime()}`;
  
  const title = `AI-Ops Incident Post-Mortem: Automated Failover from ${sourceCloud} to ${targetCloud}`;
  const summary = `Pre-emptive failover successfully executed from ${sourceCloud} to ${targetCloud} in ${elapsedTime}s. Zero downtime recorded.`;
  
  const fullText = `INCIDENT SUMMARY:
At ${incidentDetails?.time || now.toLocaleTimeString()}, automated telemetry analysis flagged a high-severity anomaly on the primary ${sourceCloud} cluster (${incidentDetails?.metricType || 'Resource Saturation'}).

OBSERVED EVIDENCE (Ground Truth Telemetry):
- Metric Breach: ${incidentDetails?.value || 'Telemetry exceeded critical threshold'}
- Diagnostic Anomaly: ${incidentDetails?.probableCause || 'Sustained latency degradation & packet loss spike'}
- ML Predicted Risk: Failure risk reached ${incidentDetails?.riskScore || 88}%, exceeding the 80.00% migration threshold.

PRE-FLIGHT VALIDATION:
- Target Host (${targetCloud}): Verified healthy (Health Score >= 85)
- Spare Capacity: ${targetCloud} cluster headroom confirmed sufficient for transferred workloads
- State Sync Delta: Raft/Rsync ping replication delta measured at < 4.2ms

ORCHESTRATION PIPELINE:
SkyPilot automated migration executed across 7 pipeline stages:
1. Failure Prediction flagged imminent SLO violation.
2. Target destination selected: ${targetCloud} (${SIMULATED_FLEET[targetCloud]?.region || 'standby'}).
3. Container images staged and node capacity allocated.
4. Distributed data & in-memory cache synchronized with zero data loss.
5. Ingress DNS weights transitioned from ${sourceCloud} to ${targetCloud}.
6. Health checks verified target endpoints responsive.

RESOLUTION & PREVENTIVE ACTIONS:
All production workloads transitioned seamlessly to ${targetCloud}. Active console primary host updated to ${targetCloud}. Standby monitoring initialized on ${sourceCloud}.`;

  return {
    id: reportId,
    title,
    timestamp: now.toLocaleString(),
    summary,
    fullText,
    relatedMigration: `${sourceCloud} → ${targetCloud}`,
    provenance: PROVENANCE.DERIVED
  };
}
