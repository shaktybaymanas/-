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
        self.assertEqual(car3d.resolve(make="Toyota", model="Camry", year=2015)["id"], "toyota_camry_xv50")

    def test_unknown_car_gets_a_generic_body_of_the_right_type(self):
        suv = car3d.resolve("BMW X6")
        self.assertFalse(suv["exact"])
        self.assertEqual(suv["body"], "suv")
        self.assertEqual(suv["grille"], "kidney")
        self.assertEqual(car3d.resolve("Volkswagen Golf хэтчбек")["body"], "hatchback")
        self.assertEqual(len(suv["dims"]), 4)

    def test_glb_is_only_returned_when_the_file_exists(self):
        model = car3d.resolve("BMW F10")
        import model_library

        expected = (ROOT / "static" / "models" / "bmw_f10.glb").is_file() or bool(model_library.stored("bmw_f10"))
        self.assertEqual(model["glb"] is not None, expected)

    def test_catalog_entries_are_complete(self):
        catalog = car3d.catalog()
        self.assertGreaterEqual(len(catalog["models"]), 16)
        for entry in catalog["models"]:
            with self.subTest(entry=entry["id"]):
                self.assertIn(entry["body"], car3d.GENERIC_DIMS)
                self.assertEqual(len(entry["dims"]), 4)
                self.assertLess(entry["years"][0], entry["years"][1] + 1)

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
        self.assertIn(health["level"], {"attention", "urgent"})
        cheap = repair.estimate(result, {"make": "Lada"})
        premium = repair.estimate(result, {"make": "BMW"})
        self.assertEqual(cheap["key"], "brake_failure")
        self.assertGreater(premium["max_kzt"], cheap["max_kzt"])
        self.assertTrue(premium["premium"])
        self.assertEqual(repair.health({})["score"], 100)
        self.assertIsNone(repair.estimate({}))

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

    def test_model3d_and_vin_endpoints(self):
        model = self.client.get("/api/model3d?q=Toyota+Camry+2019").get_json()["model"]
        self.assertEqual(model["id"], "toyota_camry_xv70")
        self.assertEqual(len(self.client.get("/api/models3d").get_json()["models"]), len(car3d.catalog()["models"]))
        decoded = self.client.get("/api/vin/WBAFR7C55BC123456").get_json()["result"]
        self.assertEqual(decoded["make"], "BMW")
        self.assertEqual(decoded["model3d"]["make"], "BMW")
        kazakh = self.client.get("/api/vin/WBAFR7C55BC123456", headers={"Accept-Language": "kk"}).get_json()["result"]
        self.assertEqual(kazakh["region"], "Еуропа")
        error = self.client.get("/api/vin/123", headers={"Accept-Language": "kk"})
        self.assertEqual(error.status_code, 400)
        self.assertIn("17 таңба", error.get_json()["error"])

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
        vehicle = self.client.post("/api/garage", json={"make": "Kia", "model": "Rio", "year": 2019}).get_json()["vehicle"]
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
        self.assertIn('data-theme="light"', page)
        self.assertNotRegex(page, r'(?:src|href)="https?://')
        worker = self.client.get("/sw.js")
        self.assertEqual(worker.headers["Service-Worker-Allowed"], "/")
        worker.close()
        response = self.client.get("/manifest.webmanifest")
        manifest = json.loads(response.get_data(as_text=True))
        response.close()
        self.assertEqual(manifest["start_url"], "/")
        for icon in manifest["icons"]:
            self.assertTrue((ROOT / icon["src"].lstrip("/")).is_file(), icon["src"])
        for path in ("vendor/three/three.module.min.js", "vendor/three/addons/controls/OrbitControls.js",
                     "vendor/three/addons/loaders/GLTFLoader.js", "vendor/inter/Inter-Regular.woff2"):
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
