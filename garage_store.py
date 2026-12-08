"""SQLite storage and history scoping for saved vehicles."""

from contextlib import nullcontext
import json
import sqlite3


def initialize(connection: sqlite3.Connection) -> None:
    owns_transaction = not connection.in_transaction
    with (connection if owns_transaction else nullcontext()):
        if owns_transaction:
            connection.execute("BEGIN IMMEDIATE")
        connection.execute("""
            CREATE TABLE IF NOT EXISTS garage (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL DEFAULT '',
                vehicle_key TEXT NOT NULL,
                vehicle_json TEXT NOT NULL,
                archived INTEGER NOT NULL DEFAULT 0
            )
        """)
        garage_columns = {column[1] for column in connection.execute("PRAGMA table_info(garage)")}
        if "archived" not in garage_columns:
            connection.execute("ALTER TABLE garage ADD COLUMN archived INTEGER NOT NULL DEFAULT 0")
        history_columns = {column[1] for column in connection.execute("PRAGMA table_info(history)")}
        if "garage_id" not in history_columns:
            connection.execute("ALTER TABLE history ADD COLUMN garage_id INTEGER REFERENCES garage(id)")
        if "outcome_json" not in history_columns:
            connection.execute("ALTER TABLE history ADD COLUMN outcome_json TEXT")
        connection.execute("CREATE INDEX IF NOT EXISTS garage_vehicle_lookup ON garage (vehicle_key)")
        connection.execute("CREATE INDEX IF NOT EXISTS history_garage_lookup ON history (garage_id, kind, id)")
        connection.execute("""
            CREATE INDEX IF NOT EXISTS history_unlinked_lookup
            ON history (vehicle_key, id) WHERE garage_id IS NULL
        """)


def _vehicle(row: sqlite3.Row) -> dict:
    profile = {
        "id": row["id"],
        "name": row["name"],
        "vehicle": json.loads(row["vehicle_json"]),
    }
    if row["archived"]:
        profile["archived"] = True
    return profile


def all_vehicles(connection: sqlite3.Connection, *, archived: bool = False) -> list[dict]:
    return [_vehicle(row) for row in connection.execute(
        "SELECT id, name, vehicle_json, archived FROM garage WHERE archived = ? ORDER BY id", (archived,),
    )]


def get_vehicle(connection: sqlite3.Connection, garage_id: int) -> dict | None:
    row = connection.execute(
        "SELECT id, name, vehicle_json, archived FROM garage WHERE id = ?", (garage_id,),
    ).fetchone()
    return _vehicle(row) if row is not None else None


def add_vehicle(connection: sqlite3.Connection, name: str, vehicle_key: str, vehicle: dict) -> dict:
    cursor = connection.execute(
        "INSERT INTO garage (name, vehicle_key, vehicle_json) VALUES (?, ?, ?)",
        (name, vehicle_key, json.dumps(vehicle, ensure_ascii=False, allow_nan=False)),
    )
    return {"id": cursor.lastrowid, "name": name, "vehicle": dict(vehicle)}


def update_vehicle(connection: sqlite3.Connection, garage_id: int, name: str, vehicle_key: str, vehicle: dict) -> dict:
    old_key = connection.execute("SELECT vehicle_key FROM garage WHERE id = ?", (garage_id,)).fetchone()[0]
    if old_key != vehicle_key:
        # Retain a unique legacy match before changing the vehicle descriptor.
        condition, values = history_filter(garage_id, old_key)
        connection.execute(
            "UPDATE history SET garage_id = ? WHERE history.garage_id IS NULL AND " + condition,
            [garage_id, *values],
        )
    connection.execute("UPDATE garage SET name = ?, vehicle_key = ?, vehicle_json = ? WHERE id = ?",
                       (name, vehicle_key, json.dumps(vehicle, ensure_ascii=False, allow_nan=False), garage_id))
    return get_vehicle(connection, garage_id)


def archive_vehicle(connection: sqlite3.Connection, garage_id: int, archived: bool) -> dict:
    connection.execute("UPDATE garage SET archived = ? WHERE id = ?", (archived, garage_id))
    return get_vehicle(connection, garage_id)


def history_filter(garage_id: int, vehicle_key: str) -> tuple[str, list]:
    """Link legacy records only when exactly one saved vehicle has their descriptor."""
    return """
        (history.garage_id = ? OR (
            history.garage_id IS NULL AND history.vehicle_key = ? AND ? = (
                SELECT MIN(garage.id) FROM garage
                WHERE garage.vehicle_key = ?
                HAVING COUNT(*) = 1
            )
        ))
    """, [garage_id, vehicle_key, garage_id, vehicle_key]
