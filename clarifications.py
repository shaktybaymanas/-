"""Choice-based follow-up questions for symptom descriptions."""

from __future__ import annotations

from functools import lru_cache
import json
from pathlib import Path
import re
import unicodedata


DATA_PATH = Path(__file__).resolve().parent / "data" / "clarifications.json"
QUESTION_LIMIT = 3
ANSWER_OBJECT_ERROR = "Ответы на уточнения должны быть объектом."
ANSWER_CHOICE_ERROR = "Выберите допустимый вариант ответа на уточняющий вопрос."
NEGATIVE_PREFIX = re.compile(r"\b(?:без|нет|не)\s+$")
NEGATIVE_SUFFIX = re.compile(r"^\s+(?:не\s+замеча\w*|не\s+слыш\w*|не\s+наблюда\w*|жоқ)\b")
NOT_SURE = {"id": "not_sure", "label": {"ru": "Не знаю точно", "kk": "Нақты білмеймін"}}


@lru_cache(maxsize=1)
def _questions() -> dict:
    with DATA_PATH.open(encoding="utf-8") as source:
        return {question["id"]: question for question in json.load(source)}


@lru_cache(maxsize=1)
def _patterns() -> dict:
    return {
        question_id: tuple(
            tuple(re.compile(rf"(?<!\w)(?:{pattern})(?!\w)") for pattern in question.get(field, ()))
            for field in ("triggers", "specified")
        )
        for question_id, question in _questions().items()
    }


def _language(value: str) -> str:
    return "kk" if value == "kk" else "ru"


def _matches(text: str, patterns: tuple[re.Pattern, ...]) -> bool:
    return any(
        not NEGATIVE_PREFIX.search(text[max(0, match.start() - 12):match.start()])
        and not NEGATIVE_SUFFIX.match(text[match.end():])
        for pattern in patterns
        for match in pattern.finditer(text)
    )


def _choice(question: dict, choice_id: str) -> dict | None:
    if choice_id == NOT_SURE["id"]:
        return NOT_SURE
    return next((choice for choice in question["choices"] if choice["id"] == choice_id), None)


def read_answers(value: object = None) -> dict[str, str]:
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise ValueError(ANSWER_OBJECT_ERROR)
    for question_id, choice_id in value.items():
        question = _questions().get(question_id)
        if question is None or not isinstance(choice_id, str) or _choice(question, choice_id) is None:
            raise ValueError(ANSWER_CHOICE_ERROR)
    return dict(value)


def answer_fragments(answers: dict[str, str], language: str) -> list[str]:
    locale = _language(language)
    return [
        _choice(_questions()[question_id], choice_id)["phrase"][locale]
        for question_id, choice_id in answers.items()
        if choice_id != NOT_SURE["id"]
    ]


def answer_summary(answers: dict[str, str], language: str) -> list[dict]:
    locale = _language(language)
    questions = _questions()
    return [
        {
            "id": question_id,
            "prompt": questions[question_id]["prompt"][locale],
            "label": _choice(questions[question_id], choice_id)["label"][locale],
        }
        for question_id, choice_id in answers.items()
    ]


def clarify(text: str, knowledge_ids: set[str], answers: dict[str, str], language: str) -> list[dict]:
    normalized = unicodedata.normalize("NFKC", text).casefold().replace("ё", "е")
    normalized = " ".join(normalized.split())
    if not normalized:
        return []

    locale = _language(language)
    result = []
    for question_id, question in _questions().items():
        triggers, specified = _patterns()[question_id]
        already_matched = not knowledge_ids.isdisjoint(question.get("skip_rules", ()))
        if question_id in answers or already_matched or _matches(normalized, specified):
            continue
        if not _matches(normalized, triggers):
            continue
        result.append({
            "id": question_id,
            "prompt": question["prompt"][locale],
            "choices": [
                {"id": choice["id"], "label": choice["label"][locale]}
                for choice in (*question["choices"], NOT_SURE)
            ],
        })
        if len(result) == QUESTION_LIMIT:
            break
    return result
