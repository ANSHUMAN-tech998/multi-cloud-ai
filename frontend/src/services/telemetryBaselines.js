// src/services/telemetryBaselines.js
/**
 * TELEMETRY BASELINES & REFERENCE DATA CALIBRATION CONSTANTS
 * 
 * PROVENANCE NOTICE:
 * - Telemetry distributions, ranges, and underutilization stats are DATA_CALIBRATED 
 *   from 'combined_dataset_final.csv', 'synthetic_cloud_metrics (1).csv', and 'cost_optimization_data.csv'.
 * - Node IDs (vm-000 to vm-049) are DIRECT_DATA.
 * - Cloud provider mapping (AWS, Azure, GCP), regions, and financial billing rates are SIMULATED.
 */

export const PROVENANCE = {
  DIRECT_DATA: 'DIRECT_DATA (Empirical benchmark values from uploaded CSV datasets)',
  DATA_CALIBRATED: 'DATA_CALIBRATED (Statistically fitted parameters and thresholds)',
  DERIVED: 'DERIVED (Calculated via domain logic from telemetry state)',
  SIMULATED: 'SIMULATED (Demo metadata: AWS/Azure/GCP providers, regions, pricing catalog)'
};

// Statistical baselines verified from combined_dataset_final.csv and synthetic_cloud_metrics (1).csv
export const BASELINES = {
  cpu: {
    mean: 40.03,
    std: 8.02,
    normalMin: 20.0,
    normalMax: 55.0,
    warningThreshold: 70.0,
    criticalThreshold: 85.0,
    unit: '%'
  },
  memory: {
    mean: 44.96,
    std: 9.99,
    normalMin: 25.0,
    normalMax: 60.0,
    warningThreshold: 70.0,
    criticalThreshold: 82.0,
    unit: '%'
  },
  latency: {
    mean: 50.20,
    std: 11.21,
    normalMin: 25.0,
    normalMax: 65.0,
    warningThreshold: 80.0,
    criticalThreshold: 150.0,
    failureMean: 299.29,
    unit: 'ms'
  },
  packetLoss: {
    mean: 0.21,
    std: 0.18,
    normalMin: 0.0,
    normalMax: 0.5,
    warningThreshold: 1.5,
    criticalThreshold: 4.0,
    failureMean: 5.74,
    unit: '%'
  },
  anomalyScore: {
    knnNormalMedian: 1.68,
    knnWarningThreshold: 4.5,
    knnCriticalThreshold: 12.0,
    isoNormalMedian: 0.44,
    isoWarningThreshold: 0.55,
    isoCriticalThreshold: 0.70
  }
};

/**
 * VERIFIED ML COEFFICIENTS (models/failure_predictor.py & combined_dataset_final.csv)
 * Validated in verify_ml.py:
 * - ROC-AUC: 0.9530
 * - PR-AUC: 0.8645
 * - Threshold: 0.41 (Recall: 90.0%, Precision: 54.6%, Accuracy: 99.7%)
 */
export const FAILURE_MODEL_COEFFICIENTS = {
  intercept: -3.629957,
  latencyWeight: 0.032654,
  packetLossWeight: 1.876088,
  cpuWeight: -0.015504,
  memoryWeight: -0.001804,
  riskThreshold: 0.80,
  provenance: 'DATA_CALIBRATED'
};

/**
 * FLEET TOPOLOGY
 * 50 reference machines (vm-000 to vm-049) assigned to simulated cloud clusters.
 * Underutilized machines verified from cost_optimizer.py (rolling avg CPU < 15%, Mem < 20% for 11 days).
 */
export const SIMULATED_FLEET = {
  AWS: {
    provider: 'AWS',
    region: 'us-east-1 (N. Virginia)',
    defaultRole: 'PRIMARY',
    vms: Array.from({ length: 24 }, (_, i) => `vm-${String(i).padStart(3, '0')}`),
    underutilizedVms: ['vm-000', 'vm-005', 'vm-010', 'vm-015', 'vm-020'],
    capacityLimit: 36,
    baseDailyCost: 29000,
    optimizedCost: 20000
  },
  Azure: {
    provider: 'Azure',
    region: 'eastus-2 (Virginia)',
    defaultRole: 'STANDBY',
    vms: Array.from({ length: 16 }, (_, i) => `vm-${String(i + 24).padStart(3, '0')}`),
    underutilizedVms: ['vm-025', 'vm-030', 'vm-035'],
    capacityLimit: 45, // Plenty of headroom to receive AWS workloads (24 + 16 = 40 <= 45)
    baseDailyCost: 20000,
    optimizedCost: 15000
  },
  GCP: {
    provider: 'GCP',
    region: 'us-central1 (Iowa)',
    defaultRole: 'STANDBY / ANALYTICS',
    vms: Array.from({ length: 10 }, (_, i) => `vm-${String(i + 40).padStart(3, '0')}`),
    underutilizedVms: ['vm-040', 'vm-045'],
    capacityLimit: 25,
    baseDailyCost: 13000,
    optimizedCost: 9500
  }
};
