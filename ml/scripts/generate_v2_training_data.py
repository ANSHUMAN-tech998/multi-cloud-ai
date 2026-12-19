"""
Synthetic Cloud Metrics Generator for Failure Prediction v2
===========================================================
Generates live-grounded synthetic telemetry for the AI-Powered Multi-Cloud System.

Features:
- Live-calibrated healthy baseline matching empirical AWS RDS statistics:
    CPU: Mean 1.38% (std 0.55%)
    Memory: Mean 45.67% (std 3.17%)
    Latency: Mean 3.44 ms (std 2.13 ms)
    Packet Loss: Mean 0.00% (std 0.00%)
- 5 Distinct Scenario Types:
    1. Multi-Ramp (Correlated Multi-Metric Degradation)
    2. CPU-Only Saturation
    3. Memory-Only Leak / OOM
    4. Network-Only Degradation (Latency + Packet Loss)
    5. Transient Spikes (Negative Examples / False Alarm Suppression)
- Incident and Machine ID metadata for Time-Block GroupKFold cross-validation.
"""

import os
import numpy as np
import pandas as pd

RANDOM_SEED = 42
np.random.seed(RANDOM_SEED)

N_MACHINES = 60            # 60 machines total
TIMESTEP_MINUTES = 1       # 1 minute per timestep
MINUTES_PER_DAY = 24 * 60
N_TIMESTEPS = 2 * MINUTES_PER_DAY  # 2880 timesteps (2 days) per machine

FAILURE_WINDOW = 30        # 30-minute degradation ramp
PREDICTION_HORIZON = 15    # Label = 1 in 15 min pre-failure window


def generate_healthy_baseline(n_timesteps: int) -> pd.DataFrame:
    """Generates nominal telemetry matching live AWS EC2 empirical baseline."""
    # CPU: normal distribution centered at 1.38%
    cpu = np.clip(np.random.normal(loc=1.38, scale=0.55, size=n_timesteps), 0.5, 12.0)
    
    # Memory: normal distribution centered at 45.67%
    memory = np.clip(np.random.normal(loc=45.67, scale=3.17, size=n_timesteps), 32.0, 58.0)
    
    # Latency: log-normal centered around ~3.44 ms
    latency = np.clip(np.random.lognormal(mean=np.log(3.44), sigma=0.25, size=n_timesteps), 2.0, 20.0)
    
    # Packet Loss: exponential distribution with minimal loss in healthy state
    packet_loss = np.clip(np.random.exponential(scale=0.002, size=n_timesteps), 0.0, 0.1)

    return pd.DataFrame({
        "cpu_percent": cpu,
        "memory_percent": memory,
        "latency_ms": latency,
        "packet_loss_percent": packet_loss,
    })


def inject_scenario_s1_multiramp(df: pd.DataFrame, start_idx: int, ramp_len: int = 30):
    """S1: Correlated multi-metric failure ramp."""
    end_idx = min(start_idx + ramp_len, len(df))
    actual_len = end_idx - start_idx
    ramp = np.linspace(0, 1, actual_len)

    df.loc[start_idx:end_idx - 1, "cpu_percent"] = 1.4 + ramp * (98.0 - 1.4) + np.random.normal(0, 1.5, actual_len)
    df.loc[start_idx:end_idx - 1, "memory_percent"] = 45.0 + ramp * (96.0 - 45.0) + np.random.normal(0, 1.5, actual_len)
    df.loc[start_idx:end_idx - 1, "latency_ms"] = 3.5 + ramp * (550.0 - 3.5) + np.random.normal(0, 8.0, actual_len)
    df.loc[start_idx:end_idx - 1, "packet_loss_percent"] = 0.0 + ramp * (14.0 - 0.0) + np.random.normal(0, 0.2, actual_len)

    return end_idx


def inject_scenario_s2_cpu_only(df: pd.DataFrame, start_idx: int, ramp_len: int = 30):
    """S2: Pure compute saturation without memory or network failure."""
    end_idx = min(start_idx + ramp_len, len(df))
    actual_len = end_idx - start_idx
    ramp = np.linspace(0, 1, actual_len)

    df.loc[start_idx:end_idx - 1, "cpu_percent"] = 1.4 + ramp * (99.5 - 1.4) + np.random.normal(0, 1.0, actual_len)
    # Memory and network remain in healthy ranges
    return end_idx


def inject_scenario_s3_mem_only(df: pd.DataFrame, start_idx: int, ramp_len: int = 30):
    """S3: Pure memory exhaustion / leak (OOM)."""
    end_idx = min(start_idx + ramp_len, len(df))
    actual_len = end_idx - start_idx
    ramp = np.linspace(0, 1, actual_len)

    df.loc[start_idx:end_idx - 1, "memory_percent"] = 45.0 + ramp * (98.5 - 45.0) + np.random.normal(0, 1.0, actual_len)
    # CPU and network remain in healthy ranges
    return end_idx


def inject_scenario_s4_net_degrade(df: pd.DataFrame, start_idx: int, ramp_len: int = 30):
    """S4: Pure network partition / latency + packet loss degradation."""
    end_idx = min(start_idx + ramp_len, len(df))
    actual_len = end_idx - start_idx
    ramp = np.linspace(0, 1, actual_len)

    df.loc[start_idx:end_idx - 1, "latency_ms"] = 3.5 + ramp * (950.0 - 3.5) + np.random.normal(0, 15.0, actual_len)
    df.loc[start_idx:end_idx - 1, "packet_loss_percent"] = 0.0 + ramp * (22.0 - 0.0) + np.random.normal(0, 0.5, actual_len)
    # CPU and memory remain in healthy ranges
    return end_idx


def inject_scenario_s5_transient_spike(df: pd.DataFrame, start_idx: int, spike_duration: int = 2):
    """S5: Brief non-failure spike (NEGATIVE EXAMPLE: label = 0)."""
    end_idx = min(start_idx + spike_duration, len(df))
    actual_len = end_idx - start_idx
    
    # Transient CPU burst
    df.loc[start_idx:end_idx - 1, "cpu_percent"] = np.random.uniform(75.0, 92.0, actual_len)
    # Transient latency spike
    df.loc[start_idx:end_idx - 1, "latency_ms"] = np.random.uniform(45.0, 85.0, actual_len)
    # Immediate recovery at end_idx
    return end_idx


def generate_v2_dataset() -> pd.DataFrame:
    all_traces = []
    
    # Assign scenario types across 60 simulated machines:
    # 0-11: S1 (Multi-Ramp)
    # 12-23: S2 (CPU-Only)
    # 24-35: S3 (Mem-Only)
    # 36-47: S4 (Net-Degrade)
    # 48-55: S5 (Transient Spikes - Negative Examples, label=0)
    # 56-59: Pure Healthy Controls (Zero anomalies)
    
    for i in range(N_MACHINES):
        machine_id = f"vm-{i:03d}"
        df = generate_healthy_baseline(N_TIMESTEPS)
        df["machine_id"] = machine_id
        df["timestep"] = np.arange(N_TIMESTEPS)
        df["timestamp"] = pd.date_range(start="2026-01-01", periods=N_TIMESTEPS, freq=f"{TIMESTEP_MINUTES}min")
        df["failure_within_horizon"] = 0
        df["scenario_type"] = "HEALTHY_BASELINE"
        df["incident_id"] = f"inc-none-{i}"

        # Inject scenarios late enough for clean baseline history
        start_idx = np.random.randint(low=N_TIMESTEPS // 3, high=N_TIMESTEPS - FAILURE_WINDOW - 20)

        if 0 <= i < 12:
            # S1: Multi-Ramp
            fail_idx = inject_scenario_s1_multiramp(df, start_idx, FAILURE_WINDOW)
            label_start = max(0, fail_idx - PREDICTION_HORIZON)
            df.loc[label_start:fail_idx, "failure_within_horizon"] = 1
            df.loc[start_idx:fail_idx, "scenario_type"] = "S1_MULTI_RAMP"
            df["incident_id"] = f"inc-s1-{i}"

        elif 12 <= i < 24:
            # S2: CPU-Only
            fail_idx = inject_scenario_s2_cpu_only(df, start_idx, FAILURE_WINDOW)
            label_start = max(0, fail_idx - PREDICTION_HORIZON)
            df.loc[label_start:fail_idx, "failure_within_horizon"] = 1
            df.loc[start_idx:fail_idx, "scenario_type"] = "S2_CPU_ONLY"
            df["incident_id"] = f"inc-s2-{i}"

        elif 24 <= i < 36:
            # S3: Mem-Only
            fail_idx = inject_scenario_s3_mem_only(df, start_idx, FAILURE_WINDOW)
            label_start = max(0, fail_idx - PREDICTION_HORIZON)
            df.loc[label_start:fail_idx, "failure_within_horizon"] = 1
            df.loc[start_idx:fail_idx, "scenario_type"] = "S3_MEM_ONLY"
            df["incident_id"] = f"inc-s3-{i}"

        elif 36 <= i < 48:
            # S4: Net-Degrade
            fail_idx = inject_scenario_s4_net_degrade(df, start_idx, FAILURE_WINDOW)
            label_start = max(0, fail_idx - PREDICTION_HORIZON)
            df.loc[label_start:fail_idx, "failure_within_horizon"] = 1
            df.loc[start_idx:fail_idx, "scenario_type"] = "S4_NET_DEGRADE"
            df["incident_id"] = f"inc-s4-{i}"

        elif 48 <= i < 56:
            # S5: Transient Spikes (NEGATIVE EXAMPLES: failure_within_horizon = 0)
            inject_scenario_s5_transient_spike(df, start_idx, spike_duration=2)
            # Inject a second spike later
            start_idx_2 = start_idx + 300
            if start_idx_2 < N_TIMESTEPS - 10:
                inject_scenario_s5_transient_spike(df, start_idx_2, spike_duration=1)
            df["scenario_type"] = "S5_TRANSIENT_SPIKE"
            df["incident_id"] = f"inc-s5-{i}"

        # Ensure realistic physical bounds
        df["cpu_percent"] = df["cpu_percent"].clip(0.0, 100.0)
        df["memory_percent"] = df["memory_percent"].clip(0.0, 100.0)
        df["latency_ms"] = df["latency_ms"].clip(0.0, None)
        df["packet_loss_percent"] = df["packet_loss_percent"].clip(0.0, 100.0)

        all_traces.append(df)

    full_df = pd.concat(all_traces, ignore_index=True)
    return full_df


if __name__ == "__main__":
    print("=" * 70)
    print("Generating v2 Synthetic Failure Prediction Dataset (Live-Grounded)")
    print("=" * 70)

    dataset = generate_v2_dataset()

    output_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
    os.makedirs(output_dir, exist_ok=True)
    output_path = os.path.join(output_dir, "failure_prediction_v2_dataset.csv")

    dataset.to_csv(output_path, index=False)
    print(f"Dataset generated and saved to: {output_path}")
    print(f"Total Rows: {len(dataset):,} ({len(dataset['machine_id'].unique())} machines)")
    print(f"Positive Failure Window Rows (y=1): {dataset['failure_within_horizon'].sum():,} ({dataset['failure_within_horizon'].mean() * 100:.2f}%)")
    print(f"Healthy / Negative Rows (y=0): {(dataset['failure_within_horizon'] == 0).sum():,} ({(dataset['failure_within_horizon'] == 0).mean() * 100:.2f}%)")
    
    print("\n--- Scenario Breakdown ---")
    print(dataset["scenario_type"].value_counts().to_string())

    print("\n--- Descriptive Statistics of Healthy Baseline Rows (y=0) ---")
    healthy_df = dataset[dataset["failure_within_horizon"] == 0]
    print(healthy_df[["cpu_percent", "memory_percent", "latency_ms", "packet_loss_percent"]].describe().to_string())
