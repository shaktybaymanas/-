"""Answer follow-up questions using the user's saved vehicle diagnosis."""

from __future__ import annotations

import re
import unicodedata

import car_knowledge
from vehicle_modules import DTC_PATTERN, DTC_TRANSLITERATION


_INTENTS = {
    "risk": (
        r"безопасн|опасн|срочн|серьезн|как быстро|немедлен|эвакуатор"
        r"|(?:можно|нельзя|стоит) ли (?:дальше )?(?:е[зх]|продолж)"
        r"|(?:доед|ехать дальше|продолж(?!ить провер)\w* поезд)"
        r"|қауіп|шұғыл|эвакуатор|қаншалықты (?:маңызды|елеулі)"
        r"|(?:жүр\w*|айда\w*|бар\w*|жалғастыр\w*) (?:бер\w* )?(?:бола ма|болама)"
        r"|(?:can i (?:keep )?drive|safe to drive|urgent)"
    ),
    "code": r"код[ауы]?\b|қате\s*коды|ошибк\w* на сканере|\bdtc\b|\bthe code\b",
    "causes": (
        r"почему|из-за чего|причин[аыуе]|с чем связан|отчего|что могло (?:вызвать|случиться)"
        r"|себеб\w*|себеп\w*|неліктен|ненің әсерінен|неден болуы"
        r"|\bwhy\b|\bwhat caused\b"
    ),
    "checks": (
        r"провер\w*|перв\w* делом|что (?:делать|теперь|дальше|сказать|посоветуете|посмотреть)"
        r"|с чего начать|как (?:подтвердить|поступ|действовать|устранить)|нужно ли в сервис"
        r"|тексер\w*|не (?:істеу|істеймін|қыламын|айтам|қарау)|неден бастау|алдымен|(?:ары|бұдан) қарай"
        r"|диагностик\w* қалай|\bwhat (?:should i|to) (?:check|do)|\bnext step"
    ),
    "result": (
        r"результат\w*|(?:это|этот|эта) (?:значит|симптом|признак|совпадение|связано)"
        r"|эт\w* (?:случа\w*|машин\w*|диагностик\w*|запис\w*)|что значит|что означает|объясни"
        r"|нәтиже\w*|осы (?:белгі|жағдай|ақау|тексеру)|нені білдіреді|түсіндір\w*"
        r"|\bthis (?:result|finding|symptom)\b"
    ),
}
_STANDALONE = re.compile(
    r"\b(?:что такое|как работает|как заменить|как поменять|как выбрать|сколько стоит"
    r"|деген не|қалай жұмыс істейді|қалай ауыстыр\w*|қалай таңдай\w*|қанша тұрады)\b"
    r"|\b(?:obd|обд)[- ]?(?:ii|2)?\s*(?:$|[?!])"
)
_COPY = {
    "ru": {
        "checks": "Что проверить по сохранённому результату",
        "causes": "Возможные причины по сохранённой проверке",
        "risk": "Срочность по сохранённому результату",
        "result": "Что показала проверка",
        "code": "Код из сохранённой проверки",
        "matched": "С описанием в записи совпала группа «{title}».",
        "cause_line": "Среди возможных причин — {causes}.",
        "high": "В записи есть признак высокого приоритета «{title}».",
        "risk_unknown": "По этой записи нельзя подтвердить, что продолжать поездку безопасно.",
        "seek_help": "Сверьтесь с руководством автомобиля и уточните, как действовать, в службе помощи на дороге.",
        "category": "В результате есть категория «{title}». Это направление для проверки.",
        "code_summary": "В записи указан код {code}. {summary}",
        "no_check": "В записи мало данных для выбора первой проверки. Уточните, когда возникает симптом и какие предупреждения появляются.",
    },
    "kk": {
        "checks": "Сақталған нәтиже бойынша нені тексеру керек",
        "causes": "Сақталған тексеру бойынша ықтимал себептер",
        "risk": "Сақталған нәтиже бойынша тексерудің шұғылдығы",
        "result": "Тексеру нені көрсетті",
        "code": "Сақталған тексерудегі код",
        "matched": "Жазбадағы сипаттама «{title}» тобына сәйкес келеді.",
        "cause_line": "Ықтимал себептер — {causes}.",
        "high": "Жазбада басымдығы жоғары «{title}» белгісі бар.",
        "risk_unknown": "Бұл жазба сапарды жалғастыру қауіпсіз екенін растауға жеткіліксіз.",
        "seek_help": "Көлік нұсқаулығын қарап, әрі қарай не істеу керегін жолдағы көмек қызметінен сұраңыз.",
        "category": "Нәтижеде «{title}» санаты көрсетілген. Бұл — тексеру бағыты.",
        "code_summary": "Жазбада {code} коды көрсетілген. {summary}",
        "no_check": "Алдымен нені тексеру керегін анықтауға дерек аз. Белгі қашан байқалатынын және қандай ескерту шығатынын нақтылаңыз.",
    },
}


def _normalized(text: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", text).casefold().replace("ё", "е").split())


def _cause_phrase(cause: str) -> str:
    first_word = cause.split(maxsplit=1)[0]
    return cause if first_word.isupper() else cause[0].lower() + cause[1:]


def explain_diagnosis(issue: str, record: dict, language: str) -> dict | None:
    """Use applicable saved findings, or defer a separate request to the general assistant."""
    query = _normalized(issue)
    if not query:
        return None

    saved = record.get("result") or {}
    dtc = saved if record.get("kind") == "dtc" else saved.get("dtc") or {}
    code = dtc.get("code", "")
    requested_codes = set(DTC_PATTERN.findall(query.upper().translate(DTC_TRANSLITERATION)))
    if requested_codes and requested_codes != {code}:
        return None

    cards = saved.get("knowledge") or []
    saved_ids = {card.get("id") for card in cards}
    mentioned = car_knowledge.diagnose_symptoms(issue, record.get("vehicle"))
    matching_ids = {card["id"] for card in mentioned} & saved_ids
    if mentioned and (not matching_ids or any(
        item["level"] == "high" and item["id"] not in saved_ids for item in mentioned
    )):
        return None

    intent = next((name for name, pattern in _INTENTS.items() if re.search(pattern, query)), None)
    if requested_codes and intent != "risk":
        intent = "code"
    elif not requested_codes and _STANDALONE.search(query):
        return None
    elif not intent and matching_ids:
        intent = "result"
    if not intent or (intent == "code" and not dtc):
        return None

    copy = _COPY.get(language, _COPY["ru"])
    priority_card = next((card for card in cards if card.get("level") == "high"), None)
    focused = sorted(cards, key=lambda card: card.get("id") not in matching_ids)
    if intent in {"checks", "risk"} and priority_card:
        focused = [priority_card, *(card for card in focused if card is not priority_card)]
    main = next(iter(focused), None)
    candidate = next(iter(saved.get("candidates") or ()), None)
    answer = {"title": copy[intent], "sources": [], "knowledge": []}

    if intent == "code" or (dtc and not main):
        answer["dtc"] = dtc
        summary = copy["code_summary"].format(code=code, summary=dtc.get("summary", "")).strip()
        advice = next(iter(dtc.get("checkpoints") or ()), None) or dtc.get("recommendation")
    elif main:
        answer["knowledge"] = focused[:2]
        summary = copy["matched"].format(title=main["title"])
        advice = next(iter(main.get("checks") or ()), None)
        if intent == "causes" and main.get("causes"):
            causes = ", ".join(_cause_phrase(cause) for cause in main["causes"][:2])
            summary += " " + copy["cause_line"].format(causes=causes)
    elif candidate:
        summary = copy["category"].format(title=candidate["label"])
        advice = next(iter(candidate.get("checks") or ()), None)
    else:
        summary, advice = "", ""

    if intent == "risk":
        if priority_card:
            answer["knowledge"] = focused[:2]
            summary = copy["high"].format(title=priority_card["title"])
            advice = next(iter(priority_card.get("checks") or ()), None) or copy["seek_help"]
        else:
            summary = copy["risk_unknown"]
            advice = dtc.get("recommendation") or copy["seek_help"]
    elif priority_card:
        advice = next(iter(priority_card.get("checks") or ()), None) or advice
    answer["summary"] = summary or copy["no_check"]
    answer["recommendation"] = advice or (copy["no_check"] if summary else "")
    return answer
