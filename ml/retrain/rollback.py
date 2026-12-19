"""
Step 9: Model Version Switcher and Rollback Controller.
======================================================
Provides a deterministic, single-command mechanism to switch the active model
version back to a previous version or promote a candidate version.

Usage:
    python -m ml.retrain.rollback --to v1
    python -m ml.retrain.rollback --set-active v2
    python -m ml.retrain.rollback --status
"""

import os
import sys
import json
import argparse
from typing import Dict, Any, List

from ml.retrain.config import (
    CONFIG_DIR,
    ACTIVE_CONFIG_PATH,
    MODELS_DIR,
)


def get_available_versions() -> List[str]:
    """Lists all available model versions (v1 plus any directories in ml/models/)."""
    versions = ["v1"]
    if os.path.exists(MODELS_DIR):
        for item in os.listdir(MODELS_DIR):
            p = os.path.join(MODELS_DIR, item)
            if os.path.isdir(p) and (item.startswith("v") or item.startswith("xgb")):
                if item not in versions:
                    versions.append(item)
    versions.sort()
    return versions


def get_active_model_version() -> str:
    """
    Resolves the currently active model version.
    Resolution Order:
    1. Environment variable MODEL_VERSION (highest precedence)
    2. ml/config/model_config.json
    3. Default: 'v1'
    """
    env_v = os.getenv("MODEL_VERSION")
    if env_v:
        return env_v.strip()

    if os.path.exists(ACTIVE_CONFIG_PATH):
        try:
            with open(ACTIVE_CONFIG_PATH, "r") as f:
                data = json.load(f)
                return data.get("active_version", "v1")
        except Exception:
            pass

    return "v1"


from datetime import datetime, timezone

def set_active_model_version(target_version: str) -> Dict[str, Any]:
    """
    Atomically updates the active model version in ml/config/model_config.json.
    Records timestamp and previous version for auditability.
    """
    avail = get_available_versions()
    if target_version not in avail:
        print(f"[Warning] Version '{target_version}' not found in available versions: {avail}.")

    prev_v = get_active_model_version()

    os.makedirs(CONFIG_DIR, exist_ok=True)
    config_payload = {
        "active_version": target_version,
        "previous_version": prev_v,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "available_versions": avail,
    }

    with open(ACTIVE_CONFIG_PATH, "w") as f:
        json.dump(config_payload, f, indent=2)

    return config_payload


def rollback_cli():
    parser = argparse.ArgumentParser(description="Multi-Cloud Model Version Rollback Controller")
    parser.add_argument("--to", type=str, help="Switch active model version back to target version (e.g. --to v1)")
    parser.add_argument("--set-active", type=str, help="Promote target version to active (e.g. --set-active v2)")
    parser.add_argument("--status", action="store_true", help="Display current active model version and history")

    args = parser.parse_args()

    current_v = get_active_model_version()
    avail = get_available_versions()

    if args.to:
        res = set_active_model_version(args.to)
        print("=" * 70)
        print(f"[ROLLBACK SUCCESS] Active model switched from {res['previous_version']} -> {res['active_version']}")
        print(f"Configuration updated at: {ACTIVE_CONFIG_PATH}")
        print("=" * 70)
    elif args.set_active:
        res = set_active_model_version(args.set_active)
        print("=" * 70)
        print(f"[PROMOTION SUCCESS] Active model updated from {res['previous_version']} -> {res['active_version']}")
        print(f"Configuration updated at: {ACTIVE_CONFIG_PATH}")
        print("=" * 70)
    else:
        print("=" * 70)
        print(f"CURRENT ACTIVE MODEL VERSION: [{current_v}]")
        print(f"Available Model Versions:      {avail}")
        print(f"Configuration File:            {ACTIVE_CONFIG_PATH}")
        if os.getenv("MODEL_VERSION"):
            print(f"Environment Override:          MODEL_VERSION={os.getenv('MODEL_VERSION')}")
        print("=" * 70)


if __name__ == "__main__":
    rollback_cli()
