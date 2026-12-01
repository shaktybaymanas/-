from contextlib import closing
from io import BytesIO
import json
from pathlib import Path
import re
import sqlite3
import struct
from tempfile import TemporaryDirectory
import unittest
import wave

from app import create_app


class ApiTest(unittest.TestCase):
    def setUp(self):
        temporary_directory = TemporaryDirectory()
        self.addCleanup(temporary_directory.cleanup)
        self.config = {"TESTING": True, "DATABASE": Path(temporary_directory.name) / "history.sqlite3"}
        self.client = create_app(self.config).test_client()

    def test_history_persists_across_app_instances(self):
        response = self.client.post("/api/dtc", json={"code": " p0301 ", "make": "Hyundai", "year": "2024"})
        self.assertEqual(response.status_code, 200, response.get_json())
        payload = response.get_json()
        self.assertEqual(payload["result"]["code"], "P0301")
        self.assertTrue(payload["result"]["found"])
        self.assertEqual(payload["record"]["vehicle"], {"make": "Hyundai", "year": 2024})
        restarted = create_app(self.config).test_client()
        self.assertEqual(restarted.get("/api/history").get_json()["items"], [payload["record"]])

    def test_invalid_input_does_not_create_history(self):
        invalid_requests = [
            ("/api/diagnose", {"symptoms": "", "year": "2024"}),
            ("/api/diagnose", {"symptoms": "Неровный холостой ход", "year": True}),
            ("/api/dtc", {"code": "unknown"}),
            ("/api/fuel", {"actual": "NaN", "baseline": 10}),
        ]
        for route, data in invalid_requests:
            with self.subTest(route=route, data=data):
                response = self.client.post(route, json=data)
                self.assertEqual(response.status_code, 400, response.get_json())
                self.assertTrue(response.get_json()["error"])
        self.assertEqual(self.client.get("/api/history").get_json()["items"], [])

    def test_catalog_suggests_models_and_accepts_unlisted_vehicles(self):
        catalog = self.client.get("/api/catalog").get_json()
        makes = {item["make"]: item["models"] for item in catalog["vehicles"]}
        self.assertIn("M5 F90", makes["BMW"])
        self.assertGreater(catalog["stats"]["models"], 300)
        self.assertGreater(catalog["stats"]["symptom_groups"], 20)
        response = self.client.post("/api/diagnose", json={
            "make": "My custom build", "symptoms": "Двигатель перегревается, из-под капота идёт пар",
        })
        self.assertEqual(response.status_code, 200, response.get_json())
        report = response.get_json()
        self.assertEqual(report["record"]["vehicle"]["make"], "My custom build")
        self.assertEqual(report["result"]["knowledge"][0]["level"], "high")

    def test_kazakh_symptoms_and_history_in_both_languages(self):
        kazakh = {"Accept-Language": "kk-KZ"}
        symptoms = "Қозғалтқыш қызып кетті, капот астынан бу шығады"
        response = self.client.post("/api/diagnose", json={"symptoms": symptoms}, headers=kazakh)
        self.assertEqual(response.status_code, 200, response.get_json())
        report = response.get_json()
        match = report["result"]["knowledge"][0]
        self.assertEqual(match["urgency"], "Жоғары")
        self.assertNotIn("_knowledge_kk", report["result"])
        saved = self.client.get("/api/history").get_json()["items"][0]
        self.assertEqual(saved["input"]["symptoms"], symptoms)
        self.assertEqual(saved["result"]["knowledge"][0]["id"], match["id"])
        self.assertEqual(saved["result"]["knowledge"][0]["urgency"], "Высокая")
        self.assertIn(b'lang="kk"', self.client.get("/?lang=kk").data)
        self.client.set_cookie("ai-car-doctor.language", "kk")
        self.client.set_cookie("ai-car-doctor.theme", "light")
        self.assertIn(b'lang="kk" data-theme="light"', self.client.get("/").data)
        self.assertIn(b'lang="ru"', self.client.get("/?lang=ru").data)

    def test_symptom_checks_follow_known_powertrain(self):
        checks = {}
        for make, model in (("BMW", "M5 F90"), ("Tesla", "Model 3")):
            response = self.client.post("/api/diagnose", json={
                "make": make, "model": model, "symptoms": "Двигатель троит, есть пропуски зажигания",
            })
            self.assertEqual(response.status_code, 200, response.get_json())
            checks[make] = [item["id"] for item in response.get_json()["result"]["knowledge"]]
        self.assertIn("misfire", checks["BMW"])
        self.assertNotIn("misfire", checks["Tesla"])

    def test_submitting_clarifications_refines_the_diagnosis(self):
        for language, symptoms, label in (
            ("ru", "Трясёт машину", "Во время торможения"),
            ("kk", "Көлік дірілдейді", "Тежегенде"),
        ):
            with self.subTest(language=language):
                headers = {"Accept-Language": language}
                data = {"make": "Toyota", "model": "Camry XV70", "symptoms": symptoms}
                first = self.client.post("/api/diagnose", json=data, headers=headers).get_json()
                question = next(item for item in first["result"]["clarifications"] if item["id"] == "vibration_when")
                self.assertIn({"id": "braking", "label": label}, question["choices"])
                self.assertNotIn("brake_vibration", {item["id"] for item in first["result"]["knowledge"]})
                answers = {question["id"]: "braking"}
                response = self.client.post("/api/diagnose", json={**data, "clarification_answers": answers}, headers=headers)
                self.assertEqual(response.status_code, 200, response.get_json())
                refined = response.get_json()
                self.assertIn("brake_vibration", {item["id"] for item in refined["result"]["knowledge"]})
                self.assertNotIn(question["id"], {item["id"] for item in refined["result"]["clarifications"]})
                self.assertEqual(refined["result"]["clarification_answers"][0]["label"], label)
                self.assertEqual(refined["record"]["input"]["symptoms"], symptoms)
                self.assertEqual(refined["record"]["input"]["clarification_answers"], answers)
                self.assertNotEqual(refined["record"]["id"], first["record"]["id"])

    def test_assistant_attaches_the_selected_diagnosis_and_localizes_history(self):
        vehicle = {"make": "Toyota", "model": "Camry XV70"}
        source = self.client.post("/api/diagnose", json={
            **vehicle, "symptoms": "Трясёт машину", "dtc": "P0420",
            "clarification_answers": {"vibration_when": "braking"},
        }).get_json()
        diagnosis_id = source["record"]["id"]
        self.client.post("/api/diagnose", json={"make": "BMW", "symptoms": "Двигатель перегревается в пробке"})
        answer = self.client.post("/api/assistant", json={
            "issue": "Осы нәтиже бойынша алдымен нені тексеру керек?", "diagnosis_id": diagnosis_id, "make": "Ford",
        }, headers={"Accept-Language": "kk"})
        self.assertEqual(answer.status_code, 200, answer.get_json())
        report = answer.get_json()
        result = report["result"]
        context = result["diagnosis_context"]
        self.assertEqual(context["id"], diagnosis_id)
        self.assertEqual(context["vehicle"], vehicle)
        self.assertEqual(context["symptoms"], "Трясёт машину")
        self.assertEqual(context["dtc"], "P0420")
        self.assertEqual(context["clarification_answers"][0]["label"], "Тежегенде")
        self.assertEqual(result["knowledge"][0]["id"], "brake_vibration")
        self.assertEqual(result["recommendation"], result["knowledge"][0]["checks"][0])
        self.assertNotIn("_result_kk", result)
        saved = self.client.get("/api/history").get_json()["items"][0]
        self.assertEqual(saved["id"], report["record"]["id"])
        self.assertEqual(saved["result"]["diagnosis_context"]["clarification_answers"][0]["label"], "Во время торможения")
        self.assertIn("Что проверить", saved["result"]["title"])

    def test_invalid_clarification_and_attachment_are_rejected(self):
        headers = {"Accept-Language": "kk"}
        response = self.client.post("/api/diagnose", json={
            "symptoms": "Трясёт машину", "clarification_answers": {"vibration_when": "invalid"},
        }, headers=headers)
        self.assertEqual(response.status_code, 400)
        self.assertIn("Нақтылау", response.get_json()["error"])
        for invalid_id in (True, 999):
            response = self.client.post("/api/assistant", json={
                "issue": "Что проверить первым?", "diagnosis_id": invalid_id,
            }, headers=headers)
            self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.get("/api/history").get_json()["items"], [])

    def add_garage_car(self, **vehicle):
        response = self.client.post("/api/garage", json=vehicle)
        self.assertEqual(response.status_code, 201, response.get_json())
        return response.get_json()["vehicle"]

    def test_garage_keeps_multiple_cars_after_restart(self):
        first = self.add_garage_car(name="Семейная", make="Toyota", model="Camry", year="2020")
        second = self.add_garage_car(name="Жұмыс көлігі", make="Kia", model="Sportage")
        restarted = create_app(self.config).test_client()
        self.assertEqual(restarted.get("/api/garage").get_json()["vehicles"], [first, second])
        headers = {"Accept-Language": "kk"}
        response = restarted.post("/api/garage", json={"make": "BMW"}, headers=headers)
        self.assertEqual(response.status_code, 400)
        self.assertIn("Көлік маркасы", response.get_json()["error"])
        response = restarted.get("/api/history?garage_id=99999", headers=headers)
        self.assertEqual(response.status_code, 400)
        self.assertIn("гараждан", response.get_json()["error"])

    def test_garage_filters_identical_cars_and_unambiguous_legacy_history(self):
        vehicle = {"make": "Toyota", "model": "Camry", "year": 2020}
        legacy = self.client.post("/api/dtc", json={**vehicle, "code": "P0301"}).get_json()["record"]
        first = self.add_garage_car(name="Первая", **vehicle)
        first_url = f"/api/history?garage_id={first['id']}"
        self.assertEqual(self.client.get(first_url).get_json()["items"], [legacy])
        second = self.add_garage_car(name="Вторая", **vehicle)
        first_record = self.client.post("/api/diagnose", json={
            "garage_id": first["id"], "make": "BMW", "symptoms": "Трясёт машину",
        }).get_json()["record"]
        second_record = self.client.post("/api/diagnose", json={
            "garage_id": second["id"], "symptoms": "Двигатель перегревается",
        }).get_json()["record"]
        self.assertEqual(first_record["vehicle"], vehicle)
        self.assertEqual(first_record["garage_id"], first["id"])
        self.assertEqual(self.client.get(first_url).get_json()["items"], [first_record])
        second_url = f"/api/history?garage_id={second['id']}"
        self.assertEqual(self.client.get(second_url).get_json()["items"], [second_record])
        self.assertEqual(self.client.get("/api/history").get_json()["items"], [second_record, first_record, legacy])

    def test_garage_keeps_telemetry_and_diagnosis_discussion_with_the_right_car(self):
        first = self.add_garage_car(name="Первый", make="BMW", model="M5 F90")["id"]
        second = self.add_garage_car(name="Второй", make="BMW", model="M5 F90")["id"]
        sample = Path(__file__).resolve().parents[1] / "static" / "sample-telemetry.csv"
        with sample.open("rb") as handle:
            upload = self.client.post("/api/telemetry", data={"file": (handle, sample.name), "garage_id": str(first)})
        self.assertEqual(upload.status_code, 200, upload.get_json())
        self.assertEqual(upload.get_json()["record"]["garage_id"], first)
        unavailable = self.client.post("/api/prediction", data={"garage_id": str(second)})
        self.assertEqual(unavailable.status_code, 400)
        prediction = self.client.post("/api/prediction", data={"garage_id": str(first)})
        self.assertEqual(prediction.get_json()["record"]["garage_id"], first)
        diagnosis = self.client.post("/api/diagnose", json={"garage_id": first, "symptoms": "Трясёт при торможении"})
        diagnosis_id = diagnosis.get_json()["record"]["id"]
        discussion = self.client.post("/api/assistant", json={
            "diagnosis_id": diagnosis_id, "garage_id": second, "issue": "Что проверить первым по этому результату?",
        })
        self.assertEqual(discussion.status_code, 200, discussion.get_json())
        self.assertEqual(discussion.get_json()["record"]["garage_id"], first)

    def test_garage_migration_preserves_history_created_before_the_feature(self):
        database = Path(self.config["DATABASE"]).with_name("previous.sqlite3")
        with closing(sqlite3.connect(database)) as connection, connection:
            connection.execute("""
                CREATE TABLE history (
                    id INTEGER PRIMARY KEY, kind TEXT NOT NULL, created_at TEXT NOT NULL, vehicle_key TEXT NOT NULL,
                    vehicle_json TEXT NOT NULL, input_json TEXT NOT NULL, result_json TEXT NOT NULL
                )
            """)
            connection.execute("INSERT INTO history VALUES (?, ?, ?, ?, ?, ?, ?)", (
                7, "dtc", "2026-01-01T00:00:00+00:00", '["bmw","m5 f90","",""]',
                '{"make":"BMW","model":"M5 F90"}', '{"code":"P0301"}', '{"code":"P0301"}',
            ))
        migrated = create_app({**self.config, "DATABASE": database}).test_client()
        saved = migrated.post("/api/garage", json={"make": "BMW", "model": "M5 F90"}).get_json()["vehicle"]
        items = migrated.get(f"/api/history?garage_id={saved['id']}").get_json()["items"]
        self.assertEqual([item["id"] for item in items], [7])
        self.assertNotIn("garage_id", items[0])

    def page_examples(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        match = re.search(
            r'<script id="form-examples" type="application/json">(.*?)</script>',
            response.get_data(as_text=True),
            flags=re.DOTALL,
        )
        self.assertIsNotNone(match)
        return json.loads(match.group(1))

    def test_symptom_examples_return_relevant_checks_in_both_languages(self):
        examples = self.page_examples()["symptoms"]
        self.assertGreaterEqual(len(examples), 18)
        self.assertEqual(examples[0]["make"], "BMW")
        fields = ("make", "model", "year", "engine", "dtc")
        for language in ("ru", "kk"):
            self.assertEqual(len({case[language]["symptoms"] for case in examples}), len(examples))
            for case in examples:
                with self.subTest(language=language, model=case["model"]):
                    payload = {key: case[key] for key in fields}
                    payload.update(case[language])
                    response = self.client.post("/api/diagnose", json=payload, headers={"Accept-Language": language})
                    self.assertEqual(response.status_code, 200, response.get_json())
                    self.assertTrue(response.get_json()["result"]["knowledge"], case[language]["symptoms"])

    def test_assistant_questions_return_an_explanation_in_both_languages(self):
        questions = self.page_examples()["questions"]
        self.assertGreaterEqual(len(questions), 20)
        for language in ("ru", "kk"):
            for question in questions:
                issue = question[language]["question"]
                with self.subTest(language=language, issue=issue):
                    response = self.client.post("/api/assistant", json={"issue": issue}, headers={"Accept-Language": language})
                    self.assertEqual(response.status_code, 200, response.get_json())
                    result = response.get_json()["result"]
                    self.assertTrue(result.get("found") or result["knowledge"] or result["sources"], result)

    def test_kazakh_code_lookup_and_validation(self):
        headers = {"Accept-Language": "kk"}
        response = self.client.post("/api/assistant", json={"issue": "P0301"}, headers=headers)
        self.assertEqual(response.get_json()["result"]["title"], "1-цилиндрдегі тұтану іркілісі")
        response = self.client.post("/api/diagnose", json={}, headers=headers)
        self.assertEqual(response.status_code, 400)
        self.assertIn("Белгілерді сипаттаңыз", response.get_json()["error"])

    def test_fuel_uses_matching_vehicle_history(self):
        for make, actual in (("Hyundai", 8), ("Haval", 15), ("Hyundai", 10)):
            response = self.client.post("/api/fuel", json={"actual": actual, "baseline": 9, "make": make})
            self.assertEqual(response.status_code, 200, response.get_json())
        response = self.client.post("/api/fuel", json={"actual": "13,5", "baseline": 9, "make": "HYUNDAI"})
        self.assertEqual(response.status_code, 200, response.get_json())
        payload = response.get_json()
        self.assertEqual(payload["record"]["input"]["actual"], 13.5)
        self.assertEqual(payload["result"]["delta_pct"], 50.0)
        self.assertIn(8, payload["result"]["history"])
        self.assertIn(10, payload["result"]["history"])
        self.assertNotIn(15, payload["result"]["history"])

    def test_pcm_upload_is_analyzed_without_storing_the_file(self):
        data = BytesIO()
        with wave.open(data, "wb") as recording:
            recording.setnchannels(1)
            recording.setsampwidth(2)
            recording.setframerate(8000)
            frames = struct.pack("<8h", 0, 1000, 1500, 1000, 0, -1000, -1500, -1000)
            recording.writeframes(frames * 2000)
        data.seek(0)
        response = self.client.post("/api/audio", data={"file": (data, "engine.wav")})
        self.assertEqual(response.status_code, 200, response.get_json())
        payload = response.get_json()
        self.assertEqual(payload["result"]["duration_seconds"], 2.0)
        self.assertEqual(payload["record"]["input"], {"filename": "engine.wav"})

    def test_demo_wav_upload_larger_than_a_multipart_chunk(self):
        sample = Path(__file__).resolve().parents[1] / "static" / "sample-signal.wav"
        with sample.open("rb") as handle:
            response = self.client.post("/api/audio", data={"file": (handle, sample.name)})
        self.assertEqual(response.status_code, 200, response.get_json())
        self.assertEqual(response.get_json()["result"]["dominant_frequency_hz"], 86.0)

    def test_prediction_reuses_only_matching_saved_telemetry(self):
        header = "timestamp,rpm,coolant_c,speed_kmh\n"
        rows = [f"2026-01-01T10:00:{step * 10:02d},1200,{76 + step / 2},50\n" for step in range(6)]
        content = BytesIO((header + "".join(rows)).encode("utf-8"))
        response = self.client.post("/api/telemetry", data={"file": (content, "log.csv"), "make": "Hyundai"})
        self.assertEqual(response.status_code, 200, response.get_json())
        payload = response.get_json()
        self.assertEqual(len(payload["result"]["samples"]), 6)
        self.assertNotIn("samples", payload["record"]["result"])

        wrong_vehicle = self.client.post("/api/prediction", json={"make": "Haval"})
        self.assertEqual(wrong_vehicle.status_code, 400, wrong_vehicle.get_json())
        prediction = self.client.post("/api/prediction", json={}).get_json()
        self.assertEqual(prediction["record"]["vehicle"], {"make": "Hyundai"})
        self.assertEqual(prediction["record"]["input"]["telemetry_id"], payload["record"]["id"])
        self.assertEqual(prediction["result"]["slope_c_per_min"], 3.0)


if __name__ == "__main__":
    unittest.main()
