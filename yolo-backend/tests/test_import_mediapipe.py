"""Copying the MediaPipe system's history into the alert store, and taking it out again."""
import sqlite3

import import_mediapipe as imp
from app import daily
from app.alerts import AlertStore, local_date

T = 1795070000000


def source(path):
    db = sqlite3.connect(path)
    db.executescript("""
        CREATE TABLE employees (id TEXT, name TEXT);
        CREATE TABLE presence_sessions (id TEXT, employee_id TEXT, person_name TEXT, camera_id TEXT,
            camera_label TEXT, started_at INTEGER, ended_at INTEGER);
        CREATE TABLE alert_events (id TEXT, category TEXT, type TEXT, employee_id TEXT, person_name TEXT,
            camera_id TEXT, started_at INTEGER, ended_at INTEGER, metrics TEXT, camera_label TEXT);
        INSERT INTO employees VALUES ('e2', 'คนที่ 2');""")
    db.execute("INSERT INTO presence_sessions VALUES ('p1','e2','คนที่ 2','c1','กล้อง 1',?,?)", (T, T + 60000))
    event = "INSERT INTO alert_events VALUES (?,?,?,?,?,'c1',?,?,?,'กล้อง 1')"
    db.execute(event, ("a1", "posture", "forward_head", "e2", "คนที่ 9", T, T + 5000, '{"neckAngleDeg":31.5}'))
    db.execute(event, ("a2", "fall", "fall_suspected_left_frame", None, "คนที่ 49", T, T, "{}"))
    db.execute(event, ("a3", "other", "something_new", None, "คนที่ 1", T, None, "{}"))
    db.commit()
    db.close()


def test_copy_is_repeatable_and_removable(tmp_path):
    source(tmp_path / "camwell.sqlite")
    root = tmp_path / "alerts"
    store, day = AlertStore(root), local_date(T / 1000)
    own = dict(kind="presence", id="s1-1", session="s1", camera="กล้อง 1", person=1, name=None,
               started_at=T / 1000, last_at=T / 1000 + 9, seconds=9.0, sitting_seconds=9.0)
    store.write(own)

    records, unknown = imp.read(tmp_path / "camwell.sqlite")
    assert unknown == ["something_new"]
    assert imp.copy(records, store) == 3
    assert imp.copy(records, store) == 0

    neck, fall = sorted(store.day(day)["alerts"], key=lambda a: a["id"])
    assert (neck["type"], neck["name"], neck["seconds"], neck["worst"]) == ("neck", "คนที่ 2", 5.0, {"neck": 31.5})
    assert (fall["type"], fall["category"], fall["name"], fall["person"]) == ("fall_vanish", "fall", None, 49)
    assert daily.build(store, day)["totals"]["people"] == 3

    assert imp.remove(root) == 3
    assert store.day(day) == dict(alerts=[], presence=[own])
