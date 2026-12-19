// src/services/scenarioEngine.js
/**
 * DETERMINISTIC SCENARIO ENGINE FOR MULTI-CLOUD AI-OPS
 * 
 * Provides 6 deterministic, reproducible operational scenarios
 * grounded in dataset-calibrated telemetry and failure dynamics.
 */

export const SCENARIOS = {
  NORMAL: {
    id: 'NORMAL',
    name: 'Scenario 1: Normal Steady-State',
    description: 'Fleet operating within baseline distributions. No anomalies or active failovers.',
    state: {
      currentCloud: 'AWS',
      clouds: {
        AWS: {
          cpu: 42,
          memory: 48,
          latency: 48,
          packetLoss: 0.2,
          workloads: 24,
          role: 'PRIMARY'
        },
        Azure: {
          cpu: 28,
          memory: 38,
          latency: 35,
          packetLoss: 0.1,
          workloads: 16,
          role: 'STANDBY'
        },
        GCP: {
          cpu: 22,
          memory: 32,
          latency: 28,
          packetLoss: 0.1,
          workloads: 10,
          role: 'STANDBY / ANALYTICS'
        }
      }
    }
  },

  CPU_SATURATION: {
    id: 'CPU_SATURATION',
    name: 'Scenario 2: AWS CPU Saturation',
    description: 'Ingress burst drives AWS CPU into warning range. Latency drifts above baseline.',
    state: {
      currentCloud: 'AWS',
      clouds: {
        AWS: {
          cpu: 78,
          memory: 66,
          latency: 84,
          packetLoss: 0.6,
          workloads: 24,
          role: 'PRIMARY'
        },
        Azure: {
          cpu: 29,
          memory: 39,
          latency: 36,
          packetLoss: 0.1,
          workloads: 16,
          role: 'STANDBY'
        },
        GCP: {
          cpu: 22,
          memory: 32,
          latency: 28,
          packetLoss: 0.1,
          workloads: 10,
          role: 'STANDBY / ANALYTICS'
        }
      }
    }
  },

  MEMORY_PRESSURE: {
    id: 'MEMORY_PRESSURE',
    name: 'Scenario 3: Severe Memory Pressure',
    description: 'Sustained buffer allocation pushes AWS RAM to 88%. Headroom tightens.',
    state: {
      currentCloud: 'AWS',
      clouds: {
        AWS: {
          cpu: 64,
          memory: 88,
          latency: 76,
          packetLoss: 0.4,
          workloads: 24,
          role: 'PRIMARY'
        },
        Azure: {
          cpu: 28,
          memory: 38,
          latency: 35,
          packetLoss: 0.1,
          workloads: 16,
          role: 'STANDBY'
        },
        GCP: {
          cpu: 22,
          memory: 32,
          latency: 28,
          packetLoss: 0.1,
          workloads: 10,
          role: 'STANDBY / ANALYTICS'
        }
      }
    }
  },

  CRITICAL_DEGRADATION: {
    id: 'CRITICAL_DEGRADATION',
    name: 'Scenario 4: AWS Critical Degradation (Pre-Failure)',
    description: 'Telemetry reproduces dataset failure sequence (latency 260ms, packet loss 4.8%). Failure risk reaches 88%. Failover recommended.',
    state: {
      currentCloud: 'AWS',
      clouds: {
        AWS: {
          cpu: 91,
          memory: 86,
          latency: 268,
          packetLoss: 4.8,
          workloads: 24,
          role: 'PRIMARY'
        },
        Azure: {
          cpu: 31,
          memory: 40,
          latency: 38,
          packetLoss: 0.1,
          workloads: 16,
          role: 'STANDBY (HEALTHY)'
        },
        GCP: {
          cpu: 22,
          memory: 32,
          latency: 28,
          packetLoss: 0.1,
          workloads: 10,
          role: 'STANDBY / ANALYTICS'
        }
      }
    }
  },

  MIGRATION_ACTIVE: {
    id: 'MIGRATION_ACTIVE',
    name: 'Scenario 5: Failover / Migration (AWS → Azure)',
    description: 'Autonomous SkyPilot pipeline draining workloads from degraded AWS host to healthy Azure landing zone.',
    state: {
      currentCloud: 'AWS',
      clouds: {
        AWS: {
          cpu: 82,
          memory: 75,
          latency: 180,
          packetLoss: 3.2,
          workloads: 12, // Workloads mid-drain
          role: 'DRAINING'
        },
        Azure: {
          cpu: 48,
          memory: 56,
          latency: 42,
          packetLoss: 0.2,
          workloads: 28, // Workloads staging
          role: 'TARGET STAGING'
        },
        GCP: {
          cpu: 22,
          memory: 32,
          latency: 28,
          packetLoss: 0.1,
          workloads: 10,
          role: 'STANDBY / ANALYTICS'
        }
      }
    }
  },

  RECOVERY_COMPLETED: {
    id: 'RECOVERY_COMPLETED',
    name: 'Scenario 6: Post-Failover Steady-State',
    description: 'Failover complete. Azure is new primary host running all workloads. AWS reset to idle standby.',
    state: {
      currentCloud: 'Azure',
      clouds: {
        AWS: {
          cpu: 16,
          memory: 28,
          latency: 22,
          packetLoss: 0.05,
          workloads: 0, // Successfully drained
          role: 'STANDBY'
        },
        Azure: {
          cpu: 44,
          memory: 52,
          latency: 40,
          packetLoss: 0.15,
          workloads: 40, // 24 from AWS + 16 existing
          role: 'PRIMARY'
        },
        GCP: {
          cpu: 22,
          memory: 32,
          latency: 28,
          packetLoss: 0.1,
          workloads: 10,
          role: 'STANDBY / ANALYTICS'
        }
      }
    }
  }
};
