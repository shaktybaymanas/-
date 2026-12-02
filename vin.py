"""Decode the manufacturer, region and model year from a 17-character VIN (ISO 3779)."""

from __future__ import annotations

from datetime import datetime
import re


VIN_PATTERN = re.compile(r"[A-HJ-NPR-Z0-9]{17}")
TRANSLITERATION = {
    **{str(digit): digit for digit in range(10)},
    "A": 1, "B": 2, "C": 3, "D": 4, "E": 5, "F": 6, "G": 7, "H": 8,
    "J": 1, "K": 2, "L": 3, "M": 4, "N": 5, "P": 7, "R": 9,
    "S": 2, "T": 3, "U": 4, "V": 5, "W": 6, "X": 7, "Y": 8, "Z": 9,
}
WEIGHTS = (8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2)
YEAR_CODES = "ABCDEFGHJKLMNPRSTVWXY123456789"  # 1980 … 2009, then repeats from 2010.

# World manufacturer identifiers for brands common in Kazakhstan.
WMI = {
    "WBA": "BMW", "WBS": "BMW", "WBY": "BMW", "X4X": "BMW", "WMW": "MINI", "5UX": "BMW", "4US": "BMW",
    "JT": "Toyota", "4T1": "Toyota", "4T3": "Toyota", "5TD": "Toyota", "2T1": "Toyota", "NMT": "Toyota",
    "SB1": "Toyota", "MR0": "Toyota", "XW7": "Toyota",
    "JTH": "Lexus", "JTJ": "Lexus", "2T2": "Lexus", "58A": "Lexus",
    "KMH": "Hyundai", "KM8": "Hyundai", "5NP": "Hyundai", "Z94": "Hyundai", "TMA": "Hyundai", "MAL": "Hyundai",
    "KNA": "Kia", "KNC": "Kia", "KND": "Kia", "KNE": "Kia", "XWE": "Kia", "U5Y": "Kia", "5XY": "Kia",
    "XWB": "Chevrolet", "XUU": "Chevrolet", "KL1": "Chevrolet", "1G1": "Chevrolet", "KLA": "Chevrolet",
    "XTA": "Lada", "XTT": "UAZ", "X7L": "Renault", "VF1": "Renault",
    "WVW": "Volkswagen", "WV1": "Volkswagen", "WV2": "Volkswagen", "XW8": "Volkswagen", "3VW": "Volkswagen",
    "WDB": "Mercedes-Benz", "WDD": "Mercedes-Benz", "WDC": "Mercedes-Benz", "W1K": "Mercedes-Benz",
    "W1N": "Mercedes-Benz", "4JG": "Mercedes-Benz",
    "WAU": "Audi", "WA1": "Audi", "TRU": "Audi",
    "JN1": "Nissan", "JN8": "Nissan", "SJN": "Nissan", "Z8N": "Nissan",
    "JMB": "Mitsubishi", "JA4": "Mitsubishi", "Z8T": "Mitsubishi",
    "JF1": "Subaru", "JF2": "Subaru", "JHM": "Honda", "SHH": "Honda", "2HG": "Honda",
    "JM1": "Mazda", "JMZ": "Mazda", "LVV": "Chery", "LVT": "Chery", "LGW": "Haval", "LGX": "BYD",
    "LB3": "Geely", "Y6D": "Daewoo", "KPT": "SsangYong", "VF3": "Peugeot", "VF7": "Citroën",
    "TMB": "Škoda", "VSS": "SEAT", "1FA": "Ford", "1FM": "Ford", "WF0": "Ford", "Z6F": "Ford",
    "YV1": "Volvo", "SAL": "Land Rover", "SAJ": "Jaguar", "WP0": "Porsche", "WP1": "Porsche",
    "5YJ": "Tesla", "7SA": "Tesla", "1C4": "Jeep", "ZFA": "Fiat",
}
REGIONS = (
    ("ABCDEFGH", "Африка"), ("JKLMNPR", "Азия"), ("STUVWXYZ", "Европа"),
    ("12345", "Северная Америка"), ("67", "Океания"), ("89", "Южная Америка"),
)
COUNTRIES = {
    "W": "Германия", "J": "Япония", "K": "Южная Корея", "L": "Китай", "X": "Россия / СНГ",
    "Z": "Италия / СНГ", "Y": "Швеция / Финляндия", "S": "Великобритания", "T": "Швейцария / Чехия",
    "V": "Франция / Испания", "1": "США", "4": "США", "5": "США", "2": "Канада", "3": "Мексика",
    "9": "Бразилия", "M": "Индия / Таиланд", "N": "Турция / Таиланд", "U": "Румыния / Дания",
}

KAZAKH_PLACES = {
    "Африка": "Африка", "Азия": "Азия", "Европа": "Еуропа", "Северная Америка": "Солтүстік Америка",
    "Океания": "Океания", "Южная Америка": "Оңтүстік Америка", "Германия": "Германия", "Япония": "Жапония",
    "Южная Корея": "Оңтүстік Корея", "Китай": "Қытай", "Россия / СНГ": "Ресей / ТМД", "Италия / СНГ": "Италия / ТМД",
    "Швеция / Финляндия": "Швеция / Финляндия", "Великобритания": "Ұлыбритания", "Швейцария / Чехия": "Швейцария / Чехия",
    "Франция / Испания": "Франция / Испания", "США": "АҚШ", "Канада": "Канада", "Мексика": "Мексика",
    "Бразилия": "Бразилия", "Индия / Таиланд": "Үндістан / Таиланд", "Турция / Таиланд": "Түркия / Таиланд",
    "Румыния / Дания": "Румыния / Дания",
}


def localize(result: dict, language: str) -> dict:
    """Translate place names for the Kazakh interface; warnings go through result_locale."""
    if language != "kk":
        return result
    return {**result, "region": KAZAKH_PLACES.get(result["region"], result["region"]),
            "country": KAZAKH_PLACES.get(result["country"], result["country"])}


def clean(value: str) -> str:
    return re.sub(r"[\s-]+", "", str(value or "")).upper()


def check_digit(vin: str) -> str:
    total = sum(TRANSLITERATION[char] * weight for char, weight in zip(vin, WEIGHTS))
    remainder = total % 11
    return "X" if remainder == 10 else str(remainder)


def model_years(code: str, seventh: str, *, today: int | None = None) -> list[int]:
    if code not in YEAR_CODES:
        return []
    today = today or datetime.now().year
    base = 1980 + YEAR_CODES.index(code)
    candidates = [year for year in (base, base + 30, base + 60) if year <= today + 1]
    if not candidates:
        return []
    # North American rule: a letter in position 7 marks the 2010+ cycle, a digit the 1980–2009 cycle.
    if seventh.isalpha() and len(candidates) > 1:
        candidates = [year for year in candidates if year >= 2010] or candidates
    return sorted(candidates, reverse=True)


def decode(value: str) -> dict:
    vin = clean(value)
    if len(vin) != 17:
        raise ValueError("VIN должен состоять из 17 символов.")
    if not VIN_PATTERN.fullmatch(vin):
        raise ValueError("VIN содержит недопустимые символы. Буквы I, O и Q в VIN не используются.")
    wmi = vin[:3]
    make = WMI.get(wmi) or WMI.get(wmi[:2])
    expected = check_digit(vin)
    checksum_ok = vin[8] == expected
    north_america = vin[0] in "12345"
    years = model_years(vin[9], vin[6])
    region = next((name for letters, name in REGIONS if vin[0] in letters), "—")
    result = {
        "vin": vin,
        "wmi": wmi,
        "vds": vin[3:9],
        "vis": vin[9:],
        "make": make,
        "region": region,
        "country": COUNTRIES.get(vin[0], region),
        "year": years[0] if years else None,
        "year_options": years,
        "serial": vin[11:],
        "checksum_ok": checksum_ok,
        "checksum_expected": expected,
        "checksum_required": north_america,
    }
    if not checksum_ok and north_america:
        result["warning"] = "Контрольная цифра не совпадает. Проверьте VIN: в нём может быть опечатка."
    elif not checksum_ok:
        result["warning"] = "Контрольная цифра не совпадает. Для автомобилей вне Северной Америки она необязательна."
    if make is None:
        result["warning_make"] = "Производитель по коду WMI не найден в локальном справочнике."
    return result
