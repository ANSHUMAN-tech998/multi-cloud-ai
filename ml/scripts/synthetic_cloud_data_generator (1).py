"""
Synthetic Cloud Metrics Generator
==================================
Generates CPU, Memory, Latency, and Packet Loss time-series data for the
AI-Powered Multi-Cloud Management System's Failure Prediction Module.

This matches the exact scenario described in the project proposal:
    CPU = 96%, Memory = 92%, Latency Increasing, Packet Loss Increasing
    -> Failure Probability = 94%

Why synthetic instead of a public dataset:
    Public traces (Alibaba, Google Cluster Trace) don't cleanly provide
    all four proposal features (CPU, Memory, Latency, Packet Loss) together
    with reliable failure labels. This generator produces exactly the
    features the proposal needs, with labels you fully control.

Output: a CSV with one row per (machine_id, timestamp) containing the four
metrics plus a binary `failure_within_horizon` label, ready for Isolation
Forest (unsupervised screening) + XGBoost (supervised verification) training.
"""

import numpy as np
import pandas as pd

# ----------------------------
# Configuration (tune freely)
# ----------------------------
# GRANULARITY DECISION: 1 timestep = 1 minute of real time.
# This matches AWS CloudWatch / Azure Monitor / GCP Monitoring's default
# 1-minute metric resolution, so any real monitoring data you plug in later
# lines up with this dataset without re-deriving thresholds.
TIMESTEP_MINUTES = 1
MINUTES_PER_DAY = 24 * 60

N_MACHINES = 50          # number of simulated machines/instances

# Failure-prediction dataset: short duration, because a degradation ramp
# plays out over minutes-to-hours, not days. ~2 days of 1-minute data.
N_TIMESTEPS = 2 * MINUTES_PER_DAY        # 2880 timesteps = 2 days

FAILURE_EVENT_COUNT = 25 # how many failure buildups to inject across all machines
FAILURE_WINDOW = 30      # ramp duration in timesteps (30 min ramp to failure)
PREDICTION_HORIZON = 15  # label pre-failure if failure occurs within 15 min (real lead time)
RANDOM_SEED = 42

# Cost-optimization dataset: needs enough real duration for a rolling
# "underutilized for N days" rule to mean something. Generate separately
# via generate_cost_optimization_dataset() below - don't reuse the
# failure-prediction dataset for this, its duration is too short.
COST_OPT_DAYS = 14
COST_OPT_TIMESTEPS = COST_OPT_DAYS * MINUTES_PER_DAY

np.random.seed(RANDOM_SEED)


def generate_normal_baseline(n_timesteps: int) -> pd.DataFrame:
    """Healthy machine behavior: metrics hover in a normal range with small noise."""
    cpu = np.clip(np.random.normal(loc=40, scale=8, size=n_timesteps), 5, 70)
    memory = np.clip(np.random.normal(loc=45, scale=10, size=n_timesteps), 5, 75)
    latency = np.clip(np.random.normal(loc=50, scale=10, size=n_timesteps), 10, 100)  # ms
    packet_loss = np.clip(np.random.normal(loc=0.2, scale=0.15, size=n_timesteps), 0, 1)  # %

    return pd.DataFrame({
        "cpu_percent": cpu,
        "memory_percent": memory,
        "latency_ms": latency,
        "packet_loss_percent": packet_loss,
    })


def inject_failure_ramp(df: pd.DataFrame, start_idx: int, ramp_len: int) -> pd.DataFrame:
    """
    Overwrites a window of `ramp_len` rows starting at `start_idx` with a
    degradation pattern matching the proposal's example:
    CPU -> 96%, Memory -> 92%, Latency and Packet Loss steadily increasing.
    """
    end_idx = min(start_idx + ramp_len, len(df))
    actual_len = end_idx - start_idx
    ramp = np.linspace(0, 1, actual_len)  # 0 = start of degradation, 1 = peak (failure point)

    df.loc[start_idx:end_idx - 1, "cpu_percent"] = 40 + ramp * (96 - 40) + np.random.normal(0, 2, actual_len)
    df.loc[start_idx:end_idx - 1, "memory_percent"] = 45 + ramp * (92 - 45) + np.random.normal(0, 2, actual_len)
    df.loc[start_idx:end_idx - 1, "latency_ms"] = 50 + ramp * (400 - 50) + np.random.normal(0, 10, actual_len)
    df.loc[start_idx:end_idx - 1, "packet_loss_percent"] = 0.2 + ramp * (8 - 0.2) + np.random.normal(0, 0.3, actual_len)

    # clip to realistic bounds
    df["cpu_percent"] = df["cpu_percent"].clip(0, 100)
    df["memory_percent"] = df["memory_percent"].clip(0, 100)
    df["latency_ms"] = df["latency_ms"].clip(0, None)
    df["packet_loss_percent"] = df["packet_loss_percent"].clip(0, 100)

    return df, end_idx  # end_idx = the actual "failure" timestep


def label_pre_failure_window(df: pd.DataFrame, failure_idx: int, horizon: int) -> pd.DataFrame:
    """Marks rows within `horizon` steps BEFORE a failure event as positive (1)."""
    if "failure_within_horizon" not in df.columns:
        df["failure_within_horizon"] = 0

    start = max(0, failure_idx - horizon)
    df.loc[start:failure_idx, "failure_within_horizon"] = 1
    return df


def generate_machine_trace(machine_id: str, n_timesteps: int, inject_failure: bool) -> pd.DataFrame:
    df = generate_normal_baseline(n_timesteps)
    df["machine_id"] = machine_id
    df["timestep"] = np.arange(n_timesteps)
    # Real-world timestamp, so this lines up with anything Anshuman's live
    # metrics script produces (both should emit one row per minute).
    df["timestamp"] = pd.date_range(start="2026-01-01", periods=n_timesteps, freq=f"{TIMESTEP_MINUTES}min")
    df["failure_within_horizon"] = 0

    if inject_failure:
        # pick a random point late enough in the trace to fit a full ramp + horizon
        latest_start = n_timesteps - FAILURE_WINDOW - 5
        start_idx = np.random.randint(low=n_timesteps // 4, high=max(latest_start, n_timesteps // 4 + 1))
        df, failure_idx = inject_failure_ramp(df, start_idx, FAILURE_WINDOW)
        df = label_pre_failure_window(df, failure_idx, PREDICTION_HORIZON)

    return df


def generate_full_dataset() -> pd.DataFrame:
    all_traces = []
    # decide which machines get a failure event injected
    failure_machine_indices = set(
        np.random.choice(N_MACHINES, size=min(FAILURE_EVENT_COUNT, N_MACHINES), replace=False)
    )

    for i in range(N_MACHINES):
        machine_id = f"vm-{i:03d}"
        inject_failure = i in failure_machine_indices
        trace = generate_machine_trace(machine_id, N_TIMESTEPS, inject_failure)
        all_traces.append(trace)

    full_df = pd.concat(all_traces, ignore_index=True)
    return full_df


def generate_cost_optimization_dataset() -> pd.DataFrame:
    """
    Separate, longer-duration dataset for the cost-optimization module.
    No failure injection here - just realistic utilization patterns over
    COST_OPT_DAYS, so a rolling "underutilized for 3 days" rule has enough
    real history to evaluate against.
    """
    traces = []
    for i in range(N_MACHINES):
        machine_id = f"vm-{i:03d}"
        df = generate_normal_baseline(COST_OPT_TIMESTEPS)
        # Make some machines persistently underutilized, to give the
        # rightsizing rule something real to detect.
        if i % 5 == 0:  # every 5th machine is chronically underused
            df["cpu_percent"] = np.clip(np.random.normal(8, 3, COST_OPT_TIMESTEPS), 0, 20)
            df["memory_percent"] = np.clip(np.random.normal(15, 5, COST_OPT_TIMESTEPS), 0, 30)
        df["machine_id"] = machine_id
        df["timestamp"] = pd.date_range(start="2026-01-01", periods=COST_OPT_TIMESTEPS, freq=f"{TIMESTEP_MINUTES}min")
        traces.append(df)
    return pd.concat(traces, ignore_index=True)


if __name__ == "__main__":
    dataset = generate_full_dataset()

    print(f"Generated dataset shape: {dataset.shape}")
    print(f"Failure-labeled rows: {dataset['failure_within_horizon'].sum()} "
          f"({dataset['failure_within_horizon'].mean() * 100:.2f}% of rows)")
    print("\nSample of a normal window:")
    print(dataset[dataset['failure_within_horizon'] == 0].sample(3))
    print("\nSample of a pre-failure window:")
    print(dataset[dataset['failure_within_horizon'] == 1].sample(min(3, dataset['failure_within_horizon'].sum())))

    dataset.to_csv("failure_prediction_data.csv", index=False)
    print("\nSaved to failure_prediction_data.csv")

    # --- Cost-optimization dataset ---
    cost_dataset = generate_cost_optimization_dataset()
    cost_dataset.to_csv('cost_optimization_data.csv', index=False)
    print(f"\nCost-optimization dataset shape: {cost_dataset.shape}")  # expect (1008000, 6)
    print("Saved to cost_optimization_data.csv")
