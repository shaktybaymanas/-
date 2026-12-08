"""Rough repair cost estimates and an overall health index for a diagnosis result."""

from __future__ import annotations

from functools import lru_cache
import json
from pathlib import Path


DATA_PATH = Path(__file__).resolve().parent / "data" / "repair_costs.json"
LEVEL_PENALTY = {"high": 34, "medium": 16, "low": 6}
SAFETY_CLASSES = {"brakes", "steering"}


@lru_cache(maxsize=1)
def table() -> dict:
    with DATA_PATH.open(encoding="utf-8") as handle:
        return json.load(handle)


def _round(value: float) -> int:
    step = 5000 if value >= 50000 else 1000
    return int(round(value / step) * step)


def with_drive_guidance(result: dict, estimate: dict) -> dict:
    """Keep travel guidance only when it agrees with the available findings."""
    urgent = any(match.get("level") == "high" for match in result.get("knowledge") or [])
    if estimate.get("basis") == "class" or urgent and estimate.get("drive") != "no":
        return {key: value for key, value in estimate.items() if key != "drive"}
    return estimate


def estimate(result: dict, vehicle: dict | None = None) -> dict | None:
    """Price the most relevant finding. Returns None when nothing points to a repair."""
    data = table()
    factor = data["premium_factor"] if (vehicle or {}).get("make") in data["premium_makes"] else 1.0
    source = None
    for match in result.get("knowledge") or []:
        if match.get("id") in data["knowledge"]:
            source = ("knowledge", match["id"], data["knowledge"][match["id"]])
            break
    if source is None and result.get("confidence") != "low":
        for candidate in result.get("candidates") or []:
            if candidate.get("id") in data["classes"]:
                source = ("class", candidate["id"], data["classes"][candidate["id"]])
                break
    if source is None:
        return None
    kind, key, entry = source
    return with_drive_guidance(result, {
        "basis": kind,
        "key": key,
        "min_kzt": _round(entry["min"] * factor),
        "max_kzt": _round(entry["max"] * factor),
        "days": entry["days"],
        "drive": entry["drive"],
        "premium": factor > 1,
    })


def health(result: dict) -> dict:
    """Score supported findings and leave insufficient evidence unscored."""
    score = 100.0
    reasons = []
    knowledge = result.get("knowledge") or []
    for index, match in enumerate(knowledge[:3]):
        penalty = LEVEL_PENALTY.get(match.get("level"), 10) * (1.0 if index == 0 else 0.5)
        score -= penalty
        reasons.append({"source": match.get("id"), "penalty": round(penalty)})
    dtc = result.get("dtc") or {}
    if dtc.get("found") and dtc.get("code"):
        penalty = 12
        score -= penalty
        reasons.append({"source": dtc["code"], "penalty": penalty})
    candidates = result.get("candidates") or []
    if candidates and not knowledge and result.get("confidence") != "low":
        # Only the text classifier fired: brakes and steering still deserve a visible warning.
        safety = 10 if candidates[0].get("id") in SAFETY_CLASSES else 0
        penalty = 12 + 12 * float(candidates[0].get("score", 0)) + safety
        score -= penalty
        reasons.append({"source": candidates[0].get("id"), "penalty": round(penalty)})
    if not reasons:
        return {"score": None, "level": "unknown", "reasons": []}
    score = max(5, min(100, round(score)))
    urgent = score < 55 or any(match.get("level") == "high" for match in knowledge)
    level = "urgent" if urgent else "attention" if score < 80 else "good"
    return {"score": score, "level": level, "reasons": reasons}
