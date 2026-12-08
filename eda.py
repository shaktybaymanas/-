"""Summarize the selected NHTSA splits used to fit and evaluate the symptom model."""

import json
from collections import Counter
from statistics import mean, median

from diagnosis import CLASSES, DATA_DIRECTORY, SOURCE_NAME, SOURCE_URL


REPORT_PATH = DATA_DIRECTORY / "dataset_eda.json"
METRICS_PATH = DATA_DIRECTORY / "model_metrics.json"
DATA_PERIOD = "2020–2024"
SPLITS = ("train", "validation", "test")
ROW_FIELDS = ("complaint_id", "component", "vehicle_group", "description")
LENGTH_BINS = ((0, 24), (25, 49), (50, 99), (100, 149), (150, 199), (200, None))


def class_distribution(counts):
    categories = []
    for category in sorted(CLASSES):
        by_split = {split: counts.get((split, category), 0) for split in SPLITS}
        categories.append({"id": category, **by_split, "total": sum(by_split.values())})
    return categories


def summarize_dataset(samples, archive_sha256, before_caps):
    """Profile the cleaned complaint tuples without retaining any data rows."""
    rows = [row for split in SPLITS for row in samples[split]]
    missing_fields = Counter(dict.fromkeys(ROW_FIELDS, 0))
    missing_rows = 0
    descriptions = set()
    duplicate_descriptions = 0
    lengths = []
    for row in rows:
        missing = [field for field, value in zip(ROW_FIELDS, row) if not value.strip()]
        missing_fields.update(missing)
        missing_rows += bool(missing)
        description = row[3].strip()
        if description:
            duplicate_descriptions += description in descriptions
            descriptions.add(description)
            lengths.append(len(description.split()))

    class_counts = Counter((split, row[1]) for split in SPLITS for row in samples[split])
    group_sets = {split: {row[2] for row in samples[split] if row[2].strip()} for split in SPLITS}
    group_memberships = Counter(group for groups in group_sets.values() for group in groups)
    pool_classes = class_distribution(before_caps)

    return {
        "status": "ready",
        "source_name": SOURCE_NAME,
        "source_url": SOURCE_URL,
        "archive_sha256": archive_sha256,
        "data_period": DATA_PERIOD,
        "language": "en",
        "total": len(rows),
        "splits": [
            {"id": split, "count": len(samples[split]), "vehicle_groups": len(group_sets[split])}
            for split in SPLITS
        ],
        "classes": [{**row, "label": CLASSES[row["id"]]["label"]} for row in class_distribution(class_counts)],
        "before_caps": {
            "total": sum(before_caps.values()),
            "splits": {split: sum(row[split] for row in pool_classes) for split in SPLITS},
            "classes": pool_classes,
        },
        "quality": {
            "duplicate_descriptions": duplicate_descriptions,
            "missing_fields": dict(missing_fields),
            "rows_with_missing_fields": missing_rows,
            "group_overlap": sum(count > 1 for count in group_memberships.values()),
        },
        "length_bins": [
            {"min": lower, "max": upper, "count": sum(lower <= length and (upper is None or length <= upper)
                                                       for length in lengths)}
            for lower, upper in LENGTH_BINS
        ],
        "length_summary": {
            "min": min(lengths), "median": median(lengths), "mean": round(mean(lengths), 1), "max": max(lengths),
        } if lengths else None,
    }


def write_dataset_report(report):
    REPORT_PATH.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def matches_model(report, metrics):
    """Ensure the bundled EDA describes the model's archived data and split sizes."""
    if not isinstance(report, dict) or report.get("status") != "ready" or not isinstance(metrics, dict):
        return False
    if not metrics.get("archive_sha256") or report.get("archive_sha256") != metrics["archive_sha256"]:
        return False
    splits = report.get("splits")
    model_groups = metrics.get("model_groups")
    if not isinstance(splits, list) or len(splits) != len(SPLITS) or not isinstance(model_groups, dict):
        return False
    return all(isinstance(row, dict) and row.get("id") == split
               and isinstance(row.get("count"), int) and row["count"] == metrics.get(f"{split}_size")
               and row.get("vehicle_groups") == model_groups.get(split)
               for split, row in zip(SPLITS, splits))


def dataset_report():
    try:
        report = json.loads(REPORT_PATH.read_text(encoding="utf-8"))
        metrics = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
        if matches_model(report, metrics):
            return report
    except (OSError, ValueError):
        pass
    return {"status": "unavailable"}
