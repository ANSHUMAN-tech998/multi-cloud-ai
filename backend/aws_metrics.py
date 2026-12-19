"""
AWS Metrics Collector Entrypoint.
Imports and runs the live CloudWatch metrics collection pipeline from app.cloud.aws_metrics.
"""

import os
import sys

# Ensure backend root is on path
backend_dir = os.path.dirname(os.path.abspath(__file__))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.cloud.aws_metrics import main

if __name__ == "__main__":
    main()
