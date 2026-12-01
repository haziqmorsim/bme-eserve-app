from __future__ import annotations

import os
from dataclasses import asdict
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Body, FastAPI, Header, HTTPException
from supabase import Client, create_client

load_dotenv(Path(__file__).with_name(".env"))

import forecast as forecast_model
import replacement as replacement_model
from db import fetch_all, finish_run, now_iso, start_run, upsert_chunks


def _required(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(
            f"Missing required environment variable {name}. "
            f"Locally: add it to services/forecast/.env. "
            f"In production: set it in the host dashboard."
        )
    return value

SUPABASE_URL = _required("SUPABASE_URL")
SERVICE_ROLE_KEY = _required("SUPABASE_SERVICE_ROLE_KEY")
ESERVE_KEY = os.environ.get("ESERVE_KEY")

app = FastAPI(title="BME e-Serve Forecast Service")

def _client() -> Client:
    return create_client(SUPABASE_URL, SERVICE_ROLE_KEY)

def _guard(x_eserve_key: str | None) -> None:
    if ESERVE_KEY and x_eserve_key != ESERVE_KEY:
        raise HTTPException(status_code=401, detail="Unauthorized")

def _trigger(body: dict | None) -> str:
    value = (body or {}).get("triggered_by") or "cron"
    return str(value)[:40]

def _shared_tables(sb: Client) -> dict:
    return {
        "projects": fetch_all(sb, "projects", "id, project_no, name, sort_order"),
        "customer_projects": fetch_all(sb, "customer_projects", "user_id, project_id"),
        "boiler_projects": fetch_all(sb, "boiler_projects", "boiler_id, project_id"),
        "parts": fetch_all(sb, "parts", "id, component_id, part_number, name"),
        "components": fetch_all(sb, "components", "id, boiler_id"),
        "boilers": fetch_all(sb, "boilers", "id, code"),
    }

@app.get("/health")
def health():
    return {
        "ok": True,
        "service": "forecast",
        "versions": {
            "demand_forecast": forecast_model.MODEL_VERSION,
            "replacement_schedule": replacement_model.MODEL_VERSION,
        },
    }

@app.post("/forecasts/run")
def run_forecasts(
    body: dict | None = Body(default=None),
    x_eserve_key: str | None = Header(default=None),
):
    _guard(x_eserve_key)
    sb = _client()
    started = now_iso()
    run_id = start_run(
        sb,
        "demand_forecast",
        forecast_model.MODEL_VERSION,
        _trigger(body),
        {
            "min_train": forecast_model.MIN_TRAIN,
            "min_backtest": forecast_model.MIN_BACKTEST,
            "ses_alpha": forecast_model.SES_ALPHA,
            "croston_alpha": forecast_model.CROSTON_ALPHA,
            "candidates": list(forecast_model.METHOD_ORDER),
        },
    )

    try:
        quotes = fetch_all(sb, "quotes", "id, user_id, created_at, status")
        items = fetch_all(sb, "quote_items", "quote_id, part_id, part_number, part_name, quantity")
        shared = _shared_tables(sb)

        rows, summary = forecast_model.compute_forecasts(quotes, items, **shared)
        payload = [asdict(r) for r in rows]

        written = 0
        if payload:
            written = upsert_chunks(
                sb, "part_demand_forecasts", payload, "project_id,part_id,period_month"
            )
            sb.table("part_demand_forecasts").delete().eq(
                "period_month", summary["period_month"]
            ).lt("generated_at", started).execute()

        finish_run(
            sb,
            run_id,
            status="succeeded" if payload else "insufficient_data",
            n_train=summary["backtest_points"],
            n_classes=summary["series"],
            metrics=summary,
            notes=None if payload else "No order history to forecast from yet.",
        )
        return {"ok": True, "forecasts_written": written, "run_id": run_id, "summary": summary}
    except Exception as exc:
        finish_run(sb, run_id, status="failed", error=f"{type(exc).__name__}: {exc}"[:2000])
        raise

@app.post("/replacements/run")
def run_replacements(
    body: dict | None = Body(default=None),
    x_eserve_key: str | None = Header(default=None),
):
    _guard(x_eserve_key)
    sb = _client()
    started = now_iso()
    run_id = start_run(
        sb,
        "replacement_schedule",
        replacement_model.MODEL_VERSION,
        _trigger(body),
        {
            "min_samples": replacement_model.MIN_SAMPLES_TO_PREDICT,
            "interval_bounds_days": [
                replacement_model.MIN_INTERVAL_DAYS,
                replacement_model.MAX_INTERVAL_DAYS,
            ],
            "order_statuses": sorted(replacement_model.ORDER_STATUSES),
        },
    )

    try:
        quotes = fetch_all(sb, "quotes", "id, user_id, created_at, status")
        items = fetch_all(sb, "quote_items", "quote_id, part_id, part_number, part_name")
        service_records = fetch_all(
            sb, "service_records", "project_id, boiler_id, part_id, serviced_on, action, premature"
        )
        service_intervals = fetch_all(sb, "service_intervals", "part_id, interval_days")
        shared = _shared_tables(sb)

        rows, summary = replacement_model.compute_replacements(
            quotes,
            items,
            service_records=service_records,
            service_intervals=service_intervals,
            **shared,
        )
        payload = [asdict(r) for r in rows]

        written = 0
        if payload:
            written = upsert_chunks(sb, "part_replacement_schedule", payload, "project_id,part_id")
        sb.table("part_replacement_schedule").delete().lt("generated_at", started).execute()

        finish_run(
            sb,
            run_id,
            status="succeeded" if payload else "insufficient_data",
            n_train=len(service_intervals),
            n_classes=summary["predictions"],
            metrics=summary,
            notes=None
            if payload
            else "Needs at least two replacement intervals for a part (service records or repeat orders).",
        )
        return {"ok": True, "replacements_written": written, "run_id": run_id, "summary": summary}
    except Exception as exc:
        finish_run(sb, run_id, status="failed", error=f"{type(exc).__name__}: {exc}"[:2000])
        raise