"""Automatic 3D model download, tested against a local fake of the Sketchfab search and Objaverse."""

import gzip
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import struct
import sys
import tempfile
import threading
import unittest
from unittest import mock
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import car3d  # noqa: E402
import model_library  # noqa: E402


def box_glb(boxes) -> bytes:
    """A tiny valid glTF 2.0 binary: one mesh made of axis-aligned boxes (min xyz, max xyz)."""
    positions, indices = [], []
    for low, high in boxes:
        base = len(positions) // 3
        for x in (low[0], high[0]):
            for y in (low[1], high[1]):
                for z in (low[2], high[2]):
                    positions += [x, y, z]
        for a, b, c in ((0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1),
                        (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)):
            indices += [base + a, base + b, base + c]
    vertex_bytes = struct.pack(f"<{len(positions)}f", *positions)
    index_bytes = struct.pack(f"<{len(indices)}I", *indices)
    binary = vertex_bytes + index_bytes
    xs, ys, zs = positions[0::3], positions[1::3], positions[2::3]
    document = {
        "asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": "Car"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "material": 0}]}],
        "materials": [{"name": "Body_Paint", "pbrMetallicRoughness": {"baseColorFactor": [0.8, 0.1, 0.1, 1]}}],
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(vertex_bytes), "target": 34962},
                        {"buffer": 0, "byteOffset": len(vertex_bytes), "byteLength": len(index_bytes), "target": 34963}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(positions) // 3, "type": "VEC3",
             "min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]},
            {"bufferView": 1, "componentType": 5125, "count": len(indices), "type": "SCALAR"},
        ],
    }
    json_chunk = json.dumps(document).encode()
    json_chunk += b" " * (-len(json_chunk) % 4)
    binary += b"\0" * (-len(binary) % 4)
    length = 12 + 8 + len(json_chunk) + 8 + len(binary)
    return (b"glTF" + struct.pack("<II", 2, length) + struct.pack("<I", len(json_chunk)) + b"JSON" + json_chunk
            + struct.pack("<I", len(binary)) + b"BIN\0" + binary)


# A sedan 4.9 m long along -Z (front at -Z), cabin towards the rear (+Z): the viewer must turn it around.
SEDAN = box_glb([((-0.9, 0.2, -2.45), (0.9, 0.8, 2.45)), ((-0.8, 0.8, -0.6), (0.8, 1.45, 1.5))])
UIDS = {"good": "a" * 32, "lowpoly": "b" * 32, "other": "c" * 32, "missing": "d" * 32}


def result(uid, name, faces=250_000, likes=50):
    return {"uid": uid, "name": name, "faceCount": faces, "likeCount": likes,
            "user": {"displayName": "Author " + uid[0], "profileUrl": "https://sketchfab.com/a"},
            "license": {"label": "CC Attribution"}, "viewerUrl": f"https://sketchfab.com/3d-models/x-{uid}",
            "archives": {"glb": {"size": len(SEDAN), "faceCount": faces}},
            "categories": [{"slug": "cars-vehicles"}]}


class FakeLibrary(BaseHTTPRequestHandler):
    searches = []

    def log_message(self, *args):
        pass

    def send(self, body: bytes, kind="application/octet-stream", status=200):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/v3/me":
            if self.headers.get("Authorization") == "Token " + "1" * 32:
                self.send(json.dumps({"username": "dauren", "displayName": "Dauren"}).encode(), "application/json")
            else:
                self.send(b'{"detail":"Invalid token"}', "application/json", status=401)
        elif url.path.startswith("/v3/models/") and url.path.endswith("/download"):
            if self.headers.get("Authorization") != "Token " + "1" * 32:
                self.send(b"{}", "application/json", status=401)
            else:
                base = f"http://127.0.0.1:{self.server.server_port}"
                self.send(json.dumps({"glb": {"url": base + "/signed/model.glb", "size": len(SEDAN)}}).encode(),
                          "application/json")
        elif url.path == "/signed/model.glb":
            self.send(SEDAN, "model/gltf-binary")
        elif url.path == "/v3/models/d5ca29a5d2f341b691118ffb5560b19b":
            details = result(url.path.rsplit("/", 1)[-1], "BMW M5 F10")
            details["isDownloadable"] = True
            details["license"]["slug"] = "by"
            details["license"]["url"] = "http://creativecommons.org/licenses/by/4.0/"
            self.send(json.dumps(details).encode(), "application/json")
        elif url.path == "/v3/search":
            query = parse_qs(url.query)["q"][0]
            FakeLibrary.searches.append(query)
            results = []
            if "f10" in query:
                results = [result(UIDS["lowpoly"], "BMW M5 F10 low poly", likes=900),
                           result(UIDS["missing"], "BMW M5 F10 2013", likes=500),
                           result(UIDS["good"], "BMW M5 F10", likes=120),
                           result(UIDS["other"], "Toyota Camry 2018")]
            self.send(json.dumps({"results": results}).encode(), "application/json")
        elif url.path == "/objaverse/object-paths.json.gz":
            paths = {uid: f"glbs/000-0{index}9/{uid}.glb" for index, uid in enumerate(UIDS.values()) if uid != UIDS["missing"]}
            paths["e" * 32] = "glbs/000-159/" + "e" * 32 + ".glb"
            self.send(gzip.compress(json.dumps(paths).encode()))
        elif url.path.startswith("/objaverse/glbs/") and url.path.endswith(".glb"):
            self.send(SEDAN, "model/gltf-binary")
        else:
            self.send(b"not found", status=404)


class ModelLibraryTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), FakeLibrary)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{cls.server.server_port}"
        cls.patches = [mock.patch.object(model_library, "SKETCHFAB_API", base + "/v3"),
                       mock.patch.object(model_library, "OBJAVERSE_BASE", base + "/objaverse")]
        for patch in cls.patches:
            patch.start()

    @classmethod
    def tearDownClass(cls):
        for patch in cls.patches:
            patch.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.cache = Path(self.temp.name) / "instance"
        self.models = Path(self.temp.name) / "auto"
        local_models = mock.patch.object(car3d, "MODELS_DIRECTORY", Path(self.temp.name))
        local_models.start()
        self.addCleanup(local_models.stop)

    def tearDown(self):
        self.temp.cleanup()

    def test_downloads_the_best_free_model_with_credit(self):
        want = car3d.library_request("BMW 528i F10 2014")
        self.assertEqual(want["key"], "bmw_f10")
        saved = model_library.fetch(want, self.cache, directory=self.models)
        meta = model_library.read_meta("bmw_f10", self.models)
        self.assertEqual(meta["uid"], UIDS["good"])  # low poly skipped, the 2013 one is not in Objaverse
        self.assertEqual(meta["title"], "BMW M5 F10")
        self.assertEqual(meta["license"], "CC Attribution")
        self.assertTrue(saved["glb"].startswith("models/auto/bmw_f10.glb"))
        self.assertTrue(model_library.is_glb(self.models / "bmw_f10.glb"))
        self.assertEqual(saved["credit"]["author"], "Author a")
        self.assertEqual(model_library.lookup(self.cache / model_library.INDEX_NAME, "e" * 32), "000-159")
        self.assertIsNone(model_library.lookup(self.cache / model_library.INDEX_NAME, "f" * 32))

    def test_token_unlocks_models_missing_from_objaverse(self):
        with self.assertRaises(model_library.LibraryError):
            model_library.set_token("2" * 32, self.cache)
        with self.assertRaises(model_library.LibraryError):
            model_library.set_token("not a token", self.cache)
        self.assertEqual(model_library.set_token("1" * 32, self.cache), "Dauren")
        self.assertEqual(model_library.get_token(self.cache), "1" * 32)
        saved = model_library.fetch(car3d.library_request("bmw f10"), self.cache, directory=self.models)
        meta = model_library.read_meta("bmw_f10", self.models)
        self.assertEqual(meta["uid"], UIDS["missing"])  # "BMW M5 F10 2013" now wins: it has a year in range
        self.assertEqual(meta["source"], "Sketchfab download API")
        self.assertTrue(saved["glb"].startswith("models/auto/bmw_f10.glb"))
        model_library.set_token("", self.cache)
        self.assertEqual(model_library.get_token(self.cache), "")

    def test_flip_is_saved(self):
        model_library.fetch(car3d.library_request("bmw f10"), self.cache, directory=self.models)
        self.assertTrue(model_library.set_flip("bmw_f10", True, self.models)["flip"])
        self.assertTrue(model_library.stored("bmw_f10", self.models)["flip"])

    def test_optional_pinned_model_uses_exact_sketchfab_id(self):
        uid = "d5ca29a5d2f341b691118ffb5560b19b"
        want = {**car3d.library_request("bmw f10"), "sketchfab": {"uid": uid}}
        with self.assertRaises(model_library.LibraryError) as error:
            model_library.fetch(want, self.cache, directory=self.models)
        self.assertEqual(error.exception.code, "sketchfab_auth")
        model_library.set_token("1" * 32, self.cache)
        saved = model_library.fetch(want, self.cache, directory=self.models)
        self.assertEqual(model_library.read_meta(want["key"], self.models)["uid"], uid)
        self.assertEqual(saved["credit"]["license_url"], "https://creativecommons.org/licenses/by/4.0/")
        self.assertTrue(model_library.is_glb(self.models / f'{want["key"]}.glb'))

    def test_not_found_is_remembered(self):
        want = car3d.library_request("BMW Z8")
        with self.assertRaises(model_library.LibraryError) as caught:
            model_library.fetch(want, self.cache, directory=self.models)
        self.assertEqual(caught.exception.code, "not_found")
        self.assertEqual(model_library.library_state("q_bmw_z8", self.models)["status"], "not_found")

    def test_offline_is_reported(self):
        want = car3d.library_request("bmw f10")
        with mock.patch.object(model_library, "SKETCHFAB_API", "http://127.0.0.1:9/v3"):
            with self.assertRaises(model_library.LibraryError) as caught:
                model_library.fetch(want, self.cache, directory=self.models)
        self.assertEqual(caught.exception.code, "offline")

    def test_scoring_rules(self):
        want = car3d.library_request("bmw f10")

        def scored(name, **values):
            candidate = model_library.candidate_from_result({**result(UIDS["good"], name), **values})
            return model_library.score(candidate, want)

        self.assertIsNone(scored("BMW F10 wheel"))
        self.assertIsNone(scored("BMW 530d F10", faceCount=2))
        self.assertIsNone(scored("BMW 5 series F10 1998"))
        self.assertIsNone(scored("BMW 5 Series F10 2019"))
        self.assertIsNone(scored("BMW 5 Series G30"))
        self.assertIsNone(scored("BMW 5 Series G60"))
        self.assertIsNotNone(scored("BMW M5 F10 2014"))
        self.assertIsNone(scored("BMW M5 F90 2018"))
        self.assertIsNone(scored("Lego BMW F10"))
        self.assertGreater(scored("BMW M5 F10"), scored("BMW M5 F10 drift"))
        self.assertGreater(scored("BMW M5 F10"), scored("BMW M5 F10", faceCount=5000))
        x6 = car3d.library_request("BMW X6")
        self.assertIsNone(model_library.score(model_library.candidate_from_result(result(UIDS["good"], "X6 robot")), x6))
        w213 = car3d.library_request("Mercedes E-Class W213")
        w214 = model_library.candidate_from_result(result(UIDS["good"], "Mercedes E-Class W214"))
        self.assertIsNone(model_library.score(w214, w213))

    def test_free_text_cars_and_vague_queries(self):
        want = car3d.library_request("BMW Z8 2002")
        self.assertEqual(want["key"], "q_bmw_z8_2002")
        self.assertEqual(want["years"], [1999, 2005])
        self.assertEqual(want["queries"][0], "BMW z8 2002")
        structured = car3d.resolve(make="BMW", model="Z8", year=2002)
        self.assertEqual(structured["library"]["key"], want["key"])
        self.assertNotEqual(car3d.library_request("BMW Z8 2000")["key"], want["key"])
        self.assertIsNone(car3d.library_request("BMW"))
        self.assertIsNone(car3d.library_request("машина"))

    def test_catalog_search_normalizes_punctuation_and_generation_codes(self):
        for query, model_id in (
            ("BMW F 10 2014", "bmw_f10"),
            ("Mercedes E–Class W212 2014", "mercedes_w212"),
            ("BMW X5 G05 2020", "bmw_x5_g05"),
            ("Mercedes E63 2014", "mercedes_w212"),
        ):
            with self.subTest(query=query):
                self.assertEqual(car3d.resolve(query)["id"], model_id)

    def test_conflicting_car_details_do_not_select_an_unrelated_mesh(self):
        for query in ("BMW 5 Series F10 2024", "BMW M5 F90 2015", "BMW X5 F10", "Mercedes-Benz E-Class W212 2021"):
            with self.subTest(query=query):
                selected = car3d.resolve(query)
                self.assertFalse(selected["exact"])
                self.assertIsNone(selected["glb"])
                self.assertIsNone(car3d.library_request(query))

    def test_api_flow(self):
        import app as app_module

        with mock.patch.object(model_library, "AUTO_DIRECTORY", self.models):
            application = app_module.create_app({"TESTING": True, "DATABASE": Path(self.temp.name) / "db.sqlite3"})
            application.instance_path = str(self.cache)
            client = application.test_client()
            model = client.get("/api/model3d?q=bmw+f10").get_json()["model"]
            self.assertIsNone(model["glb"])
            self.assertEqual(model["library"]["key"], "bmw_f10")
            started = client.post("/api/model3d/fetch", json={"q": "bmw f10"})
            self.assertEqual(started.status_code, 202)
            for _ in range(100):
                job = client.get("/api/model3d/fetch/bmw_f10").get_json()["job"]
                if job["state"] in ("done", "failed"):
                    break
                threading.Event().wait(0.05)
            self.assertEqual(job["state"], "done", job)
            self.assertEqual(client.post("/api/model3d/fetch", json={"q": "машина"}).status_code, 400)
            self.assertEqual(client.get("/api/model3d/fetch/..%2Fx").status_code, 404)
            self.assertEqual(client.post("/api/model3d/flip", json={"key": "nope"}).status_code, 404)


if __name__ == "__main__":
    unittest.main()
