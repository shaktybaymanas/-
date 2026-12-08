import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from eda import dataset_report, summarize_dataset


class DatasetEdaTest(unittest.TestCase):
    def test_profile_counts_histogram_boundaries_and_quality(self):
        description = " ".join(["word"] * 25)
        samples = {
            "train": [("1", "engine", "toyota camry", description)],
            "validation": [("2", "engine", "toyota camry", description)],
            "test": [("3", "brakes", "", "")],
        }
        before_caps = {("train", "engine"): 4, ("validation", "engine"): 3, ("test", "brakes"): 2}
        report = summarize_dataset(samples, "hash", before_caps)
        self.assertEqual(report["total"], 3)
        self.assertEqual(report["before_caps"]["total"], 9)
        self.assertEqual([bucket["count"] for bucket in report["length_bins"]], [0, 2, 0, 0, 0, 0])
        self.assertEqual(report["quality"]["rows_with_missing_fields"], 1)
        self.assertEqual(report["quality"]["missing_fields"]["description"], 1)
        self.assertEqual(report["quality"]["duplicate_descriptions"], 1)
        self.assertEqual(report["quality"]["group_overlap"], 1)

    def test_refuses_a_report_from_another_archive(self):
        with TemporaryDirectory() as directory:
            metrics = Path(directory) / "metrics.json"
            report = dataset_report()
            self.assertEqual(report["status"], "ready")
            metrics_data = {f"{row['id']}_size": row["count"] for row in report["splits"]}
            metrics_data["model_groups"] = {row["id"]: row["vehicle_groups"] for row in report["splits"]}
            metrics_data["archive_sha256"] = "another-archive"
            metrics.write_text(json.dumps(metrics_data), encoding="utf-8")
            with patch("eda.METRICS_PATH", metrics):
                self.assertEqual(dataset_report(), {"status": "unavailable"})
