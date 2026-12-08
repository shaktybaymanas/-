"""Vehicle selection shared by the live catalog, saved cars, and history."""

import json
import re
import unicodedata

import car3d
import car_knowledge


UNSUPPORTED_MESSAGE = "Выберите автомобиль из каталога поддерживаемых моделей."
MAKE_ALIASES = {
    "BMW": {"bmw", "бмв", "бэмвэ", "бээмвэ"},
    "Mercedes-Benz": {"mercedesbenz", "mercedes", "benz", "мерседесбенц", "мерседес", "мерс"},
    "Ford": {"ford", "форд"},
    "Lexus": {"lexus", "лексус"},
    "Porsche": {"porsche", "порше"},
}
MUSTANG_NAMES = {"mustang", "мустанг", "s550"}
MACH_E = re.compile(r"(?:mach|мач|мах|мак)[eеэ]")


def words(value: str) -> list[str]:
    return re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", value).casefold())


def canonical_make(value: str) -> str | None:
    key = "".join(words(value))
    return next((make for make, aliases in MAKE_ALIASES.items() if key in aliases), None)


def allows(vehicle: dict, *, allow_empty: bool = True) -> bool:
    make = vehicle.get("make") or ""
    model = vehicle.get("model") or ""
    if not make.strip() and not model.strip():
        return allow_empty
    brand = canonical_make(make)
    if brand in {"BMW", "Mercedes-Benz"}:
        return not car3d.is_excluded(make=brand, model=model, year=vehicle.get("year"))
    if brand in {"Lexus", "Porsche"}:
        return car_knowledge.lookup_profile({"make": brand, "model": model}) is not None
    if brand != "Ford":
        return False
    names = words(model)
    if names and names[0] in MAKE_ALIASES["Ford"]:
        names = names[1:]
    return bool(names and names[0] in MUSTANG_NAMES and not MACH_E.search("".join(names[1:])))


def require(vehicle: dict, *, allow_empty: bool = True) -> None:
    if not allows(vehicle, allow_empty=allow_empty):
        raise ValueError(UNSUPPORTED_MESSAGE)


def allows_stored(payload: str) -> bool:
    try:
        vehicle = json.loads(payload)
    except (TypeError, ValueError):
        return False
    return isinstance(vehicle, dict) and all(
        vehicle.get(field) is None or isinstance(vehicle[field], str) for field in ("make", "model")
    ) and allows(vehicle)
