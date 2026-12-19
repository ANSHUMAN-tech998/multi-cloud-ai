
import pandas as pd

MINUTES_PER_DAY = 24 * 60

def check_cost_optimization(usage_history: pd.DataFrame, cpu_threshold=15, mem_threshold=20, days_threshold=3):
    """
    Flags machines whose rolling average CPU and memory usage stays below
    threshold for a sustained window (days_threshold), rather than requiring
    every single reading to pass -- avoids false resets from normal noise.
    """
    results = []
    window_size = int(days_threshold * MINUTES_PER_DAY)

    for machine_id, group in usage_history.groupby("machine_id"):
        group = group.sort_values("timestamp").reset_index(drop=True)

        if len(group) < window_size:
            results.append({
                "machine_id": machine_id, "flagged": False,
                "avg_cpu": group["cpu_percent"].mean(),
                "avg_mem": group["memory_percent"].mean(),
                "longest_underutilized_run_days": None
            })
            continue

        rolling_cpu = group["cpu_percent"].rolling(window=window_size).mean()
        rolling_mem = group["memory_percent"].rolling(window=window_size).mean()
        underutilized_windows = (rolling_cpu < cpu_threshold) & (rolling_mem < mem_threshold)

        results.append({
            "machine_id": machine_id,
            "flagged": bool(underutilized_windows.any()),
            "avg_cpu": group["cpu_percent"].mean(),
            "avg_mem": group["memory_percent"].mean(),
            "longest_underutilized_run_days": round(underutilized_windows.sum() / MINUTES_PER_DAY, 1)
        })

    return pd.DataFrame(results)
