"""Offline vehicle catalog and bilingual symptom triage rules."""

from __future__ import annotations

from functools import lru_cache
import json
from pathlib import Path
import re
import unicodedata


DATA_PATH = Path(__file__).resolve().parent / "data" / "car_knowledge.json"
SEVERITY = {"high": 2, "medium": 1, "low": 0}
URGENT = {
    "ru": {"high": "Высокая", "medium": "Средняя", "low": "Низкая"},
    "kk": {"high": "Жоғары", "medium": "Орташа", "low": "Төмен"},
}
NEGATIVE_PREFIX = re.compile(r"\b(?:без|нет|не)\s+$")
NEGATIVE_SUFFIX = re.compile(r"^\s+(?:не\s+наблюда\w*|не\s+слыш\w*|жоқ)\b")


def _normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).casefold().replace("ё", "е")
    return " ".join(text.split())


def _identity(text: str) -> str:
    return "".join(character for character in _normalize(text) if character.isalnum())


@lru_cache(maxsize=1)
def _load() -> dict:
    with DATA_PATH.open(encoding="utf-8") as source:
        return json.load(source)


@lru_cache(maxsize=1)
def _vehicle_index() -> dict:
    return {
        _identity(alias): entry
        for entry in _load()["vehicles"]
        for alias in (entry["make"], *entry.get("aliases", []))
    }


def catalog() -> list[dict]:
    return [
        {"make": item["make"], "models": list(item["models"]), "aliases": list(item.get("aliases", []))}
        for item in _load()["vehicles"]
    ]


def stats() -> dict[str, int]:
    data = _load()
    return {
        "makes": len(data["vehicles"]),
        "models": sum(len(item["models"]) for item in data["vehicles"]),
        "symptom_groups": len(data["rules"]),
    }


def lookup_profile(vehicle: dict | None) -> dict | None:
    """Identify a make/model and expose powertrain only for unambiguous entries."""
    if not vehicle:
        return None
    make = _vehicle_index().get(_identity(vehicle.get("make", "")))
    if not make:
        return None
    model_key = _identity(vehicle.get("model", ""))
    model_key = make.get("model_aliases", {}).get(model_key, model_key)
    model = next((name for name in make["models"] if _identity(name) == model_key), None)
    if not model:
        return None
    powertrain = make.get("powertrains", {}).get(model, make.get("powertrain"))
    return {"make": make["make"], "model": model, "powertrain": powertrain}


@lru_cache(maxsize=1)
def _compiled_rules() -> tuple:
    return tuple(
        (
            rule,
            _compile_patterns(rule["patterns"]),
            {key: _compile_patterns(value) for key, value in rule.get("profile_patterns", {}).items()},
        )
        for rule in _load()["rules"]
    )


def _compile_patterns(patterns: list[str]) -> tuple[re.Pattern, ...]:
    return tuple(re.compile(rf"(?<!\w)(?:{pattern})(?!\w)") for pattern in patterns)


def _confirmed(text: str, match: re.Match) -> bool:
    return not (
        NEGATIVE_PREFIX.search(text[max(0, match.start() - 16):match.start()])
        or NEGATIVE_SUFFIX.match(text[match.end():])
    )


def diagnose_symptoms(text: str, vehicle: dict | None = None, language: str = "ru") -> list[dict]:
    symptoms = _normalize(text)
    if not symptoms:
        return []
    language = language if language in URGENT else "ru"
    profile = lookup_profile(vehicle)
    powertrain = profile["powertrain"] if profile else None
    matches = []
    for rule, patterns, profile_patterns in _compiled_rules():
        applies_to = rule.get("powertrains")
        if powertrain and applies_to and powertrain not in applies_to:
            continue
        hits = sum(
            any(_confirmed(symptoms, match) for match in pattern.finditer(symptoms))
            for pattern in (*patterns, *profile_patterns.get(powertrain, ()))
        )
        if hits:
            rank = (SEVERITY[rule["level"]], hits, rule.get("priority", 0), bool(powertrain and applies_to))
            matches.append((rank, rule))

    matches.sort(key=lambda item: item[0], reverse=True)
    return [
        {
            "id": rule["id"],
            "system": _load()["systems"][rule["system"]][language],
            "level": rule["level"],
            "urgency": URGENT[language][rule["level"]],
            "title": rule[language]["title"],
            "causes": list(rule[language]["causes"]),
            "checks": list(rule[language]["checks"]),
        }
        for _, rule in matches[:5]
    ]
