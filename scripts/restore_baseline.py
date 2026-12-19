#!/usr/bin/env python3
"""
CLI entry point to execute restore_baseline() from repository root.
Usage: python scripts/restore_baseline.py
"""

import sys
import os
from pathlib import Path
from dotenv import load_dotenv

root_dir = Path(__file__).resolve().parents[1]
backend_dir = root_dir / "backend"
sys.path.insert(0, str(backend_dir))
load_dotenv(backend_dir / ".env")

from app.services.restore_baseline import restore_baseline

if __name__ == "__main__":
    result = restore_baseline()
    print("Baseline Restoration Result:")
    import json
    print(json.dumps(result, indent=2))
