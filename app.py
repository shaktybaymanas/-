from __future__ import annotations

from contextlib import closing
from datetime import datetime, timezone
from functools import lru_cache
import json
import math
from pathlib import Path
import re
import sqlite3

from flask import Flask, current_app, jsonify, render_template, request, send_from_directory
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge

import assistant_context
import car3d
import car_knowledge
import clarifications
import diagnosis
from eda import dataset_report
import garage_store
import maintenance
import model_library
import repair
from result_locale import localize_result, translate_message
from ui_text import TRANSLATIONS, translate
import vehicle_modules
import vehicle_scope
import vin as vin_decoder


HISTORY_LIMIT = 50
AUDIO_MAX_BYTES = 12 * 1024 * 1024
TELEMETRY_MAX_BYTES = 1024 * 1024
SHOWROOM_WORD = re.compile(r"[^\W_]+")
SHOWROOM_TRAILING_YEAR = re.compile(r"\b([0-9]{4})(?:\s*(?:г(?:од(?:а)?)?\.?|жыл))?[\s,.]*$", re.IGNORECASE)
SHOWROOM_VAGUE_MODEL = model_library.STOP_WORDS | {
    "vehicle", "model", "модель", "sedan", "седан", "suv", "кроссовер", "внедорожник", "джип",
    "hatchback", "хэтчбек", "хетчбек", "wagon", "универсал", "coupe", "купе", "pickup", "пикап",
    "diesel", "дизель", "бензин", "гибрид", "электромобиль",
}


def request_language(*, page: bool = False) -> str:
    if page:
        for preference in (request.args.get("lang"), request.cookies.get("ai-car-doctor.language")):
            if preference in {"ru", "kk"}:
                return preference
    return request.accept_languages.best_match(("ru", "kk")) or "ru"


def create_app(config: dict | None = None) -> Flask:
    app = Flask(__name__)
    app.config.from_mapping(
        DATABASE=Path(app.instance_path) / "history.sqlite3",
        MAX_CONTENT_LENGTH=AUDIO_MAX_BYTES + 256 * 1024,
        MAX_FORM_PARTS=12,
    )
    if config:
        app.config.update(config)
    app.json.ensure_ascii = False
    with (Path(app.root_path) / "data" / "examples.json").open(encoding="utf-8") as source:
        examples = json.load(source)

    database = Path(app.config["DATABASE"])
    database.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database, timeout=10)) as connection, connection:
        connection.execute("BEGIN IMMEDIATE")
        connection.execute("""
            CREATE TABLE IF NOT EXISTS history (
                id INTEGER PRIMARY KEY,
                kind TEXT NOT NULL,
                created_at TEXT NOT NULL,
                vehicle_key TEXT NOT NULL,
                vehicle_json TEXT NOT NULL,
                input_json TEXT NOT NULL,
                result_json TEXT NOT NULL
            )
        """)
        connection.execute("""
            CREATE INDEX IF NOT EXISTS history_lookup ON history (kind, vehicle_key, id)
        """)
        garage_store.initialize(connection)
        maintenance.initialize(connection)

    @app.errorhandler(ValueError)
    def invalid_input(error: ValueError):
        return jsonify(error=translate_message(str(error), request_language())), 400

    @app.errorhandler(BadRequest)
    def malformed_request(_error: BadRequest):
        message = "Не удалось прочитать запрос. Проверьте данные и повторите попытку."
        return jsonify(error=translate_message(message, request_language())), 400

    @app.errorhandler(RequestEntityTooLarge)
    def too_large(_error: RequestEntityTooLarge):
        message = "Запрос слишком большой. Допустимо до 12 МБ для WAV и до 1 МБ для CSV."
        return jsonify(error=translate_message(message, request_language())), 413

    @app.get("/")
    def index():
        language = request_language(page=True)
        theme = "dark" if request.cookies.get("ai-car-doctor.theme") == "dark" else "light"
        return render_template(
            "index.html", lang=language, theme=theme, t=lambda key: translate(key, language),
            ui_translations=TRANSLATIONS, catalog_stats=car_knowledge.stats(),
            vehicle_catalog=car_knowledge.catalog(), models3d=car3d.catalog()["models"], examples=examples,
        )

    @app.get("/api/catalog")
    def catalog():
        return jsonify(vehicles=car_knowledge.catalog(), stats=car_knowledge.stats())

    @app.get("/api/model")
    def model():
        return jsonify(result=localize_result(diagnosis.model_info(), request_language()))

    @app.get("/api/model/eda")
    def model_eda():
        return jsonify(result=localize_result(dataset_report(), request_language()))

    @app.get("/api/garage")
    def garage():
        with closing(connect_history()) as connection:
            vehicles, archived = (
                [item for item in garage_store.all_vehicles(connection, archived=status)
                 if vehicle_scope.allows(item["vehicle"], allow_empty=False)]
                for status in (False, True)
            )
        return jsonify(vehicles=vehicles, archived=archived)

    @app.post("/api/garage")
    def add_to_garage():
        data = json_object()
        vehicle = read_vehicle(data)
        if not vehicle.get("make") or not vehicle.get("model"):
            raise ValueError("Укажите марку и модель автомобиля.")
        name = read_text(data, "name", 64, "Название автомобиля")
        with closing(connect_history()) as connection, connection:
            saved = garage_store.add_vehicle(connection, name, vehicle_key(vehicle), vehicle)
        return jsonify(vehicle=saved), 201

    @app.patch("/api/garage/<int:garage_id>")
    def edit_garage_vehicle(garage_id: int):
        if not 0 < garage_id < 2**63:
            raise ValueError("Автомобиль не найден в гараже.")
        data = json_object()
        with closing(connect_history()) as connection, connection:
            connection.execute("BEGIN IMMEDIATE")
            current = garage_store.get_vehicle(connection, garage_id)
            if current is None:
                raise ValueError("Автомобиль не найден в гараже.")
            vehicle_scope.require(current["vehicle"], allow_empty=False)
            if "archived" in data:
                if type(data["archived"]) is not bool:
                    raise ValueError("Некорректное состояние архива.")
                saved = garage_store.archive_vehicle(connection, garage_id, data["archived"])
            else:
                if current.get("archived"):
                    raise ValueError("Сначала верните автомобиль из архива.")
                vehicle = read_vehicle(data)
                if not vehicle.get("make") or not vehicle.get("model"):
                    raise ValueError("Укажите марку и модель автомобиля.")
                name = read_text(data, "name", 64, "Название автомобиля")
                saved = garage_store.update_vehicle(connection, garage_id, name, vehicle_key(vehicle), vehicle)
        return jsonify(vehicle=saved)

    @app.get("/api/history")
    def history():
        language = request_language()
        garage_id = read_garage_id(request.args.get("garage_id"))
        raw_cursor = request.args.get("before")
        before = read_garage_id(raw_cursor) if raw_cursor is not None else None
        vehicle = require_garage_vehicle(garage_id)["vehicle"] if garage_id is not None else None
        items = read_history(limit=HISTORY_LIMIT + 1, vehicle=vehicle, garage_id=garage_id, before=before)
        has_more = len(items) > HISTORY_LIMIT
        items = items[:HISTORY_LIMIT]
        for item in items:
            item["result"] = localize_result(item["result"], language)
        return jsonify(items=items, next_before=items[-1]["id"] if has_more else None)

    @app.post("/api/history/<int:record_id>/outcome")
    def save_outcome(record_id: int):
        if not 0 < record_id < 2**63:
            raise ValueError("Эта диагностика отсутствует в истории.")
        data = json_object()
        cause = read_text(data, "cause", 500, "Подтверждённая причина")
        work = read_text(data, "work", 1000, "Выполненные работы")
        cost = read_number(data, "cost", "Стоимость")
        symptom_status = read_text(data, "symptom_status", 12, "Статус симптома")
        if cost is not None and not 0 <= cost <= 100_000_000:
            raise ValueError("Укажите стоимость от 0 до 100 000 000 ₸.")
        if symptom_status not in {"", "resolved", "persists"}:
            raise ValueError("Выберите, остался ли симптом.")
        if not (cause or work or cost is not None or symptom_status):
            raise ValueError("Укажите хотя бы один итог проверки.")
        outcome = {"cause": cause, "work": work, "cost": cost, "symptom_status": symptom_status}
        with closing(connect_history()) as connection, connection:
            cursor = connection.execute(
                "UPDATE history SET outcome_json = ? WHERE id = ? AND kind IN ('diagnosis', 'dtc')"
                " AND vehicle_in_scope(vehicle_json)",
                (json.dumps(outcome, ensure_ascii=False, allow_nan=False), record_id),
            )
            if not cursor.rowcount:
                raise ValueError("Эта диагностика отсутствует в истории.")
        return jsonify(outcome=outcome)

    @app.post("/api/diagnose")
    def diagnose():
        data = json_object()
        vehicle, garage_id = check_vehicle(data)
        symptoms = read_text(data, "symptoms", 2000, "Симптомы")
        additional = read_text(data, "additional", 1200, "Дополнительные симптомы")
        code = read_text(data, "dtc", 20, "Код OBD-II").upper()
        if not (symptoms or additional or code):
            raise ValueError("Опишите симптомы или укажите код OBD-II.")
        answers = clarifications.read_answers(data.get("clarification_answers"))

        dtc_result = vehicle_modules.lookup_dtc(code) if code else None
        description = "\n".join(filter(None, (symptoms, additional)))
        evidence_language = "kk" if diagnosis.KAZAKH_LETTERS.search(description) else "ru"
        description_with_answers = "\n".join(filter(None, (
            description, *clarifications.answer_fragments(answers, evidence_language),
        )))
        result = {**diagnosis.diagnose(description_with_answers), "dtc": dtc_result}
        add_knowledge(result, description_with_answers, vehicle)
        knowledge_ids = {item["id"] for item in result["knowledge"]}
        add_clarifications(result, description, knowledge_ids, answers)
        if vehicle.get("make", "").casefold() in {"haval", "хавал"}:
            result["vehicle_note"] = "Отдельная оценка модели для автомобилей Haval не проводилась."
        add_insights(result, vehicle)
        inputs = {"symptoms": symptoms, "additional": additional, "dtc": code}
        if answers:
            inputs["clarification_answers"] = answers
        return save_result("diagnosis", vehicle, inputs, result, garage_id=garage_id)

    @app.post("/api/dtc")
    def dtc():
        data = json_object()
        code = read_text(data, "code", 20, "Код OBD-II").upper()
        if not code:
            raise ValueError("Введите код OBD-II, например P0301.")
        vehicle, garage_id = check_vehicle(data)
        result = vehicle_modules.lookup_dtc(code)
        zone = car3d.dtc_zone(result["code"]) if result["found"] else None
        result["zones"] = [{"id": zone, "level": "medium", "source": result.get("code")}] if zone else []
        return save_result("dtc", vehicle, {"code": code}, result, garage_id=garage_id)

    @app.post("/api/audio")
    def audio():
        vehicle, garage_id = check_vehicle(request.form)
        filename, content = read_upload("WAV", AUDIO_MAX_BYTES)
        result = vehicle_modules.analyze_audio(content)
        return save_result("audio", vehicle, {"filename": filename}, result, garage_id=garage_id)

    @app.post("/api/fuel")
    def fuel():
        data = json_object()
        vehicle, garage_id = check_vehicle(data)
        actual = read_number(data, "actual", "Фактический расход", required=True)
        baseline = read_number(data, "baseline", "Обычный расход")
        recent_records = read_history(kind="fuel", vehicle=vehicle, garage_id=garage_id, limit=12)
        previous_values = [record["input"]["actual"] for record in reversed(recent_records)]
        result = vehicle_modules.analyze_fuel(actual, baseline=baseline, history=previous_values)
        return save_result("fuel", vehicle, {"actual": actual, "baseline": baseline}, result, garage_id=garage_id)

    @app.post("/api/telemetry")
    def telemetry():
        vehicle, garage_id = check_vehicle(request.form)
        filename, content = read_upload("CSV", TELEMETRY_MAX_BYTES)
        result = vehicle_modules.analyze_telemetry(content)
        return save_result("telemetry", vehicle, {"filename": filename}, result, garage_id=garage_id)

    @app.post("/api/prediction")
    def prediction():
        data = json_object() if request.is_json else request.form
        vehicle, garage_id = check_vehicle(data)
        if request.files.get("file"):
            filename, content = read_upload("CSV", TELEMETRY_MAX_BYTES)
            telemetry_result = vehicle_modules.analyze_telemetry(content)
            source = {"filename": filename}
        else:
            latest = read_history(
                kind="telemetry", vehicle=vehicle or None, garage_id=garage_id, limit=1, include_samples=True,
            )
            if not latest:
                raise ValueError("Загрузите CSV или сначала сохраните запись телеметрии в разделе мониторинга.")
            record = latest[0]
            vehicle = record["vehicle"]
            garage_id = garage_id if garage_id is not None else record.get("garage_id")
            telemetry_result = record["result"]
            source = {"telemetry_id": record["id"], **record["input"]}
        result = vehicle_modules.predict_telemetry(telemetry_result["samples"])
        return save_result("prediction", vehicle, source, result, garage_id=garage_id)

    @app.get("/api/history/<int:record_id>")
    def history_record(record_id: int):
        language = request_language()
        items = read_history(record_id=record_id, limit=1, include_samples=True) if 0 < record_id < 2**63 else []
        if not items:
            return jsonify(error=translate_message("Запись не найдена в истории.", language)), 404
        item = items[0]
        result = item["result"]
        if item["kind"] == "telemetry":
            if not result.get("prediction"):
                result["prediction"] = vehicle_modules.predict_telemetry(result.get("samples", []))
        else:
            result = history_view(item["kind"], result)
        item["result"] = localize_result(result, language)
        return jsonify(item=item)

    @app.post("/api/assistant")
    def assistant():
        data = json_object()
        issue = read_text(data, "issue", 1500, "Вопрос")
        context = read_text(data, "context", 2000, "Контекст")
        if not issue:
            raise ValueError("Введите код OBD-II или вопрос об автомобиле.")
        inputs = {"issue": issue, "context": context}
        record_id = data.get("diagnosis_id")
        if record_id is not None:
            if type(record_id) is not int or not 0 < record_id < 2**63:
                raise ValueError("Выберите сохранённый результат диагностики.")
            records = read_history(record_id=record_id, limit=1)
            if not records or records[0]["kind"] not in {"diagnosis", "dtc"}:
                raise ValueError("Эта диагностика отсутствует в истории.")
            source = records[0]
            result = explain_attached_diagnosis(issue, source)
            if result is not None:
                inputs["diagnosis_id"] = record_id
                return save_result("assistant", source["vehicle"], inputs, result, garage_id=source.get("garage_id"))
        vehicle, garage_id = check_vehicle(data)
        result = explain_question(issue, context, vehicle)
        return save_result("assistant", vehicle, inputs, result, garage_id=garage_id)

    @app.get("/api/model3d")
    def model3d():
        args = library_args(request.args)
        if not any(args.values()):
            return jsonify(model=car3d.resolve("BMW M5 F10 2012"))
        return jsonify(model=resolve_showroom(args))

    def library_args(data) -> dict:
        return {
            "text": read_text(data, "q", 120, "Автомобиль"), "make": read_text(data, "make", 64, "Марка"),
            "model": read_text(data, "model", 64, "Модель"), "year": read_text(data, "year", 4, "Год") or None,
        }

    @app.post("/api/model3d/fetch")
    def model3d_fetch():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise BadRequest("Нужен JSON.")
        args = library_args(data)
        resolve_showroom(args)
        want = car3d.library_request(**args)
        if not want:
            return jsonify(error="Для этой машины нельзя подобрать модель: уточните марку и модель."), 400
        choice = data.get("choice")
        choice = int(choice) if isinstance(choice, int) and not isinstance(choice, bool) and 0 <= choice < 50 else None
        job = model_library.start(want, Path(app.instance_path), choice=choice)
        return jsonify(job=job), 202

    @app.get("/api/model3d/fetch/<key>")
    def model3d_fetch_status(key: str):
        if not model_library.KEY.fullmatch(key):
            return jsonify(error="Неверный ключ."), 400
        return jsonify(job=model_library.job_status(key) or {"key": key, "state": "idle"})

    @app.post("/api/model3d/flip")
    def model3d_flip():
        data = request.get_json(silent=True)
        if not isinstance(data, dict) or not model_library.KEY.fullmatch(str(data.get("key", ""))):
            raise BadRequest("Нужен ключ модели.")
        saved = model_library.set_flip(data["key"], bool(data.get("flip")))
        if not saved:
            return jsonify(error="Модель не найдена."), 404
        return jsonify(model=saved)

    @app.get("/api/settings/sketchfab")
    def sketchfab_settings():
        return jsonify(configured=bool(model_library.get_token(Path(app.instance_path))))

    @app.post("/api/settings/sketchfab")
    def save_sketchfab_settings():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise BadRequest("Нужен JSON.")
        token = read_text(data, "token", 80, "Ключ Sketchfab")
        try:
            name = model_library.set_token(token, Path(app.instance_path))
        except model_library.LibraryError as error:
            messages = {
                "bad_token": "Ключ не подошёл. Скопируйте API token целиком (32 символа) на странице Sketchfab.",
                "offline": "Нет интернета: ключ нельзя проверить.",
            }
            return jsonify(error=messages.get(error.code, "Sketchfab не ответил, попробуйте ещё раз.")), 400
        return jsonify(configured=bool(token), account=name)

    @app.get("/api/models3d")
    def models3d():
        entries = [car3d.resolve(make=entry["make"], model=entry["generation"], year=entry["years"][0])
                   for entry in car3d.catalog()["models"]]
        return jsonify(models=entries)

    @app.get("/api/vin/<value>")
    def decode_vin(value: str):
        if len(value) > 40:
            raise ValueError("VIN должен состоять из 17 символов.")
        language = request_language()
        decoded = vin_decoder.localize(vin_decoder.decode(value), language)
        for key in ("warning", "warning_make"):
            if key in decoded:
                decoded[key] = translate_message(decoded[key], language)
        decoded["supported"] = vehicle_scope.allows({"make": decoded["make"]}, allow_empty=False)
        decoded["needs_model"] = not decoded["supported"] and vehicle_scope.canonical_make(decoded["make"] or "") is not None
        if decoded["supported"]:
            decoded["model3d"] = car3d.resolve(make=decoded["make"], year=decoded["year"])
        return jsonify(result=decoded)

    @app.get("/api/lights")
    def lights():
        with (Path(app.root_path) / "data" / "warning_lights.json").open(encoding="utf-8") as source:
            return jsonify(json.load(source))

    @app.get("/api/garage/<int:garage_id>/service")
    def service_status(garage_id: int):
        require_garage_vehicle(garage_id)
        with closing(connect_history()) as connection:
            return jsonify(result=maintenance.status(connection, garage_id))

    @app.post("/api/garage/<int:garage_id>/service")
    def update_service(garage_id: int):
        require_garage_vehicle(garage_id, active=True)
        data = json_object()
        mileage = read_integer(data, "mileage", "Пробег", 0, 2_000_000)
        item = read_text(data, "item", 32, "Работа")
        if item and item not in maintenance.item_ids():
            raise ValueError("Выберите работу из списка обслуживания.")
        km = read_integer(data, "km", "Пробег при обслуживании", 0, 2_000_000)
        done_on = read_text(data, "done_on", 10, "Дата обслуживания")
        if done_on:
            try:
                parsed = datetime.strptime(done_on, "%Y-%m-%d")
            except ValueError:
                raise ValueError("Укажите дату обслуживания в формате ГГГГ-ММ-ДД.") from None
            if parsed.date() > datetime.now().date():
                raise ValueError("Дата обслуживания не может быть в будущем.")
        if mileage is None and not item:
            raise ValueError("Укажите пробег или выполненную работу.")
        if item and km is None and not done_on:
            raise ValueError("Укажите пробег или дату выполненной работы.")
        with closing(connect_history()) as connection, connection:
            maintenance.update(connection, garage_id, mileage=mileage, item=item or None,
                               km=km, done_on=done_on or None)
        with closing(connect_history()) as connection:
            return jsonify(result=maintenance.status(connection, garage_id))

    @app.get("/sw.js")
    def service_worker():
        response = send_from_directory(app.static_folder, "sw.js", mimetype="text/javascript")
        response.headers["Service-Worker-Allowed"] = "/"
        response.headers["Cache-Control"] = "no-cache"
        return response

    @app.get("/manifest.webmanifest")
    def manifest():
        return send_from_directory(app.static_folder, "manifest.webmanifest", mimetype="application/manifest+json")

    return app


def add_insights(result: dict, vehicle: dict) -> None:
    result["health"] = repair.health(result)
    result["zones"] = car3d.zones_for_result(result) if result["health"]["score"] is not None else []
    estimate = repair.estimate(result, vehicle)
    if estimate:
        result["repair"] = estimate


def add_knowledge(result: dict, text: str, vehicle: dict) -> None:
    result["knowledge"] = car_knowledge.diagnose_symptoms(text, vehicle, language="ru")
    if result["knowledge"]:
        result["_knowledge_kk"] = car_knowledge.diagnose_symptoms(text, vehicle, language="kk")


def add_clarifications(result: dict, text: str, knowledge_ids: set[str], answers: dict[str, str]) -> None:
    result["clarifications"] = clarifications.clarify(text, knowledge_ids, answers, "ru")
    if result["clarifications"]:
        result["_clarifications_kk"] = clarifications.clarify(text, knowledge_ids, answers, "kk")
    if answers:
        result["clarification_answers"] = clarifications.answer_summary(answers, "ru")
        result["_clarification_answers_kk"] = clarifications.answer_summary(answers, "kk")


def explain_question(issue: str, context: str, vehicle: dict) -> dict:
    result = vehicle_modules.explain(issue, context=context)
    add_knowledge(result, "\n".join(filter(None, (issue, context))), vehicle)
    if result["knowledge"] and not result["sources"] and "code" not in result:
        result.update(
            title="Совпадения по описанию симптомов",
            summary="В справочнике нашлись симптомы, похожие на ваше описание.",
            recommendation="Запишите условия появления симптома и сверьте указанные признаки при проверке автомобиля.",
        )
    return result


def diagnosis_attachment(source: dict, localized: dict) -> dict:
    inputs = source["input"]
    findings = (localized.get("knowledge") or localized.get("candidates") or [])[:5]
    dtc = localized if source["kind"] == "dtc" else localized.get("dtc") or {}
    titles = [item.get("title") or item["label"] for item in findings]
    if source["kind"] == "dtc" and dtc.get("title"):
        titles.append(dtc["title"])
    return {
        "id": source["id"],
        "vehicle": source["vehicle"],
        "symptoms": inputs.get("symptoms", ""),
        "additional": inputs.get("additional", ""),
        "dtc": dtc.get("code") or inputs.get("dtc", ""),
        "finding_titles": titles,
        "clarification_answers": localized.get("clarification_answers", []),
    }


def explain_attached_diagnosis(issue: str, source: dict) -> dict | None:
    outcomes = {}
    for language in ("ru", "kk"):
        localized = localize_result(source["result"], language)
        answer = assistant_context.explain_diagnosis(issue, {**source, "result": localized}, language)
        if answer is None:
            return None
        outcomes[language] = {**answer, "diagnosis_context": diagnosis_attachment(source, localized)}
    return {**outcomes["ru"], "_result_kk": outcomes["kk"]}


def json_object() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValueError("Отправьте данные в формате JSON.")
    return data


def read_text(data, key: str, length: int, label: str) -> str:
    value = data.get(key)
    if value is None:
        return ""
    if not isinstance(value, str) or len(value) > length:
        raise ValueError(f"Допустимая длина поля «{label}» — до {length} символов.")
    return value.strip()


def read_number(data: dict, key: str, label: str, *, required: bool = False) -> float | None:
    value = data.get(key)
    if value is None or isinstance(value, str) and not value.strip():
        if required:
            raise ValueError(f"Заполните поле «{label}».")
        return None
    if isinstance(value, str):
        value = value.strip().replace(",", ".")
    if isinstance(value, bool):
        raise ValueError(f"Введите число в поле «{label}».")
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        raise ValueError(f"Введите число в поле «{label}».") from None
    if not math.isfinite(number):
        raise ValueError(f"Введите конечное число в поле «{label}».")
    return number


def read_integer(data: dict, key: str, label: str, minimum: int, maximum: int) -> int | None:
    number = read_number(data, key, label)
    if number is None:
        return None
    if not number.is_integer() or not minimum <= number <= maximum:
        raise ValueError(f"{label} — введите число от {minimum} до {maximum}.")
    return int(number)


@lru_cache(maxsize=1)
def showroom_make_aliases() -> dict[tuple[str, ...], str]:
    aliases = {
        tuple(model_library.words(alias)): make
        for make, variants in car3d.catalog()["make_aliases"].items()
        for alias in (make, *variants)
    }
    for make in car_knowledge.catalog():
        for alias in (make["make"], *make["aliases"]):
            aliases[tuple(model_library.words(alias))] = make["make"]
    return aliases


def showroom_form_vehicle(query: str, resolved: dict) -> dict | None:
    """Identify the vehicle independently of whether its exact 3D asset is available."""
    if resolved["exact"]:
        vehicle = {"make": resolved["make"], "model": resolved["form_model"]}
        year = resolved["year"]
    else:
        year = None
        if leading := re.match(r"^([0-9]{4})\s+", query):
            year = int(leading[1])
            query = query[leading.end():]
        words = list(SHOWROOM_WORD.finditer(query))
        tokens = [tuple(model_library.words(word[0])) for word in words]
        make, model = "", ""
        aliases = showroom_make_aliases()
        for count in range(len(tokens), 0, -1):
            if make := aliases.get(tuple(token for word in tokens[:count] for token in word)):
                model = query[words[count - 1].end():].strip(" \t,;:—–-/")
                break
        if not make and "/" in query:
            # Explicit make/model input also works for a make outside either catalog.
            make, model = (item.strip() for item in query.split("/", 1))
        if not make or not model:
            return None

        profile = car_knowledge.lookup_profile({"make": make, "model": model})
        if not profile and (trailing := SHOWROOM_TRAILING_YEAR.search(model)) and 1886 <= int(trailing[1]) <= 2100:
            year = int(trailing[1])
            model = model[:trailing.start()].rstrip(" \t,;:—–-/")
            profile = car_knowledge.lookup_profile({"make": make, "model": model})
        if not profile and (leading := re.match(r"^([0-9]{4})\s+", model)):
            # A leading number can be a model name, so only move it if the rest is known.
            profile = car_knowledge.lookup_profile({"make": make, "model": model[leading.end():]})
            if profile:
                year = int(leading[1])
        if profile:
            make, model = profile["make"], profile["model"]
        if not set(model_library.words(model)) - SHOWROOM_VAGUE_MODEL or max(len(make), len(model)) > 64:
            return None
        vehicle = {"make": make, "model": model}
    if year is not None and 1886 <= year <= datetime.now().year + 1:
        vehicle["year"] = year
    return vehicle


def resolve_showroom(args: dict) -> dict:
    requested_vehicle = {"make": args["make"], "model": args["model"]}
    explicit_vehicle = requested_vehicle if any(requested_vehicle.values()) else None
    if explicit_vehicle:
        vehicle_scope.require(explicit_vehicle, allow_empty=False)
    resolved = car3d.resolve(**args)
    if resolved.get("excluded"):
        raise ValueError(vehicle_scope.UNSUPPORTED_MESSAGE)
    if resolved["exact"]:
        name = " ".join(dict.fromkeys(filter(None, (resolved["model"], resolved["generation"]))))
        profile = car_knowledge.lookup_profile({"make": resolved["make"], "model": name})
        resolved["form_model"] = profile["model"] if profile else name
    vehicle = showroom_form_vehicle(args["text"], resolved) if args["text"] else None
    resolved_vehicle = {"make": resolved["make"], "model": resolved["model"]}
    vehicle_scope.require(vehicle or explicit_vehicle or resolved_vehicle, allow_empty=False)
    if vehicle:
        resolved["form_vehicle"] = vehicle
    return resolved


def read_vehicle(data) -> dict:
    vehicle = {}
    for key, label in (("make", "Марка"), ("model", "Модель"), ("engine", "Двигатель")):
        value = read_text(data, key, 64, label)
        if value:
            vehicle[key] = value
    year = data.get("year")
    if year is not None and not (isinstance(year, str) and not year.strip()):
        if isinstance(year, str) and year.strip().isascii() and year.strip().isdigit() and len(year.strip()) == 4:
            year = int(year.strip())
        last_year = datetime.now().year + 1
        if type(year) is not int or not 1886 <= year <= last_year:
            raise ValueError(f"Введите год выпуска от 1886 до {last_year}.")
        vehicle["year"] = year
    vehicle_scope.require(vehicle)
    return vehicle


def read_garage_id(value) -> int | None:
    if value is None or value == "":
        return None
    if isinstance(value, str) and len(value) <= 19 and value.isascii() and value.isdecimal():
        value = int(value)
    if type(value) is not int or not 0 < value < 2**63:
        raise ValueError("Выберите автомобиль из гаража.")
    return value


def require_garage_vehicle(garage_id: int, *, active: bool = False) -> dict:
    with closing(connect_history()) as connection:
        saved = garage_store.get_vehicle(connection, garage_id)
    if saved is None:
        raise ValueError("Автомобиль не найден в гараже.")
    vehicle_scope.require(saved["vehicle"], allow_empty=False)
    if active and saved.get("archived"):
        raise ValueError("Сначала верните автомобиль из архива.")
    return saved


def check_vehicle(data) -> tuple[dict, int | None]:
    garage_id = read_garage_id(data.get("garage_id"))
    if garage_id is None:
        return read_vehicle(data), None
    return require_garage_vehicle(garage_id, active=True)["vehicle"], garage_id


def read_upload(file_type: str, max_bytes: int) -> tuple[str, bytes]:
    upload = request.files.get("file")
    if not upload or not upload.filename:
        raise ValueError(f"Выберите файл {file_type}.")
    filename = upload.filename.replace("\\", "/").rsplit("/", 1)[-1]
    if not filename.casefold().endswith(f".{file_type.casefold()}") or len(filename) > 200:
        raise ValueError(f"Выберите файл с расширением .{file_type.casefold()}.")
    content = upload.stream.read(max_bytes + 1)
    if len(content) > max_bytes:
        raise RequestEntityTooLarge()
    if not content:
        raise ValueError("Выбранный файл пуст.")
    return filename, content


def vehicle_key(vehicle: dict) -> str:
    values = [" ".join(str(vehicle.get(key, "")).casefold().split()) for key in ("make", "model", "year", "engine")]
    return json.dumps(values, ensure_ascii=False, separators=(",", ":"))


def connect_history() -> sqlite3.Connection:
    connection = sqlite3.connect(current_app.config["DATABASE"], timeout=10)
    connection.row_factory = sqlite3.Row
    connection.create_function("vehicle_in_scope", 1, vehicle_scope.allows_stored, deterministic=True)
    return connection


def history_view(kind: str, payload: dict) -> dict:
    if kind == "telemetry":
        return {key: value for key, value in payload.items() if key != "samples"}
    if kind == "diagnosis":
        estimate = payload.get("repair")
        result = {**payload, "health": repair.health(payload)}
        if estimate:
            result["repair"] = repair.with_drive_guidance(payload, estimate)
        if result["health"]["score"] is None:
            result.pop("repair", None)
            result["zones"] = []
        return result
    if kind == "dtc" and not payload.get("found"):
        return {**payload, "zones": []}
    return payload


def save_result(kind: str, vehicle: dict, inputs: dict, result: dict, *, garage_id: int | None = None):
    timestamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    records = [json.dumps(value, ensure_ascii=False, allow_nan=False) for value in (vehicle, inputs, result)]
    with closing(connect_history()) as connection, connection:
        cursor = connection.execute(
            "INSERT INTO history (kind, created_at, vehicle_key, vehicle_json, input_json, result_json, garage_id) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (kind, timestamp, vehicle_key(vehicle), *records, garage_id),
        )
        record_id = cursor.lastrowid
    result = localize_result(result, request_language())
    record = {
        "id": record_id,
        "kind": kind,
        "created_at": timestamp,
        "vehicle": vehicle,
        "input": inputs,
        "result": history_view(kind, result),
    }
    if garage_id is not None:
        record["garage_id"] = garage_id
    return jsonify(result=result, record=record)


def read_history(
    *, kind: str | None = None, vehicle: dict | None = None, record_id: int | None = None,
    garage_id: int | None = None, limit: int, include_samples: bool = False, before: int | None = None,
) -> list[dict]:
    conditions = ["vehicle_in_scope(history.vehicle_json)"]
    values = []
    if kind is not None:
        conditions.append("kind = ?")
        values.append(kind)
    if garage_id is not None:
        condition, parameters = garage_store.history_filter(garage_id, vehicle_key(vehicle or {}))
        conditions.append(condition)
        values.extend(parameters)
    elif vehicle is not None:
        conditions.extend(("vehicle_key = ?", "garage_id IS NULL"))
        values.append(vehicle_key(vehicle))
    if record_id is not None:
        conditions.append("id = ?")
        values.append(record_id)
    if before is not None:
        conditions.append("id < ?")
        values.append(before)
    query = "SELECT id, kind, created_at, vehicle_json, input_json, result_json, garage_id, outcome_json FROM history"
    if conditions:
        query += " WHERE " + " AND ".join(conditions)
    query += " ORDER BY id DESC LIMIT ?"
    values.append(limit)
    history = []
    with closing(connect_history()) as connection:
        for row in connection.execute(query, values):
            result = json.loads(row["result_json"])
            record = {
                "id": row["id"],
                "kind": row["kind"],
                "created_at": row["created_at"],
                "vehicle": json.loads(row["vehicle_json"]),
                "input": json.loads(row["input_json"]),
                "result": result if include_samples else history_view(row["kind"], result),
            }
            if row["garage_id"] is not None:
                record["garage_id"] = row["garage_id"]
            if row["outcome_json"] is not None:
                record["outcome"] = json.loads(row["outcome_json"])
            history.append(record)
    return history


app = create_app()


if __name__ == "__main__":
    from argparse import ArgumentParser
    from threading import Thread
    import webbrowser

    from werkzeug.serving import make_server

    parser = ArgumentParser(description="AI Car Doctor local server")
    parser.add_argument("--port", type=int, default=5000, help="0 selects an available port")
    parser.add_argument("--open", action="store_true", help="open the default browser")
    args = parser.parse_args()
    server = make_server("127.0.0.1", args.port, app, threaded=True)
    url = f"http://127.0.0.1:{server.server_port}/"
    print(f"AI Car Doctor: {url}", flush=True)
    if args.open:
        Thread(target=webbrowser.open, args=(url,), daemon=True).start()
    try:
        server.serve_forever()
    finally:
        server.server_close()
