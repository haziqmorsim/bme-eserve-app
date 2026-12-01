from __future__ import annotations

import io
import threading
import time
from datetime import datetime, timezone

import joblib

BUCKET = "ml-models"
CHECK_SECONDS = 300

def artifact_path(model_key: str, run_id: str) -> str:
    return f"{model_key}/{run_id}.joblib"

def save_artifact(sb, path: str, bundle: dict) -> int:
    buf = io.BytesIO()
    joblib.dump(bundle, buf, compress=3)
    data = buf.getvalue()
    sb.storage.from_(BUCKET).upload(
        path,
        data,
        file_options={"content-type": "application/octet-stream", "upsert": "true"},
    )
    return len(data)

def load_artifact(sb, path: str) -> dict:
    data = sb.storage.from_(BUCKET).download(path)
    return joblib.load(io.BytesIO(data))

def promote(sb, model_key: str, run_id: str) -> None:
    sb.table("ml_model_runs").update({"promoted": False}).eq("model_key", model_key).eq(
        "promoted", True
    ).execute()
    sb.table("ml_model_runs").update({"promoted": True}).eq("id", run_id).execute()

class PromotedModel:
    def __init__(self, model_key: str):
        self.model_key = model_key
        self.run: dict | None = None
        self.bundle: dict | None = None
        self.checked_at = 0.0
        self.error: str | None = None
        self._lock = threading.Lock()

    def get(self, sb, force: bool = False) -> tuple[dict | None, dict | None]:
        with self._lock:
            if not force and time.time() - self.checked_at < CHECK_SECONDS:
                return self.run, self.bundle
            self.checked_at = time.time()
            try:
                rows = (
                    sb.table("ml_model_runs")
                    .select("id, model_version, artifact_path, finished_at, metrics")
                    .eq("model_key", self.model_key)
                    .eq("promoted", True)
                    .limit(1)
                    .execute()
                    .data
                    or []
                )
                run = rows[0] if rows else None
                if run is None:
                    self.run, self.bundle = None, None
                elif not self.run or self.run.get("id") != run["id"]:
                    self.bundle = load_artifact(sb, run["artifact_path"])
                    self.run = run
                self.error = None
            except Exception as exc:
                self.error = f"{type(exc).__name__}: {exc}"
            return self.run, self.bundle

    def invalidate(self) -> None:
        with self._lock:
            self.checked_at = 0.0

def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()