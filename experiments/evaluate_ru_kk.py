"""Check the shipped model on hand-labelled Russian and Kazakh phrases (runs offline, numpy only).

    python experiments/evaluate_ru_kk.py

The result is saved to data/ru_kk_eval.json and shown on the "О модели" page.
"""

from collections import Counter
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import diagnosis  # noqa: E402


def evaluate():
    items = json.loads((ROOT / "experiments" / "ru_kk_eval.json").read_text(encoding="utf-8"))["items"]
    totals, correct, top3, answered = Counter(), Counter(), Counter(), Counter()
    misses = []
    for item in items:
        language = item["language"]
        totals[language] += 1
        result = diagnosis.diagnose(item["text"])
        ranking = [candidate["id"] for candidate in result.get("candidates") or []]
        if result.get("status") == "ok" and ranking:
            answered[language] += 1
        if ranking[:1] == [item["label"]]:
            correct[language] += 1
        else:
            misses.append({"text": item["text"], "label": item["label"], "predicted": ranking[:1]})
        if item["label"] in ranking[:3]:
            top3[language] += 1
    report = {
        "items": sum(totals.values()),
        "by_language": {
            language: {
                "total": totals[language],
                "answered": answered[language],
                "top1": correct[language],
                "top3": top3[language],
                "accuracy": round(correct[language] / totals[language], 4),
            }
            for language in sorted(totals)
        },
        "misses": misses,
        "note": "42 фразы, написанные вручную; это проверка, а не полноценная оценка качества.",
    }
    return report


if __name__ == "__main__":
    report = evaluate()
    (ROOT / "data" / "ru_kk_eval.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for language, values in report["by_language"].items():
        print(f"{language}: top-1 {values['top1']}/{values['total']}, top-3 {values['top3']}/{values['total']}, "
              f"answered {values['answered']}/{values['total']}")
    for miss in report["misses"]:
        print("miss:", miss)
