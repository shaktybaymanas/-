"""Choose a 3D model for a vehicle and map diagnosis results to highlighted zones."""

from __future__ import annotations

from functools import lru_cache
import json
from pathlib import Path
import re

import model_library
from model_library import contains_phrase as _contains, words as _tokens


ROOT = Path(__file__).resolve().parent
CATALOG_PATH = ROOT / "data" / "models3d.json"
MODELS_DIRECTORY = ROOT / "static" / "models"
GENERIC_DIMS = {
    "sedan": [4750, 1820, 1460, 2800],
    "coupe": [4700, 1850, 1400, 2770],
    "roadster": [4500, 1900, 1210, 2600],
    "suv": [4700, 1880, 1700, 2750],
    "hatchback": [4200, 1760, 1480, 2600],
    "wagon": [4800, 1820, 1480, 2800],
}
ZONE_IDS = ("engine", "gearbox", "fuel", "exhaust", "battery", "brakes_front", "brakes_rear",
            "suspension", "steering", "cooling", "climate")
# Knowledge-base systems and model classes that point to a zone on the car.
SYSTEM_ZONES = {
    "engine": "engine", "cooling": "cooling", "oil": "engine", "fuel": "fuel", "exhaust": "exhaust",
    "electrical": "battery", "brakes": "brakes_front", "steering": "steering", "suspension": "suspension",
    "powertrain": "gearbox", "climate": "climate", "safety": "brakes_front", "ev": "battery",
}
KNOWLEDGE_ZONES = {
    "oil_pressure": "engine", "overheat": "cooling", "coolant_loss": "cooling", "brake_failure": "brakes_front",
    "red_brake_warning": "brakes_front", "brake_noise": "brakes_front", "brake_vibration": "brakes_front",
    "abs": "brakes_rear", "fuel_smell": "fuel", "fuel_consumption": "fuel", "white_exhaust": "exhaust",
    "blue_exhaust": "exhaust", "black_exhaust": "exhaust", "dpf": "exhaust", "battery_discharge": "battery",
    "charging_warning": "battery", "starter_silent": "battery", "tire_damage": "suspension",
    "low_tire_pressure": "suspension", "wheel_hum": "suspension", "cv_joint_click": "suspension",
    "steering_assist": "steering", "pulling": "steering", "gear_shift": "gearbox", "gear_slip": "gearbox",
    "gear_no_engage": "gearbox", "ac_warm": "climate", "heater_cold": "cooling",
}
CHASSIS_PATTERNS = {
    "Audi": re.compile(r"c[0-9]"), "BMW": re.compile(r"[efg][0-9]{2}"),
    "Ford": re.compile(r"(?:s[0-9]{3}|sn95)"),
    "Hyundai": re.compile(r"nx[0-9]"), "Kia": re.compile(r"(?:nq|mq|dl)[0-9]"),
    "Lexus": re.compile(r"(?:(?:al|j|xe)[0-9]{2,3}|use20|lfa10)"), "Mercedes-Benz": re.compile(r"(?:w[0-9]{3}|c205)"),
    "Porsche": re.compile(r"9(?:30|64|80|91|92|93|96|97)"),
    "Toyota": re.compile(r"(?:x[vau]|e|j)[0-9]{2,3}"), "Volkswagen": re.compile(r"mk[0-9]"),
}
CODE_LETTERS = str.maketrans({"ф": "f", "е": "e", "в": "w", "с": "c", "х": "x", "г": "g"})
LEVEL_RANK = {"high": 3, "medium": 2, "low": 1}


@lru_cache(maxsize=1)
def catalog() -> dict:
    with CATALOG_PATH.open(encoding="utf-8") as handle:
        return json.load(handle)


def _make(tokens: list[str]) -> str | None:
    for make, aliases in catalog()["make_aliases"].items():
        if any(_contains(tokens, alias) for alias in aliases):
            return make
    return None


def _body_type(tokens: list[str]) -> str:
    for body, keywords in catalog()["body_keywords"].items():
        if any(_contains(tokens, keyword) for keyword in keywords):
            return body
    return "sedan"


def _chassis_codes(tokens: list[str], make: str | None) -> set[str]:
    patterns = [pattern for brand, pattern in CHASSIS_PATTERNS.items() if make is None or brand == make]
    joined = {left + right for left, right in zip(tokens, tokens[1:]) if left.isalpha() and right.isdecimal()}
    codes = {word.translate(CODE_LETTERS) for word in set(tokens) | joined}
    return {code for code in codes if any(pattern.fullmatch(code) for pattern in patterns)}


def _entry_codes(entry: dict) -> set[str]:
    return {"".join(_tokens(code)).translate(CODE_LETTERS) for code in (entry["generation"], *entry.get("codes", ()))}


def _excluded_generations(make: str | None) -> list[dict]:
    return [entry for entry in catalog()["excluded_generations"] if make is None or entry["make"] == make]


def _public(entry: dict, *, exact: bool, year: int | None, lookup: dict | None = None) -> dict:
    glb = entry.get("glb")
    bundled = bool(entry.get("bundled"))
    available = bool(glb) and (MODELS_DIRECTORY / glb).is_file()
    model_glb = f"models/{glb}" if available else None
    credit = entry.get("credit")
    flip = False
    library = None
    if not available and lookup and not bundled:
        saved = model_library.stored(lookup["key"])
        if saved:
            model_glb, credit, flip = saved["glb"], saved["credit"], saved["flip"]
        library = model_library.library_state(lookup["key"])
    return {
        "id": entry.get("id"),
        "exact": exact,
        "make": entry.get("make"),
        "model": entry.get("model"),
        "generation": entry.get("generation"),
        "years": entry.get("years"),
        "year": year,
        "body": entry.get("body", "sedan"),
        "dims": entry.get("dims") or GENERIC_DIMS[entry.get("body", "sedan")],
        "grille": entry.get("grille", "wide"),
        "color": entry.get("color", "#1d2c4c"),
        "component_positions": entry.get("component_positions", {}),
        "glb": model_glb,
        "bundled": bundled,
        "credit": credit,
        "flip": flip,
        "library": library,
        "sketchfab": entry.get("sketchfab"),
    }


def _match(text: str = "", *, make: str = "", model: str = "", year: int | str | None = None):
    """Find the catalog entry for a query. Returns (entry, exact, year, lookup entry or None)."""
    query = " ".join(filter(None, (str(make or ""), str(model or ""), str(text or ""))))
    tokens = _tokens(query)
    years = model_library.model_years(tokens + _tokens(year))
    found_year = years[-1] if years else None
    detected_make = _make(_tokens(make)) or _make(tokens)
    codes = _chassis_codes(tokens, detected_make)
    excluded = _excluded_generations(detected_make)
    excluded_code = any(_entry_codes(entry) & codes or any(_contains(tokens, alias) for alias in entry.get("code_aliases", ()))
                        for entry in excluded)
    entries = [entry for entry in catalog()["models"]
               if not excluded_code and (not detected_make or entry["make"] == detected_make)]
    model_names = {entry["model"] for entry in entries if _contains(tokens, entry["model"])}
    known_chassis = codes and any(codes <= _entry_codes(entry) for entry in entries)
    matches = []
    for entry in entries:
        entry_codes = _entry_codes(entry)
        if codes - entry_codes or any(_contains(tokens, phrase) for phrase in entry.get("avoid", ())):
            continue
        aliases = (entry["model"], entry["generation"], *entry.get("aliases", ()))
        hits = [alias for alias in aliases if _contains(tokens, alias)]
        if model_names and not any(_contains(_tokens(alias), name) for alias in hits for name in model_names):
            continue
        code_hit = bool(codes or any(_contains(tokens, code) or _contains(tokens, f"{entry['model']} {code}")
                                    for code in entry_codes))
        if not hits and not code_hit:
            continue
        normalized_hits = {"".join(_tokens(alias)) for alias in hits}
        start = entry["years"][0]
        preferred = found_year is None and bool(entry.get("preferred"))
        rank = (code_hit, max(map(len, normalized_hits), default=0), len(normalized_hits), preferred, start)
        matches.append((rank, entry))

    matches.sort(key=lambda match: match[0], reverse=True)
    explicit_generation = bool(matches and matches[0][0][0])
    for rank, entry in matches:
        if explicit_generation and not rank[0]:
            break
        start, end = entry["years"]
        if found_year is None or start <= found_year <= end:
            return entry, True, found_year, {**entry, "key": entry["id"]}

    body = matches[0][1]["body"] if matches else _body_type(tokens)
    # Keep a surviving exact match at a transition year. Without a model year,
    # ambiguous family searches can still use the schematic, but cannot fetch a retired model.
    excluded_family = not codes and any(
        (found_year is None or entry["years"][0] <= found_year <= entry["years"][1])
        and any(_contains(tokens, alias) for alias in entry["match"])
        and not any(_contains(tokens, alias) for alias in entry.get("avoid", ()))
        for entry in excluded
    )
    generic = {
        "id": f"generic_{body}", "make": detected_make, "model": None, "generation": None,
        "years": None, "body": body, "dims": GENERIC_DIMS[body],
        "grille": "kidney" if detected_make == "BMW" else "wide", "color": "#1d2c4c", "glb": None,
        "excluded": excluded_code or (excluded_family and found_year is not None),
    }
    lookup = None if explicit_generation or known_chassis or excluded_code or excluded_family else model_library.free_text_entry(
        detected_make, tokens, catalog()["make_aliases"], year=found_year,
    )
    return generic, False, found_year, lookup


def resolve(text: str = "", *, make: str = "", model: str = "", year: int | str | None = None) -> dict:
    """Return the best catalog entry, or a generic body for an unknown car."""
    entry, exact, found_year, lookup = _match(text, make=make, model=model, year=year)
    result = _public(entry, exact=exact, year=found_year, lookup=lookup)
    if entry.get("excluded"):
        result["excluded"] = True
    return result


def is_excluded(*, make: str, model: str, year: int | str | None = None) -> bool:
    if not model:
        return False
    entry, _, _, _ = _match(make=make, model=model, year=year)
    return bool(entry.get("excluded"))


def library_request(text: str = "", *, make: str = "", model: str = "", year: int | str | None = None) -> dict | None:
    """What to search for in the free 3D model library, or None when the car is too vague."""
    entry, _exact, _year, lookup = _match(text, make=make, model=model, year=year)
    if not lookup or entry.get("bundled") or (entry.get("glb") and (MODELS_DIRECTORY / entry["glb"]).is_file()):
        return None
    excluded_codes = {code for removed in _excluded_generations(lookup["make"]) for code in _entry_codes(removed)}
    if lookup["key"] == entry["id"]:
        alternatives = [other for other in catalog()["models"] if other["id"] != entry["id"]
                        and (other["make"], other["model"]) == (entry["make"], entry["model"])]
        other_codes = {code for other in alternatives for code in _entry_codes(other)} - _entry_codes(entry)
        excluded_codes.update(other_codes)
    lookup["avoid"] = [*lookup.get("avoid", ()), *sorted(excluded_codes)]
    return model_library.wanted(lookup, make_aliases=catalog()["make_aliases"])


def dtc_zone(code: str | None) -> str | None:
    code = str(code or "").upper()
    if not re.fullmatch(r"[PCBU][0-3][0-9A-F]{3}", code):
        return None
    letter, group = code[0], code[2]
    if letter == "P":
        return {"0": "engine", "1": "fuel", "2": "fuel", "3": "engine", "4": "exhaust", "5": "engine",
                "6": "battery", "7": "gearbox", "8": "gearbox", "9": "gearbox"}.get(group, "engine")
    if letter == "C":
        return "brakes_front" if group in "0" else "suspension"
    return "battery"


def zones_for_result(result: dict) -> list[dict]:
    """Collect highlighted zones with the strongest severity per zone."""
    zones: dict[str, dict] = {}

    def add(zone: str | None, level: str, source: str) -> None:
        if zone not in ZONE_IDS:
            return
        current = zones.get(zone)
        if current is None or LEVEL_RANK[level] > LEVEL_RANK[current["level"]]:
            zones[zone] = {"id": zone, "level": level, "source": source}

    rules = {rule["id"]: rule["system"] for rule in _knowledge_rules()}
    for match in result.get("knowledge") or []:
        zone = KNOWLEDGE_ZONES.get(match.get("id")) or SYSTEM_ZONES.get(rules.get(match.get("id"), ""))
        add(zone, match.get("level", "medium"), match.get("title", ""))
    for index, candidate in enumerate(result.get("candidates") or []):
        score = float(candidate.get("score", 0) or 0)
        if index > 0 and score < 0.15:
            continue  # Unlikely alternatives would only add noise to the car.
        level = "medium" if index == 0 and score >= 0.5 else "low"
        add(SYSTEM_ZONES.get(candidate.get("id")), level, candidate.get("label", ""))
    dtc = result.get("dtc") or {}
    if dtc.get("found") and dtc.get("code"):
        add(dtc_zone(dtc["code"]), "medium", dtc["code"])
    order = sorted(zones.values(), key=lambda zone: LEVEL_RANK[zone["level"]], reverse=True)
    return order


@lru_cache(maxsize=1)
def _knowledge_rules() -> list[dict]:
    with (ROOT / "data" / "car_knowledge.json").open(encoding="utf-8") as handle:
        return json.load(handle)["rules"]
