"""Copy the MediaPipe system's history into the YOLO system, to test its pages with data.

  python import_mediapipe.py            copy alerts and presence (run again to pick up new records)
  python import_mediapipe.py --remove   take the copied records out again (stop the cameras first)

Reads backend/data/camwell.sqlite without changing it. Copied records have session "mediapipe" and ids
starting with "mp-". Faces are not copied: that system keeps no photos, and its face descriptors come
from another model.
"""
import argparse
import json
import re
import sqlite3
import sys
from pathlib import Path

import wellness
from app import config
from app.alerts import AlertStore, local_date

SOURCE = Path(__file__).resolve().parent.parent / "backend" / "data" / "camwell.sqlite"
SESSION = "mediapipe"
TYPES = {"forward_head": "neck", "slouching": "hunch", "leaning": "lean", "too_close": "close",
         "drowsy": "eyes_closed", "frequent_yawning": "yawn", "fall_detected": "fall",
         "fall_suspected_left_frame": "fall_vanish"}
METRICS = {"neckAngleDeg": "neck", "torsoAngleDeg": "torso", "shoulderTiltDeg": "tilt", "relativeSize": "ratio"}


def _number(name):
    digits = re.search(r"\d+", name or "")
    return int(digits.group()) if digits else 0


def _seconds(ms):
    return None if ms is None else round(ms / 1000, 3)


def read(source: Path) -> tuple[list[dict], list[str]]:
    """The records in this system's form, and the alert types it has no match for."""
    db = sqlite3.connect(f"{source.resolve().as_uri()}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    try:
        names = {r["id"]: r["name"] for r in db.execute("SELECT id, name FROM employees")}
        sessions = db.execute("SELECT * FROM presence_sessions ORDER BY started_at").fetchall()
        events = db.execute("SELECT * FROM alert_events ORDER BY started_at").fetchall()
    finally:
        db.close()

    def who(row):
        # an alert keeps the label the person had on screen then; the employee it belongs to is the surer name
        name = names.get(row["employee_id"])
        return dict(session=SESSION, camera=row["camera_label"] or row["camera_id"],
                    person=_number(name or row["person_name"]), name=name)

    records, unknown = [], []
    for r in sessions:
        end = r["ended_at"] or r["started_at"]
        records.append(dict(kind="presence", id=f"mp-{r['id']}", **who(r), started_at=_seconds(r["started_at"]),
                            last_at=_seconds(end), seconds=round((end - r["started_at"]) / 1000, 1),
                            sitting_seconds=0.0))  # not measured there
    for r in events:
        kind = TYPES.get(r["type"])
        if kind is None:
            unknown.append(r["type"])
            continue
        metrics = json.loads(r["metrics"] or "{}")
        records.append(dict(
            kind="alert", id=f"mp-{r['id']}", **who(r), category=wellness.TYPE_CATEGORY[kind], type=kind,
            text=wellness.TYPE_TEXT[kind], started_at=_seconds(r["started_at"]), ended_at=_seconds(r["ended_at"]),
            seconds=None if r["ended_at"] is None else round((r["ended_at"] - r["started_at"]) / 1000, 1),
            worst={METRICS[k]: round(float(v), 3) for k, v in metrics.items()
                   if k in METRICS and isinstance(v, (int, float))}))
    return records, unknown


def copy(records: list[dict], store: AlertStore) -> int:
    """Appends what is new or changed since the last copy."""
    have, written = {}, 0
    for rec in records:
        day = local_date(rec["started_at"])
        if day not in have:
            data = store.day(day)
            have[day] = {r["id"]: r for r in data["alerts"] + data["presence"]}
        if have[day].get(rec["id"]) != rec:
            store.write(rec)
            written += 1
    return written


def remove(root: Path) -> int:
    removed = 0
    for path in sorted(root.glob("*.jsonl")):
        lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
        keep = [line for line in lines if f'"session": "{SESSION}"' not in line]
        if len(keep) == len(lines):
            continue
        removed += len(lines) - len(keep)
        if keep:
            tmp = path.with_suffix(".tmp")
            tmp.write_text("".join(keep), encoding="utf-8")
            tmp.replace(path)
        else:
            path.unlink()
    return removed


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--source", type=Path, default=SOURCE)
    ap.add_argument("--remove", action="store_true")
    args = ap.parse_args()
    if args.remove:
        print(f"removed {remove(config.ALERTS_DIR)} records")
        return
    if not args.source.is_file():
        sys.exit(f"not found: {args.source}")
    records, unknown = read(args.source)
    print(f"read {len(records)} records, wrote {copy(records, AlertStore(config.ALERTS_DIR))} to {config.ALERTS_DIR}")
    if unknown:
        print("skipped alert types:", ", ".join(sorted(set(unknown))))


if __name__ == "__main__":
    main()
