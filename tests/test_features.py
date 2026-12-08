"""Tests for the redesign features: 3D catalog, VIN, explanations, anomalies, costs, service and PWA."""

from datetime import date, timedelta
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unittest

from app import create_app
import car3d
import diagnosis
import repair
import ui_text
import vehicle_modules
import vin

ROOT = Path(__file__).resolve().parents[1]


class VinTest(unittest.TestCase):
    def test_check_digit_matches_the_iso_example(self):
        self.assertEqual(vin.check_digit("1M8GDM9AXKP042788"), "X")
        self.assertTrue(vin.decode("1M8GDM9AXKP042788")["checksum_ok"])

    def test_decodes_make_region_and_year(self):
        result = vin.decode("wbafr7c55-bc123456")
        self.assertEqual(result["vin"], "WBAFR7C55BC123456")
        self.assertEqual(result["make"], "BMW")
        self.assertEqual(result["country"], "Германия")
        self.assertEqual(result["year"], 2011)
        self.assertFalse(result["checksum_required"])

    def test_rejects_wrong_length_and_letters(self):
        with self.assertRaisesRegex(ValueError, "17"):
            vin.decode("WBA123")
        with self.assertRaisesRegex(ValueError, "I, O и Q"):
            vin.decode("WBAFR7C55BC12345O")


class Model3dTest(unittest.TestCase):
    def test_finds_exact_generation_in_russian_and_latin(self):
        for query in ("BMW 528i F10 2014", "бмв ф10", "BMW 5 series 2013"):
            with self.subTest(query=query):
                model = car3d.resolve(query)
                self.assertEqual(model["id"], "bmw_f10")
                self.assertTrue(model["exact"])
        self.assertEqual(car3d.resolve("BMW 5 series 2008")["id"], "bmw_e60")
        self.assertEqual(car3d.resolve(make="Mercedes-Benz", model="E-Class", year=2014)["id"], "mercedes_w212")

    def test_unknown_car_gets_a_generic_body_of_the_right_type(self):
        suv = car3d.resolve("BMW X6")
        self.assertFalse(suv["exact"])
        self.assertEqual(suv["body"], "suv")
        self.assertEqual(suv["grille"], "kidney")
        self.assertEqual(car3d.resolve("BMW M140i хэтчбек")["body"], "hatchback")
        self.assertEqual(len(suv["dims"]), 4)

    def test_f10_uses_the_supplied_local_model(self):
        model = car3d.resolve("BMW M5 F10 2012")
        self.assertEqual(model["glb"], "models/bmw_m5_f10_2012.glb")
        self.assertEqual(model["credit"]["author"], "OUTPISTON")
        self.assertEqual(model["year"], 2012)
        self.assertIsNone(model["library"])
        self.assertIsNone(model["sketchfab"])
        self.assertIsNone(car3d.library_request("BMW F10"))
        with (ROOT / "static" / model["glb"]).open("rb") as asset:
            self.assertEqual(asset.read(4), b"glTF")

    def test_catalog_entries_are_complete(self):
        catalog = car3d.catalog()
        self.assertGreaterEqual(len(catalog["models"]), 16)
        for entry in catalog["models"]:
            with self.subTest(entry=entry["id"]):
                self.assertIn(entry["body"], car3d.GENERIC_DIMS)
                self.assertEqual(len(entry["dims"]), 4)
                self.assertLess(entry["years"][0], entry["years"][1] + 1)
                self.assertIn(entry["make"], {"BMW", "Mercedes-Benz", "Ford", "Lexus", "Porsche"})

    def test_dtc_and_findings_map_to_zones(self):
        self.assertEqual(car3d.dtc_zone("P0301"), "engine")
        self.assertEqual(car3d.dtc_zone("P0171"), "fuel")
        self.assertEqual(car3d.dtc_zone("C0035"), "brakes_front")
        self.assertIsNone(car3d.dtc_zone("X1234"))
        zones = car3d.zones_for_result({
            "knowledge": [{"id": "brake_noise", "level": "high", "title": "Скрип"}],
            "candidates": [{"id": "brakes", "score": 0.9, "label": "Тормоза"}, {"id": "engine", "score": 0.01}],
        })
        self.assertEqual(zones, [{"id": "brakes_front", "level": "high", "source": "Скрип"}])


class InsightTest(unittest.TestCase):
    def test_explanation_points_to_words_from_the_description(self):
        result = diagnosis.diagnose("троит двигатель и трясет на холостых")
        self.assertEqual(result["status"], "ok")
        self.assertIn(result["confidence"], {"high", "medium", "low"})
        terms = [item["term"] for item in result["explanation"]]
        self.assertTrue(terms)
        self.assertTrue(all(item["weight"] > 0 for item in result["explanation"]))
        self.assertIn("троит", terms)

    def test_confidence_levels(self):
        self.assertEqual(diagnosis.confidence([(0, 0.9), (1, 0.05)]), "high")
        self.assertEqual(diagnosis.confidence([(0, 0.4), (1, 0.35)]), "low")

    def test_health_and_repair_estimate(self):
        result = {"knowledge": [{"id": "brake_failure", "level": "high"}], "candidates": [{"id": "brakes", "score": 0.9}]}
        health = repair.health(result)
        self.assertLess(health["score"], 80)
        self.assertEqual(health["level"], "urgent")
        cheap = repair.estimate(result, {"make": "Lada"})
        premium = repair.estimate(result, {"make": "BMW"})
        self.assertEqual(cheap["key"], "brake_failure")
        self.assertGreater(premium["max_kzt"], cheap["max_kzt"])
        self.assertTrue(premium["premium"])
        self.assertIsNone(repair.estimate({}))

    def test_health_does_not_score_unrecognized_or_weak_evidence(self):
        for result in ({}, {"dtc": {"code": "P0123", "found": False}}, {
            "candidates": [{"id": "engine", "score": 0.32}], "confidence": "low",
        }):
            with self.subTest(result=result):
                self.assertEqual(repair.health(result), {"score": None, "level": "unknown", "reasons": []})

    def test_isolation_forest_flags_an_unusual_sample(self):
        samples = [{"rpm": 2000 + i * 5, "coolant_c": 88 + (i % 3) * 0.3, "speed_kmh": 60 + i % 4} for i in range(60)]
        samples[37] = {"rpm": 6200, "coolant_c": 118, "speed_kmh": 5}
        found = vehicle_modules.telemetry_anomalies(samples)
        self.assertEqual(found["status"], "ok")
        self.assertIn(37, found["indices"])
        self.assertLess(len(found["indices"]), 10)
        self.assertEqual(vehicle_modules.telemetry_anomalies(samples[:5])["status"], "insufficient")


class FeatureApiTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.client = create_app({"TESTING": True, "DATABASE": Path(directory.name) / "history.sqlite3"}).test_client()

    def test_diagnosis_includes_zones_health_and_cost(self):
        response = self.client.post("/api/diagnose", json={"make": "BMW", "model": "528i", "symptoms": "скрипят тормоза при торможении"})
        self.assertEqual(response.status_code, 200, response.get_json())
        result = response.get_json()["result"]
        self.assertIn("brakes_front", {zone["id"] for zone in result["zones"]})
        self.assertIn("score", result["health"])
        self.assertGreater(result["repair"]["min_kzt"], 0)
        self.assertTrue(result["explanation"])
        dtc = self.client.post("/api/dtc", json={"code": "P0301"}).get_json()["result"]
        self.assertEqual(dtc["zones"][0]["id"], "engine")

    def test_vague_symptoms_and_unknown_code_do_not_imply_a_healthy_car(self):
        for data in ({"symptoms": "Машина ведёт себя странно."}, {"dtc": "P0123"}):
            with self.subTest(data=data):
                response = self.client.post("/api/diagnose", json=data)
                self.assertEqual(response.status_code, 200, response.get_json())
                result = response.get_json()["result"]
                self.assertEqual(result["health"]["level"], "unknown")
                self.assertIsNone(result["health"]["score"])
                self.assertEqual(result["zones"], [])
                self.assertNotIn("repair", result)
        dtc = self.client.post("/api/dtc", json={"code": "P0123"}).get_json()["result"]
        self.assertFalse(dtc["found"])
        self.assertEqual(dtc["zones"], [])

    def test_urgent_finding_takes_precedence_over_the_health_score(self):
        response = self.client.post("/api/diagnose", json={"symptoms": "Педаль тормоза проваливается"})
        result = response.get_json()["result"]
        self.assertEqual(result["knowledge"][0]["id"], "brake_failure")
        self.assertEqual(result["health"]["level"], "urgent")
        self.assertEqual(result["repair"]["drive"], "no")

    def test_model3d_and_vin_endpoints(self):
        listed = self.client.get("/api/models3d").get_json()["models"]
        self.assertEqual([item["id"] for item in listed], [entry["id"] for entry in car3d.catalog()["models"]])
        self.assertEqual({item["make"] for item in listed}, {"BMW", "Mercedes-Benz", "Ford", "Lexus", "Porsche"})
        self.assertEqual([item["model"] for item in listed if item["make"] == "Ford"], ["Mustang"])
        decoded = self.client.get("/api/vin/WBAFR7C55BC123456").get_json()["result"]
        self.assertEqual(decoded["make"], "BMW")
        self.assertEqual(decoded["model3d"]["make"], "BMW")
        toyota = self.client.get("/api/vin/JTDKN3DU0A0000000")
        self.assertEqual(toyota.status_code, 200)
        unlisted = toyota.get_json()["result"]
        self.assertEqual(unlisted["make"], "Toyota")
        self.assertFalse(unlisted["supported"])
        self.assertFalse(unlisted.get("model3d"))
        for value, make in (("JTHBP5C20D5000000", "Lexus"), ("WP0AD2A90MS000000", "Porsche")):
            decoded = self.client.get(f"/api/vin/{value}").get_json()["result"]
            self.assertEqual(decoded["make"], make)
            self.assertTrue(decoded["needs_model"])
            self.assertNotIn("model3d", decoded)
        kazakh = self.client.get("/api/vin/WBAFR7C55BC123456", headers={"Accept-Language": "kk"}).get_json()["result"]
        self.assertEqual(kazakh["region"], "Еуропа")
        error = self.client.get("/api/vin/123", headers={"Accept-Language": "kk"})
        self.assertEqual(error.status_code, 400)
        self.assertIn("17 таңба", error.get_json()["error"])

    def test_e60_serves_the_requested_outpiston_model_locally(self):
        response = self.client.get("/api/model3d", query_string={"q": "BMW M5 E60 2009"})
        self.assertEqual(response.status_code, 200, response.get_json())
        model = response.get_json()["model"]
        self.assertEqual(model["id"], "bmw_e60")
        self.assertEqual(model["glb"], "models/bmw_m5_e60_outpiston.glb")
        self.assertIsNone(model["sketchfab"])
        self.assertEqual(model["credit"]["author"], "OUTPISTON")
        self.assertTrue(model["credit"]["url"].endswith("cf06f6e9cdd74b1687e313c12ef8b529"))
        with self.client.get(f'/static/{model["glb"]}') as asset:
            self.assertEqual(asset.status_code, 200)
            self.assertTrue(asset.get_data().startswith(b"glTF"))

    def test_cls63_uses_the_supplied_local_model_from_search(self):
        for query in ("CLS", "Mercedes CLS 63 AMG", "мерседес цлс 63", "C218", "W218"):
            with self.subTest(query=query):
                model = self.client.get("/api/model3d", query_string={"q": query}).get_json()["model"]
                self.assertEqual(model["id"], "mercedes_cls63_c218")
                self.assertEqual(model["glb"], "models/mercedes_cls63_c218_dzst.glb")
                self.assertEqual(model["form_vehicle"], {"make": "Mercedes-Benz", "model": "CLS 63 AMG C218"})
                self.assertEqual(model["credit"]["author"], "DZST ALG STREET")
                self.assertEqual(model["credit"]["license"], "CC BY 4.0")
                self.assertIsNone(model["library"])
                self.assertIsNone(model["sketchfab"])
        with self.client.get("/static/models/mercedes_cls63_c218_dzst.glb", headers={"Range": "bytes=0-3"}) as asset:
            self.assertEqual(asset.status_code, 206)
            self.assertEqual(asset.get_data(), b"glTF")

    def test_f90_has_a_local_model_and_diagnostic_profile(self):
        cases = (
            ("BMW M5 F90 2022", 2022),
            ("BMW M5 2018", 2018),
            ("БМВ М5 Ф90", None),
            ("F90", None),
        )
        for query, year in cases:
            with self.subTest(query=query):
                model = self.client.get("/api/model3d", query_string={"q": query}).get_json()["model"]
                self.assertEqual(model["id"], "bmw_f90")
                self.assertEqual(model["glb"], "models/bmw_m5_f90_2018.glb")
                self.assertFalse(model["bundled"])
                self.assertIsNone(model["sketchfab"])
                self.assertIsNone(model["library"])
                vehicle = {"make": "BMW", "model": "M5 F90"}
                if year is not None:
                    vehicle["year"] = year
                self.assertEqual(model["form_vehicle"], vehicle)
        with self.client.get("/static/models/bmw_m5_f90_2018.glb") as asset:
            self.assertEqual(asset.status_code, 200)
            self.assertTrue(asset.get_data().startswith(b"glTF"))
        for query, key in (("BMW 3 Series G20 2022", "bmw_g20"), ("BMW M5 F10 2014", "bmw_f10"),
                           ("BMW M5 E39 2002", "bmw_e39"), ("BMW M5 F90 2025", "generic_sedan")):
            with self.subTest(query=query):
                model = self.client.get("/api/model3d", query_string={"q": query}).get_json()["model"]
                self.assertEqual(model["id"], key)
                self.assertIsNone(model["sketchfab"])

    def test_g20_uses_the_supplied_local_model(self):
        for query in ("G20", "BMW 330i G20 2022", "БМВ Г20"):
            with self.subTest(query=query):
                response = self.client.get("/api/model3d", query_string={"q": query})
                self.assertEqual(response.status_code, 200, response.get_json())
                model = response.get_json()["model"]
                self.assertEqual(model["id"], "bmw_g20")
                self.assertEqual(model["glb"], "models/bmw_g20_330i.glb")
                self.assertEqual(model["credit"]["author"], "KOElkast1007")
                self.assertIsNone(model["library"])
                self.assertIsNone(model["sketchfab"])
        with self.client.get("/static/models/bmw_g20_330i.glb", headers={"Range": "bytes=0-3"}) as asset:
            self.assertEqual(asset.status_code, 206)
            self.assertEqual(asset.get_data(), b"glTF")

    def test_supplied_ford_and_mercedes_models_open_locally(self):
        cases = (
            ((("Ford Mustang GT 2015", 2015), ("Ford Mustang 2020", 2020)),
             "ford_mustang_s550", "ford_mustang_gt_2015.glb", "coupe"),
            ((("W205", None), ("Mercedes-AMG C 63 S Coupé C205", None)),
             "mercedes_w205", "mercedes_amg_c63_s_c205.glb", "coupe"),
            ((("W210", None), ("Mercedes E50 AMG 1996", 1996)),
             "mercedes_w210", "mercedes_e50_amg_w210_1996.glb", "sedan"),
            ((("W222", None), ("Mercedes S 65 AMG", None)),
             "mercedes_w222", "mercedes_s65_w222.glb", "sedan"),
        )
        for queries, vehicle_id, filename, body in cases:
            for query, year in queries:
                with self.subTest(query=query):
                    response = self.client.get("/api/model3d", query_string={"q": query})
                    self.assertEqual(response.status_code, 200, response.get_json())
                    model = response.get_json()["model"]
                    self.assertEqual(model["id"], vehicle_id)
                    self.assertEqual(model["glb"], f"models/{filename}")
                    self.assertEqual(model["body"], body)
                    self.assertIsNone(model["library"])
                    self.assertIsNone(model["sketchfab"])
                    self.assertEqual(model["form_vehicle"].get("year"), year)
            with self.client.get(f"/static/models/{filename}", headers={"Range": "bytes=0-3"}) as asset:
                self.assertEqual(asset.status_code, 206)
                self.assertEqual(asset.get_data(), b"glTF")
            self.assertEqual(self.client.post("/api/model3d/fetch", json={"q": queries[0][0]}).status_code, 400)

    def test_supplied_lexus_and_porsche_models_work_with_garage_and_diagnosis(self):
        cases = (
            ("Лексус ИС-Ф 2013", "Lexus", "IS F", 2013, "lexus_is_f", "lexus_is_f_2013.glb"),
            ("Lexus LFA10 2011", "Lexus", "LFA", 2011, "lexus_lfa", "lexus_lfa_2011.glb"),
            ("Порше Каррера ГТ 2004", "Porsche", "Carrera GT", 2004, "porsche_carrera_gt", "porsche_carrera_gt_2004.glb"),
            ("Porsche 911 992 2021", "Porsche", "911 Turbo S", 2021, "porsche_911_turbo_s", "porsche_911_with_interior.glb"),
        )
        for query, make, name, year, vehicle_id, filename in cases:
            with self.subTest(query=query):
                vehicle = {"make": make, "model": name, "year": year}
                response = self.client.get("/api/model3d", query_string={"q": query})
                self.assertEqual(response.status_code, 200, response.get_json())
                model = response.get_json()["model"]
                self.assertEqual(model["id"], vehicle_id)
                self.assertEqual(model["glb"], f"models/{filename}")
                self.assertEqual(model["form_vehicle"], vehicle)
                self.assertIsNone(model["library"])
                direct = self.client.get("/api/model3d", query_string=vehicle)
                self.assertEqual(direct.status_code, 200, direct.get_json())
                self.assertEqual(direct.get_json()["model"]["id"], vehicle_id)
                with self.client.get(f"/static/models/{filename}", headers={"Range": "bytes=0-3"}) as asset:
                    self.assertEqual(asset.status_code, 206)
                    self.assertEqual(asset.get_data(), b"glTF")
                saved = self.client.post("/api/garage", json=vehicle)
                self.assertEqual(saved.status_code, 201, saved.get_json())
                garage_id = saved.get_json()["vehicle"]["id"]
                check = self.client.post("/api/dtc", json={"garage_id": garage_id, "code": "P0301"})
                self.assertEqual(check.status_code, 200, check.get_json())
                record = check.get_json()["record"]
                self.assertEqual(record["vehicle"], vehicle)
                self.assertEqual(record["result"]["zones"][0]["id"], "engine")
                history = self.client.get("/api/history", query_string={"garage_id": garage_id}).get_json()["items"]
                self.assertEqual([item["id"] for item in history], [record["id"]])

    def test_unsupported_3d_models_cannot_be_opened_or_downloaded(self):
        queries = ("Toyota Camry XV70", "Ford Transit", "Ford Mustang Mach-E", "Форд Фокус",
                   "Nissan кроссовер 2020", "One Off Experimental Car", "Lexus RX 350", "Lexus IS F Sport",
                   "Porsche Cayenne", "Porsche 911 991", "Porsche 911 GT3", "BMW Ф-30",
                   "BMW 5 Series G30 2022", "БМВ джи60", "BMW X3 G01", "Mercedes G63 W463",
                   "Mercedes C-Class W206", "Мерс В-214", "BMW 3 Series 2018", "BMW 530d 2020",
                   "BMW 5 Series 2025", "BMW X3 2022", "Mercedes G-Class 2020",
                   "Mercedes C-Class 2022", "Mercedes E-Class 2024")
        for query in queries:
            with self.subTest(query=query):
                data = {"q": query}
                response = self.client.get("/api/model3d", query_string=data)
                self.assertEqual(response.status_code, 400, response.get_json())
                self.assertTrue(response.get_json()["error"])
                download = self.client.post("/api/model3d/fetch", json=data)
                self.assertEqual(download.status_code, 400, download.get_json())

    def test_surviving_generations_remain_available_at_transition_years(self):
        for query, vehicle_id in (
            ("BMW 3 Series 2019", "bmw_g20"),
            ("BMW 5 Series 2017", "bmw_f10"),
            ("Mercedes C-Class 2021", "mercedes_w205"),
            ("Mercedes E-Class 2023", "mercedes_w213"),
        ):
            with self.subTest(query=query):
                response = self.client.get("/api/model3d", query_string={"q": query})
                self.assertEqual(response.status_code, 200, response.get_json())
                self.assertEqual(response.get_json()["model"]["id"], vehicle_id)
        for query in ("BMW X3 F25 2015", "BMW M3 F80 2015", "Mercedes G-Class W465"):
            with self.subTest(query=query):
                self.assertIsNotNone(car3d.library_request(query))
        self.assertIsNone(car3d.library_request("BMW X3"))
        self.assertIsNone(car3d.library_request("Mercedes G-Class"))
        with self.client.get("/static/models/auto/mercedes_g_w463.glb") as asset:
            self.assertEqual(asset.status_code, 404)

    def test_showroom_fills_the_form_without_an_exact_3d_match(self):
        cases = (
            ("БМВ Z8 2002", {"make": "BMW", "model": "Z8", "year": 2002}),
            ("Mercedes-Benz 190E 1992", {"make": "Mercedes-Benz", "model": "190E", "year": 1992}),
            ("BMW M5 F90 2025", {"make": "BMW", "model": "M5 F90", "year": 2025}),
        )
        for query, expected in cases:
            with self.subTest(query=query):
                model = self.client.get("/api/model3d", query_string={"q": query}).get_json()["model"]
                self.assertFalse(model["exact"])
                self.assertEqual(model["form_vehicle"], expected)

    def test_warning_lights_have_both_languages_and_a_zone(self):
        lights = self.client.get("/api/lights").get_json()["lights"]
        self.assertGreaterEqual(len(lights), 12)
        for light in lights:
            with self.subTest(light=light["id"]):
                self.assertIn(light["color"], {"red", "amber", "green", "blue"})
                self.assertTrue(light["ru"]["action"] and light["kk"]["action"])
                self.assertTrue(light["svg"].startswith("<"))
                self.assertTrue(light["zone"] is None or light["zone"] in car3d.ZONE_IDS)

    def test_service_reminders(self):
        vehicle = self.client.post("/api/garage", json={"make": "BMW", "model": "3 Series", "year": 2019}).get_json()["vehicle"]
        url = f"/api/garage/{vehicle['id']}/service"
        status = self.client.get(url).get_json()["result"]
        self.assertTrue(all(item["status"] == "unknown" for item in status["items"]))
        self.client.post(url, json={"mileage": 120000})
        updated = self.client.post(url, json={"item": "oil", "km": 112000, "done_on": date.today().isoformat()})
        self.assertEqual(updated.status_code, 200, updated.get_json())
        oil = next(item for item in updated.get_json()["result"]["items"] if item["id"] == "oil")
        self.assertEqual(oil["km_left"], oil["interval_km"] - 8000)
        self.assertIn(oil["status"], {"ok", "soon"})
        overdue = self.client.post(url, json={"item": "brake_fluid", "km": 50000}).get_json()["result"]
        self.assertEqual(next(item for item in overdue["items"] if item["id"] == "brake_fluid")["status"], "overdue")
        future = (date.today() + timedelta(days=3)).isoformat()
        self.assertEqual(self.client.post(url, json={"item": "oil", "done_on": future}).status_code, 400)
        unknown = self.client.post(url, json={"item": "teleport"}, headers={"Accept-Language": "kk"})
        self.assertEqual(unknown.status_code, 400)
        self.assertIn("тізімінен", unknown.get_json()["error"])
        self.assertEqual(self.client.get("/api/garage/999/service").status_code, 400)

    def test_page_works_offline_and_installs_as_an_app(self):
        page = self.client.get("/").get_data(as_text=True)
        self.assertIn('type="importmap"', page)
        self.assertIn("js/enhance.js", page)
        self.assertIn('id="drift-intro"', page)
        self.assertIn('list="showroom-models"', page)
        self.assertIn('<option value="BMW M5 F90">', page)
        self.assertRegex(page, r'<option value="Ford Mustang[^"]*">')
        self.assertIn('<option value="Lexus IS F USE20">', page)
        self.assertIn('<option value="Lexus LFA LFA10">', page)
        self.assertIn('<option value="Porsche Carrera GT 980">', page)
        self.assertIn('<option value="Porsche 911 Turbo S 992">', page)
        self.assertNotRegex(page, r'<option value="(?:BMW|Mercedes-Benz) [^"]*(?:F30|G30|G60|G01|W463|W206|W214)">')
        self.assertNotIn('<option value="Toyota Camry XV70">', page)
        self.assertIn('data-theme="light"', page)
        self.assertNotRegex(page, r'(?:src|href)="https?://')
        worker = self.client.get("/sw.js")
        self.assertEqual(worker.headers["Service-Worker-Allowed"], "/")
        core = worker.get_data(as_text=True)
        self.assertIn("/static/js/drift-intro.js?v=7", core)
        self.assertIn("/static/js/drift-tunnel.js?v=2", core)
        self.assertIn("/static/audio/f10-drift-v9.wav", core)
        worker.close()
        response = self.client.get("/manifest.webmanifest")
        manifest = json.loads(response.get_data(as_text=True))
        response.close()
        self.assertEqual(manifest["start_url"], "/")
        for icon in manifest["icons"]:
            self.assertTrue((ROOT / icon["src"].lstrip("/")).is_file(), icon["src"])
        for path in ("vendor/three/three.module.min.js", "vendor/three/addons/controls/OrbitControls.js",
                     "vendor/three/addons/loaders/GLTFLoader.js", "vendor/inter/Inter-Regular.woff2",
                     "audio/f10-drift-v9.wav"):
            self.assertTrue((ROOT / "static" / path).is_file(), path)

    def test_every_interface_key_has_russian_and_kazakh_text(self):
        for language in ("ru", "kk"):
            self.assertTrue(all(ui_text.TRANSLATIONS[language].values()))
        page = (ROOT / "templates" / "index.html").read_text(encoding="utf-8")
        keys = set(re.findall(r"\bt\('([a-z0-9_]+)'\)", page))
        keys |= set(re.findall(r'data-i18n(?:-placeholder|-aria-label|-title)?="([a-z0-9_]+)"', page))
        script = (ROOT / "static" / "js" / "enhance.js").read_text(encoding="utf-8")
        keys |= set(re.findall(r"\bT\('([a-z0-9_]+)'", script))
        keys = {key for key in keys if not key.endswith("_")}
        # Keys built in the script from ids, e.g. T('zone_' + zone.id).
        keys |= {f"zone_{zone}" for zone in car3d.ZONE_IDS}
        keys |= {f"level_{level}" for level in ("high", "medium", "low", "ok")}
        keys |= {f"health_{level}" for level in ("good", "attention", "urgent")}
        keys |= {f"drive_{value}" for value in ("no", "short", "ok")}
        keys |= {f"body_{body}" for body in car3d.GENERIC_DIMS}
        keys |= {f"service_{status}" for status in ("ok", "soon", "overdue", "unknown")}
        missing = sorted(key for key in keys if key not in ui_text.TRANSLATIONS["ru"])
        self.assertEqual(missing, [])


if __name__ == "__main__":
    unittest.main()
