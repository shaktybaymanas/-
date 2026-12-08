"""Service reminders for cars saved in the garage."""

from __future__ import annotations

from datetime import date, datetime
from functools import lru_cache
import json
from pathlib import Path
import sqlite3


DATA_PATH = Path(__file__).resolve().parent / "data" / "service_intervals.json"
SOON_SHARE = 0.15


@lru_cache(maxsize=1)
def intervals() -> dict:
    with DATA_PATH.open(encoding="utf-8") as handle:
        return json.load(handle)


def item_ids() -> set[str]:
    return {item["id"] for item in intervals()["items"]}


def initialize(connection: sqlite3.Connection) -> None:
    connection.execute("""
        CREATE TABLE IF NOT EXISTS garage_mileage (
            garage_id INTEGER PRIMARY KEY REFERENCES garage(id),
            km INTEGER NOT NULL,
            updated TEXT NOT NULL
        )
    """)
    migrate = connection.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'garage_service_log'",
    ).fetchone() is None
    connection.execute("""
        CREATE TABLE IF NOT EXISTS garage_service_log (
            id INTEGER PRIMARY KEY,
            garage_id INTEGER NOT NULL REFERENCES garage(id),
            item TEXT NOT NULL,
            km INTEGER,
            done_on TEXT
        )
    """)
    connection.execute("CREATE INDEX IF NOT EXISTS garage_service_log_lookup ON garage_service_log (garage_id, id)")
    if migrate and connection.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'garage_service'",
    ).fetchone():
        connection.execute("""
            INSERT INTO garage_service_log (garage_id, item, km, done_on)
            SELECT garage_id, item, km, done_on FROM garage_service
        """)


def _months_between(start: date, end: date) -> float:
    return (end.year - start.year) * 12 + (end.month - start.month) + (end.day - start.day) / 30.0


def status(connection: sqlite3.Connection, garage_id: int, today: date | None = None) -> dict:
    today = today or date.today()
    row = connection.execute("SELECT km FROM garage_mileage WHERE garage_id = ?", (garage_id,)).fetchone()
    mileage = row[0] if row else None
    journal = [
        {"item": item, "km": km, "done_on": done_on}
        for item, km, done_on in connection.execute(
            "SELECT item, km, done_on FROM garage_service_log WHERE garage_id = ? "
            "ORDER BY done_on DESC, km DESC, id DESC", (garage_id,),
        )
    ]
    records = {}
    for entry in journal:
        records.setdefault(entry["item"], (entry["km"], entry["done_on"]))
    items = []
    for interval in intervals()["items"]:
        last_km, done_on = records.get(interval["id"], (None, None))
        done_date = date.fromisoformat(done_on) if done_on else None
        km_left = interval["km"] - (mileage - last_km) if mileage is not None and last_km is not None else None
        months_left = interval["months"] - _months_between(done_date, today) if done_date else None
        shares = []
        if km_left is not None:
            shares.append(km_left / interval["km"])
        if months_left is not None:
            shares.append(months_left / interval["months"])
        if not shares:
            state = "unknown"
        elif min(shares) < 0:
            state = "overdue"
        elif min(shares) <= SOON_SHARE:
            state = "soon"
        else:
            state = "ok"
        items.append({
            "id": interval["id"], "ru": interval["ru"], "kk": interval["kk"],
            "interval_km": interval["km"], "interval_months": interval["months"],
            "last_km": last_km, "done_on": done_on, "km_left": km_left,
            "months_left": round(months_left, 1) if months_left is not None else None, "status": state,
        })
    order = {"overdue": 0, "soon": 1, "unknown": 2, "ok": 3}
    items.sort(key=lambda item: order[item["status"]])
    return {"garage_id": garage_id, "mileage_km": mileage, "items": items, "log": journal}


def update(connection: sqlite3.Connection, garage_id: int, *, mileage: int | None = None,
           item: str | None = None, km: int | None = None, done_on: str | None = None) -> None:
    stamp = datetime.now().isoformat(timespec="seconds")
    if mileage is not None:
        connection.execute(
            "INSERT INTO garage_mileage (garage_id, km, updated) VALUES (?, ?, ?) "
            "ON CONFLICT(garage_id) DO UPDATE SET km = excluded.km, updated = excluded.updated",
            (garage_id, mileage, stamp),
        )
    if item is not None:
        connection.execute(
            "INSERT INTO garage_service_log (garage_id, item, km, done_on) VALUES (?, ?, ?, ?)",
            (garage_id, item, km, done_on),
        )
