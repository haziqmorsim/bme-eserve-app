from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Callable

PAGE_SIZE = 1000
UPSERT_CHUNK = 500

def fetch_all(sb, table: str, columns: str, apply: Callable | None = None) -> list[dict]:
    rows: list[dict] = []
    start = 0
    while True:
        query = sb.table(table).select(columns).range(start, start + PAGE_SIZE - 1)
        if apply is not None:
            query = apply(query)
        batch = query.execute().data or []
        rows.extend(batch)
        if len(batch) < PAGE_SIZE:
            return rows
        start += PAGE_SIZE

def upsert_chunks(sb, table: str, rows: list[dict], on_conflict: str) -> int:
    for i in range(0, len(rows), UPSERT_CHUNK):
        sb.table(table).upsert(rows[i : i + UPSERT_CHUNK], on_conflict=on_conflict).execute()
    return len(rows)

def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

def part_class_key(part_number: str | None, name: str | None) -> str:
    pn = (part_number or "").strip()
    if not pn or pn == "-":
        return "name:" + (name or "").strip().lower()
    return pn.upper()

def start_run(sb, model_key: str, model_version: str, triggered_by: str, params: dict) -> str | None:
    try:
        res = (
            sb.table("ml_model_runs")
            .insert(
                {
                    "model_key": model_key,
                    "model_version": model_version,
                    "status": "running",
                    "triggered_by": triggered_by,
                    "params": params,
                }
            )
            .execute()
        )
        return (res.data or [{}])[0].get("id")
    except Exception as exc:
        print(f"ml_model_runs insert failed (continuing): {exc}")
        return None

def finish_run(sb, run_id: str | None, **fields: Any) -> None:
    if not run_id:
        return
    fields.setdefault("finished_at", now_iso())
    try:
        sb.table("ml_model_runs").update(fields).eq("id", run_id).execute()
    except Exception as exc:
        print(f"ml_model_runs update failed (continuing): {exc}")