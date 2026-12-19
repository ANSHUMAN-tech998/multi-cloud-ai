"""
Tests for ML predictor missing metrics validation, detector calibration, and config settings.
"""
import unittest
import os
import json
from fastapi.testclient import TestClient
from app.main import app
from app.ml.predictor import predict_failure
from app.services.scoring import score_instance

class TestPredictionsAndCalibration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_missing_metrics_rejection_in_predictor(self):
        """Verify that predictor strictly rejects missing telemetry features without imputation."""
        # Missing network_latency_ms / latency_ms
        incomplete_features = {
            "cpu_percent": 55.0,
            "memory_percent": 65.0,
            "packet_loss_percent": 1.0,
        }
        with self.assertRaises(ValueError) as ctx:
            predict_failure(incomplete_features, allow_imputation=False)
        self.assertIn("Missing required telemetry metric(s)", str(ctx.exception))
        self.assertIn("latency_ms", str(ctx.exception))

    def test_missing_metrics_in_scoring_service(self):
        """Verify that score_instance skips scoring on missing metrics."""
        incomplete_telemetry = {
            "cpu_usage": 40.0,
            # missing memory_usage, latency, packet_loss
        }
        result = score_instance(1, incomplete_telemetry, allow_imputation=False)
        self.assertEqual(result["status"], "skipped")
        self.assertIn("Missing required telemetry metric(s)", result["reason"])
        self.assertIsNone(result["prediction"])

    def test_calibration_file_structure(self):
        """Verify that calibration.json is valid and percentiles are monotonically non-decreasing."""
        calibration_path = os.path.join(os.path.dirname(__file__), "..", "app", "ml", "calibration.json")
        self.assertTrue(os.path.exists(calibration_path), "backend/app/ml/calibration.json must exist")
        
        with open(calibration_path, "r") as f:
            calib = json.load(f)
        
        self.assertIn("isolation_forest", calib)
        self.assertIn("knn", calib)
        self.assertGreater(calib.get("sample_size", 0), 0)
        
        for detector in ["isolation_forest", "knn"]:
            p = calib[detector]
            self.assertIn("p5", p)
            self.assertIn("p50", p)
            self.assertIn("p95", p)
            self.assertIn("p99", p)
            self.assertLessEqual(p["p5"], p["p50"])
            self.assertLessEqual(p["p50"], p["p95"])
            self.assertLessEqual(p["p95"], p["p99"])

    def test_config_settings_endpoint(self):
        """Verify GET /api/config/settings returns live settings."""
        response = self.client.get("/api/config/settings")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("FAILOVER_RISK_THRESHOLD", data)
        self.assertIn("FAILOVER_DEBOUNCE_SECONDS", data)
        self.assertIsInstance(data["FAILOVER_RISK_THRESHOLD"], (int, float))
        self.assertEqual(data["FAILOVER_RISK_THRESHOLD"], 80.0)

    def test_predictions_calibration_endpoint(self):
        """Verify GET /api/predictions/calibration returns detector calibration metadata."""
        response = self.client.get("/api/predictions/calibration")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("isolation_forest", data)
        self.assertIn("knn", data)
        self.assertIn("p95", data["isolation_forest"])
        self.assertIn("p95", data["knn"])

if __name__ == '__main__':
    unittest.main()
