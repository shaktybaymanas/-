"""Choose a 3D model for a vehicle and map diagnosis results to highlighted zones."""

from __future__ import annotations

from functools import lru_cache
import json
from pathlib import Path
import re

import model_library


ROOT = Path(__file__).resolve().parent
CATALOG_PATH = ROOT / "data" / "models3d.json"
MODELS_DIRECTORY = ROOT / "static" / "models"
TOKEN = re.compile(r"[0-9a-zа-яёәіңғүұқөһ]+(?:-[0-9a-zа-яёәіңғүұқөһ]+)*", re.IGNORECASE)
GENERIC_DIMS = {
    "sedan": [4750, 1820, 1460, 2800],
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
CHASSIS_CODE = re.compile(r"(?:[efg][0-9]{2}|xv[0-9]{2}|w[0-9]{3}|c[0-9]|al[0-9]{2}|nx[0-9]|nq[0-9]|ф[0-9]{2}|е[0-9]{2}|в[0-9]{3}|с[0-9])")
CODE_LETTERS = str.maketrans({"ф": "f", "е": "e", "в": "w", "с": "c", "х": "x"})
LEVEL_RANK = {"high": 3, "medium": 2, "low": 1}


@lru_cache(maxsize=1)
def catalog() -> dict:
    with CATALOG_PATH.open(encoding="utf-8") as handle:
        return json.load(handle)


def _tokens(text: str) -> list[str]:
    return TOKEN.findall(str(text or "").casefold().replace("ё", "е"))


def _contains(tokens: list[str], phrase: str) -> bool:
    words = _tokens(phrase)
    if not words:
        return False
    return any(tokens[index:index + len(words)] == words for index in range(len(tokens) - len(words) + 1))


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


def _public(entry: dict, *, exact: bool, year: int | None, lookup: dict | None = None) -> dict:
    glb = entry.get("glb")
    available = bool(glb) and (MODELS_DIRECTORY / glb).is_file()
    model_glb = f"models/{glb}" if available else None
    credit = entry.get("credit")
    flip = False
    library = None
    if not available and lookup:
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
        "glb": model_glb,
        "credit": credit,
        "flip": flip,
        "library": library,
    }


def _match(text: str = "", *, make: str = "", model: str = "", year: int | str | None = None):
    """Find the catalog entry for a query. Returns (entry, exact, year, lookup entry or None)."""
    query = " ".join(filter(None, (str(make or ""), str(model or ""), str(text or ""))))
    tokens = _tokens(query)
    found_year = None
    for token in tokens:
        if token.isdigit() and len(token) == 4 and 1950 <= int(token) <= 2100:
            found_year = int(token)
    if year not in (None, ""):
        try:
            found_year = int(year)
        except (TypeError, ValueError):
            pass
    detected_make = _make(tokens)
    codes = {token.translate(CODE_LETTERS) for token in tokens if CHASSIS_CODE.fullmatch(token)}
    best, best_score = None, 0
    for entry in catalog()["models"]:
        if detected_make and entry["make"] != detected_make:
            continue
        generation = "".join(_tokens(entry["generation"]))
        if codes and not any(generation.startswith(code) or code in _tokens(entry["generation"]) for code in codes):
            continue
        hits = [alias for alias in (entry["model"], entry["generation"], *entry.get("aliases", ()))
                if _contains(tokens, alias)]
        if not hits:
            continue
        score = 10 * len(hits) + max(len(alias) for alias in hits)
        if any(_contains(tokens, code) for code in (entry["generation"],)):
            score += 40
        start, end = entry.get("years", (0, 9999))
        if found_year is not None:
            score += 30 if start <= found_year <= end else -25
        if detected_make:
            score += 5
        if score > best_score:
            best, best_score = entry, score
    if best is not None:
        return best, True, found_year, {**best, "key": best["id"]}
    body = _body_type(tokens)
    generic = {
        "id": f"generic_{body}", "make": detected_make, "model": None, "generation": None,
        "years": None, "body": body, "dims": GENERIC_DIMS[body],
        "grille": "kidney" if detected_make == "BMW" else "wide", "color": "#1d2c4c", "glb": None,
    }
    lookup = model_library.free_text_entry(detected_make, tokens, catalog()["make_aliases"])
    if lookup and found_year and not lookup.get("years"):
        lookup["years"] = [found_year - 3, found_year + 3]
    return generic, False, found_year, lookup


def resolve(text: str = "", *, make: str = "", model: str = "", year: int | str | None = None) -> dict:
    """Return the best catalog entry, or a generic body for an unknown car."""
    entry, exact, found_year, lookup = _match(text, make=make, model=model, year=year)
    return _public(entry, exact=exact, year=found_year, lookup=lookup)


def library_request(text: str = "", *, make: str = "", model: str = "", year: int | str | None = None) -> dict | None:
    """What to search for in the free 3D model library, or None when the car is too vague."""
    entry, _exact, _year, lookup = _match(text, make=make, model=model, year=year)
    if not lookup or (entry.get("glb") and (MODELS_DIRECTORY / entry["glb"]).is_file()):
        return None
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
    if dtc.get("code"):
        add(dtc_zone(dtc["code"]), "medium", dtc["code"])
    order = sorted(zones.values(), key=lambda zone: LEVEL_RANK[zone["level"]], reverse=True)
    return order


@lru_cache(maxsize=1)
def _knowledge_rules() -> list[dict]:
    with (ROOT / "data" / "car_knowledge.json").open(encoding="utf-8") as handle:
        return json.load(handle)["rules"]
