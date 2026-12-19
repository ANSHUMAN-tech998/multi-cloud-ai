"""
Step 2: Synthetic Failure Scenario Generator Grounded in Live Statistics.
========================================================================
Generates failure scenarios whose healthy baseline and noise scale are derived
strictly from measured live statistics (Step 1), never from typed numbers.

Label Definition:
    `failure_in_15m` = 1 if the timestep falls within 15 minutes of an actual failure;
    `failure_in_15m` = 0 during normal baseline and during transient spikes.

All rows are strictly flagged:
    `is_synthetic = True`
    `data_source = 'synthetic_grounded_in_live_stats'`
"""

import numpy as np
import pandas as pd
from typing import Dict, Any, List

from ml.retrain.config import (
    BASE_FEATURES,
    PREDICTION_HORIZON_MINUTES,
    SCENARIO_RAMP_MINUTES,
    TRANSIENT_SPIKE_MAX_WINDOWS,
    DEFAULT_RANDOM_SEED,
)


def generate_scenario_telemetry(
    baseline_stats: Dict[str, Any],
    n_machines: int = 40,
    timesteps_per_machine: int = 1440,  # 1 day of 1-minute steps
    random_seed: int = DEFAULT_RANDOM_SEED,
) -> pd.DataFrame:
    """
    Generates synthetic failure dataset strictly parameterized by measured statistics:
    - cpu_mean, cpu_std from Step 1
    - memory_mean, memory_std from Step 1
    - latency_mean, latency_std from Step 1
    - packet_loss_mean, packet_loss_std from Step 1
    """
    np.random.seed(random_seed)

    # Extract measured baseline parameters
    cpu_loc = baseline_stats["cpu_percent"]["mean"]
    cpu_scale = max(baseline_stats["cpu_percent"]["std"], 0.05)
    mem_loc = baseline_stats["memory_percent"]["mean"]
    mem_scale = max(baseline_stats["memory_percent"]["std"], 0.20)
    lat_loc = baseline_stats["latency_ms"]["mean"]
    lat_scale = max(baseline_stats["latency_ms"]["std"], 0.10)
    loss_scale = max(baseline_stats["packet_loss_percent"]["std"], 0.001)

    dfs = []

    for m_idx in range(n_machines):
        machine_id = f"sim-vm-{m_idx:03d}"
        
        # Nominal baseline from measured empirical distributions
        cpu = np.clip(np.random.normal(loc=cpu_loc, scale=cpu_scale, size=timesteps_per_machine), 0.1, 100.0)
        memory = np.clip(np.random.normal(loc=mem_loc, scale=mem_scale, size=timesteps_per_machine), 5.0, 100.0)
        latency = np.clip(np.random.normal(loc=lat_loc, scale=lat_scale, size=timesteps_per_machine), 1.0, 2000.0)
        loss = np.clip(np.random.exponential(scale=loss_scale, size=timesteps_per_machine), 0.0, 100.0)

        df_m = pd.DataFrame({
            "cpu_percent": cpu,
            "memory_percent": memory,
            "latency_ms": latency,
            "packet_loss_percent": loss,
            "failure_in_15m": 0,
            "is_synthetic": True,
            "data_source": "synthetic_grounded_in_live_stats",
            "scenario_type": "healthy_baseline",
            "incident_id": f"incident_none_{m_idx}",
            "machine_id": machine_id,
            "timestep": np.arange(timesteps_per_machine),
        })

        # Inject scenarios across different machines
        scenario_choice = m_idx % 5

        # Calculate safe start timestep for any series length
        min_start = max(1, timesteps_per_machine // 10)
        max_start = max(min_start + 1, timesteps_per_machine - SCENARIO_RAMP_MINUTES - 5)

        # 1. Correlated Multi-Metric Ramp (S1)
        if scenario_choice == 0:
            start_t = np.random.randint(min_start, max_start) if max_start > min_start else 0
            ramp_len = min(SCENARIO_RAMP_MINUTES, timesteps_per_machine)
            end_t = min(start_t + ramp_len, timesteps_per_machine)
            actual_len = end_t - start_t
            ramp = np.linspace(0, 1, actual_len)

            df_m.loc[start_t:end_t - 1, "cpu_percent"] = cpu_loc + ramp * (98.5 - cpu_loc) + np.random.normal(0, 1.0, actual_len)
            df_m.loc[start_t:end_t - 1, "memory_percent"] = mem_loc + ramp * (96.0 - mem_loc) + np.random.normal(0, 1.0, actual_len)
            df_m.loc[start_t:end_t - 1, "latency_ms"] = lat_loc + ramp * (550.0 - lat_loc) + np.random.normal(0, 5.0, actual_len)
            df_m.loc[start_t:end_t - 1, "packet_loss_percent"] = ramp * 14.5 + np.random.normal(0, 0.2, actual_len)
            df_m.loc[start_t:end_t - 1, "scenario_type"] = "S1_multiramp"
            df_m.loc[start_t:end_t - 1, "incident_id"] = f"incident_s1_{m_idx}"

            # Label = 1 in the 15-minute window preceding failure
            label_start = max(start_t, end_t - PREDICTION_HORIZON_MINUTES)
            df_m.loc[label_start:end_t - 1, "failure_in_15m"] = 1

        # 2. CPU Saturation Only (S2)
        elif scenario_choice == 1:
            start_t = np.random.randint(min_start, max_start) if max_start > min_start else 0
            ramp_len = min(SCENARIO_RAMP_MINUTES, timesteps_per_machine)
            end_t = min(start_t + ramp_len, timesteps_per_machine)
            actual_len = end_t - start_t
            ramp = np.linspace(0, 1, actual_len)

            df_m.loc[start_t:end_t - 1, "cpu_percent"] = cpu_loc + ramp * (99.5 - cpu_loc) + np.random.normal(0, 0.8, actual_len)
            df_m.loc[start_t:end_t - 1, "scenario_type"] = "S2_cpu_only"
            df_m.loc[start_t:end_t - 1, "incident_id"] = f"incident_s2_{m_idx}"

            label_start = max(start_t, end_t - PREDICTION_HORIZON_MINUTES)
            df_m.loc[label_start:end_t - 1, "failure_in_15m"] = 1

        # 3. Memory Exhaustion Only (S3)
        elif scenario_choice == 2:
            start_t = np.random.randint(min_start, max_start) if max_start > min_start else 0
            ramp_len = min(SCENARIO_RAMP_MINUTES, timesteps_per_machine)
            end_t = min(start_t + ramp_len, timesteps_per_machine)
            actual_len = end_t - start_t
            ramp = np.linspace(0, 1, actual_len)

            df_m.loc[start_t:end_t - 1, "memory_percent"] = mem_loc + ramp * (98.5 - mem_loc) + np.random.normal(0, 0.8, actual_len)
            df_m.loc[start_t:end_t - 1, "scenario_type"] = "S3_mem_only"
            df_m.loc[start_t:end_t - 1, "incident_id"] = f"incident_s3_{m_idx}"

            label_start = max(start_t, end_t - PREDICTION_HORIZON_MINUTES)
            df_m.loc[label_start:end_t - 1, "failure_in_15m"] = 1

        # 4. Network Degradation Only (S4)
        elif scenario_choice == 3:
            start_t = np.random.randint(min_start, max_start) if max_start > min_start else 0
            ramp_len = min(SCENARIO_RAMP_MINUTES, timesteps_per_machine)
            end_t = min(start_t + ramp_len, timesteps_per_machine)
            actual_len = end_t - start_t
            ramp = np.linspace(0, 1, actual_len)

            df_m.loc[start_t:end_t - 1, "latency_ms"] = lat_loc + ramp * (480.0 - lat_loc) + np.random.normal(0, 5.0, actual_len)
            df_m.loc[start_t:end_t - 1, "packet_loss_percent"] = ramp * 12.0 + np.random.normal(0, 0.2, actual_len)
            df_m.loc[start_t:end_t - 1, "scenario_type"] = "S4_net_degrade"
            df_m.loc[start_t:end_t - 1, "incident_id"] = f"incident_s4_{m_idx}"

            label_start = max(start_t, end_t - PREDICTION_HORIZON_MINUTES)
            df_m.loc[label_start:end_t - 1, "failure_in_15m"] = 1

        # 5. Transient Spikes / Negative Examples (S5) - Recovers within <= 3 windows, label = 0
        elif scenario_choice == 4:
            for _ in range(np.random.randint(5, 12)):
                max_spike_t = max(5, timesteps_per_machine - TRANSIENT_SPIKE_MAX_WINDOWS - 5)
                min_spike_t = min(2, max_spike_t // 2)
                spike_t = np.random.randint(min_spike_t, max_spike_t) if max_spike_t > min_spike_t else 0
                spike_dur = np.random.randint(1, TRANSIENT_SPIKE_MAX_WINDOWS + 1)
                spike_end = min(spike_t + spike_dur, timesteps_per_machine)

                spike_type = np.random.choice(["cpu", "latency", "both"])
                if spike_type in ("cpu", "both"):
                    df_m.loc[spike_t:spike_end - 1, "cpu_percent"] = np.random.uniform(70.0, 92.0)
                if spike_type in ("latency", "both"):
                    df_m.loc[spike_t:spike_end - 1, "latency_ms"] = np.random.uniform(150.0, 380.0)

                df_m.loc[spike_t:spike_end - 1, "scenario_type"] = "S5_transient_spike"
                # Label remains explicitly 0 (Negative Example - False Alarm Suppression)
                df_m.loc[spike_t:spike_end - 1, "failure_in_15m"] = 0

        # Clip all features to physical ranges
        df_m["cpu_percent"] = np.clip(df_m["cpu_percent"], 0.0, 100.0)
        df_m["memory_percent"] = np.clip(df_m["memory_percent"], 0.0, 100.0)
        df_m["latency_ms"] = np.clip(df_m["latency_ms"], 0.5, 5000.0)
        df_m["packet_loss_percent"] = np.clip(df_m["packet_loss_percent"], 0.0, 100.0)

        dfs.append(df_m)

    combined_df = pd.concat(dfs, ignore_index=True)
    return combined_df
