from __future__ import annotations

import logging
import os
import threading
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Body, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from supabase import Client, create_client

load_dotenv(Path(__file__).with_name(".env"))

from dataset import normalise
from model import MODEL_VERSION, top_k
from registry import PromotedModel
from train import MODEL_KEY, train_part_classifier

logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"))
log = logging.getLogger("ml")

def _required(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(
            f"Missing required environment variable {name}. "
            f"Locally: add it to services/ml/.env. In production: set it in the host dashboard."
        )
    return value

SUPABASE_URL = _required("SUPABASE_URL")
SERVICE_ROLE_KEY = _required("SUPABASE_SERVICE_ROLE_KEY")
ESERVE_KEY = os.environ.get("ESERVE_KEY")

app = FastAPI(title="BME e-Serve ML Service")
live = PromotedModel(MODEL_KEY)
_train_lock = threading.Lock()

def _client() -> Client:
    return create_client(SUPABASE_URL, SERVICE_ROLE_KEY)

def _guard(x_eserve_key: str | None) -> None:
    if ESERVE_KEY and x_eserve_key != ESERVE_KEY:
        raise HTTPException(status_code=401, detail="Unauthorized")

class PredictRequest(BaseModel):
    texts: list[str] = Field(..., min_length=1, max_length=200)
    top_k: int = Field(default=3, ge=1, le=10)

@app.get("/health")
def health():
    run, _bundle = live.run, live.bundle
    return {
        "ok": True,
        "service": "ml",
        "model_version": MODEL_VERSION,
        "promoted_run": run.get("id") if run else None,
        "last_error": live.error,
    }

@app.post("/train/part-classifier")
def train(
    body: dict | None = Body(default=None),
    x_eserve_key: str | None = Header(default=None),
):
    _guard(x_eserve_key)
    if not _train_lock.acquire(blocking=False):
        raise HTTPException(status_code=409, detail="A training run is already in progress")
    try:
        triggered_by = str((body or {}).get("triggered_by") or "cron")[:40]
        result = train_part_classifier(_client(), triggered_by=triggered_by)
        if result.get("promoted"):
            live.invalidate()
        return {"ok": True, **result}
    finally:
        _train_lock.release()

@app.post("/predict/part")
def predict(body: PredictRequest, x_eserve_key: str | None = Header(default=None)):
    _guard(x_eserve_key)
    run, bundle = live.get(_client())
    if not run or not bundle:
        return {"model": None, "predictions": [[] for _ in body.texts]}

    texts = [normalise(t)[:4000] for t in body.texts]
    classes = bundle.get("classes", {})
    ranked = top_k(bundle["pipeline"], texts, k=body.top_k)

    predictions = [
        [
            {
                "class_key": key,
                "part_number": (classes.get(key) or {}).get("part_number"),
                "name": (classes.get(key) or {}).get("name") or key,
                "probability": round(p, 4),
            }
            for key, p in row
        ]
        for row in ranked
    ]
    return {
        "model": {
            "run_id": run["id"],
            "version": bundle.get("model_version"),
            "trained_at": bundle.get("trained_at"),
            "accuracy": (run.get("metrics") or {}).get("accuracy"),
        },
        "predictions": predictions,
    }