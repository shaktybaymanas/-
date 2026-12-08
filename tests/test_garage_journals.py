from contextlib import closing
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from app import create_app
import maintenance


class GarageJournalTest(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.client = create_app({
            "TESTING": True,
            "DATABASE": Path(folder.name) / "history.sqlite3",
        }).test_client()

    def test_edit_and_archive_keep_checks_linked_to_original_vehicle(self):
        vehicle = {"make": "Mercedes-Benz", "model": "E-Class"}
        diagnosis = self.client.post("/api/diagnose", json={
            **vehicle, "symptoms": "При торможении дрожит руль",
        }).get_json()["record"]
        created = self.client.post("/api/garage", json=vehicle).get_json()["vehicle"]
        garage_path = f"/api/garage/{created['id']}"
        updated = self.client.patch(garage_path, json={**vehicle, "model": "E-Class W212", "name": "Семейная"})
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.get_json()["vehicle"]["name"], "Семейная")
        archive = self.client.patch(garage_path, json={"archived": True})
        self.assertTrue(archive.get_json()["vehicle"]["archived"])
        response = self.client.get("/api/garage").get_json()
        self.assertEqual(response["vehicles"], [])
        self.assertEqual(response["archived"][0]["id"], created["id"])
        linked = self.client.get(f"/api/history?garage_id={created['id']}").get_json()["items"]
        self.assertEqual([item["id"] for item in linked], [diagnosis["id"]])
        self.assertEqual(linked[0]["vehicle"], vehicle)
        self.assertEqual(self.client.post("/api/dtc", json={"garage_id": created["id"], "code": "P0301"}).status_code, 400)
        self.client.patch(garage_path, json={"archived": False})
        self.assertEqual(self.client.get("/api/garage").get_json()["vehicles"][0]["id"], created["id"])

    def test_history_cursor_and_editable_service_outcome(self):
        ids = []
        for _ in range(52):
            record = self.client.post("/api/dtc", json={"code": "P0301"}).get_json()["record"]
            ids.append(record["id"])
        page = self.client.get("/api/history").get_json()
        self.assertEqual([row["id"] for row in page["items"]], list(reversed(ids[2:])))
        tail = self.client.get(f"/api/history?before={page['next_before']}").get_json()
        self.assertEqual([row["id"] for row in tail["items"]], list(reversed(ids[:2])))
        self.assertIsNone(tail["next_before"])

        url = f"/api/history/{ids[-1]}/outcome"
        self.assertEqual(self.client.post(url, json={"cost": "-1"}).status_code, 400)
        saved = self.client.post(url, json={
            "cause": "Катушка", "work": "Заменили катушку", "cost": 18000,
            "symptom_status": "resolved",
        }).get_json()["outcome"]
        self.assertEqual(self.client.get("/api/history").get_json()["items"][0]["outcome"], saved)
        self.client.post(url, json={**saved, "symptom_status": "persists"})
        result = self.client.get("/api/history").get_json()["items"][0]
        self.assertEqual(result["outcome"]["symptom_status"], "persists")
        self.assertEqual(result["input"]["code"], "P0301")

    def test_journal_migrates_existing_work_and_retains_later_entries(self):
        with closing(sqlite3.connect(":memory:")) as connection:
            connection.execute("""
                CREATE TABLE garage_service (garage_id INTEGER, item TEXT, km INTEGER, done_on TEXT)
            """)
            connection.execute("INSERT INTO garage_service VALUES (1, 'oil', 20000, '2023-10-02')")
            maintenance.initialize(connection)
            maintenance.initialize(connection)
            maintenance.update(connection, 1, item="oil", km=30000, done_on="2024-10-02")
            maintenance.update(connection, 2, item="oil", km=42000, done_on="2024-10-02")
            first = maintenance.status(connection, 1)
            second = maintenance.status(connection, 2)
            self.assertEqual([entry["km"] for entry in first["log"]], [30000, 20000])
            self.assertEqual([entry["km"] for entry in second["log"]], [42000])
            self.assertEqual(next(item for item in first["items"] if item["id"] == "oil")["last_km"], 30000)


if __name__ == "__main__":
    unittest.main()
