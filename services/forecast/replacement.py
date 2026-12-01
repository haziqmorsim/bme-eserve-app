from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from db import part_class_key
from forecast import build_project_resolver, part_lookup

MODEL_VERSION = "replacement-2.0"

MIN_INTERVAL_DAYS = 14
MAX_INTERVAL_DAYS = 1825
MIN_SAMPLES_TO_PREDICT = 2

ORDER_STATUSES = {"closed", "approved"}
REPLACEMENT_ACTIONS = {"replaced", "installed"}

@dataclass
class ReplacementRow:
    project_id: str
    project_no: str | None
    project_name: str | None
    boiler_code: str | None
    boiler_id: str | None
    part_id: str
    part_number: str | None
    part_name: str | None
    class_key: str
    source: str
    last_replaced_on: str
    interval_days: int
    interval_p25: int
    interval_p75: int
    next_due_on: str
    due_window_start: str
    due_window_end: str
    interval_samples: int
    asset_events: int
    confidence: str
    generated_at: str

def _parse_date(value) -> date | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).date()
    except ValueError:
        try:
            return date.fromisoformat(str(value)[:10])
        except ValueError:
            return None

def quantile(values: list[float], q: float) -> float:
    ordered = sorted(values)
    if not ordered:
        raise ValueError("quantile of empty list")
    pos = (len(ordered) - 1) * q
    lo = int(pos)
    hi = min(lo + 1, len(ordered) - 1)
    return ordered[lo] + (ordered[hi] - ordered[lo]) * (pos - lo)

def confidence(samples: int, asset_events: int, source: str) -> str:
    if source == "service":
        if samples >= 4 and asset_events >= 2:
            return "high"
        if samples >= 2:
            return "medium"
        return "low"
    if samples >= 6 and asset_events >= 3:
        return "high"
    if samples >= 3 and asset_events >= 2:
        return "medium"
    return "low"

def build_asset_events(quotes, items, service_records, resolve):
    events: dict = defaultdict(set)

    for r in service_records:
        if (r.get("action") or "") not in REPLACEMENT_ACTIONS:
            continue
        on = _parse_date(r.get("serviced_on"))
        if on and r.get("project_id") and r.get("part_id"):
            events[(r["project_id"], r["part_id"])].add(on)

    q_meta = {}
    for q in quotes:
        if (q.get("status") or "").lower() not in ORDER_STATUSES:
            continue
        on = _parse_date(q.get("created_at"))
        if on:
            q_meta[q["id"]] = (q.get("user_id"), on)

    for it in items:
        part_id = it.get("part_id")
        meta = q_meta.get(it.get("quote_id"))
        if not part_id or not meta:
            continue
        user_id, on = meta
        project_id = resolve(user_id, part_id)
        if project_id:
            events[(project_id, part_id)].add(on)

    return {k: sorted(v) for k, v in events.items()}

def pool_order_intervals(events, class_of) -> dict:
    pooled: dict = defaultdict(list)
    for (_project, part_id), dates in events.items():
        cls = class_of.get(part_id)
        if not cls:
            continue
        for earlier, later in zip(dates, dates[1:]):
            gap = (later - earlier).days
            if MIN_INTERVAL_DAYS <= gap <= MAX_INTERVAL_DAYS:
                pooled[cls].append(gap)
    return pooled

def pool_service_intervals(service_intervals, class_of) -> dict:
    pooled: dict = defaultdict(list)
    for r in service_intervals:
        cls = class_of.get(r.get("part_id"))
        days = r.get("interval_days")
        if not cls or days is None:
            continue
        try:
            gap = int(days)
        except (TypeError, ValueError):
            continue
        if MIN_INTERVAL_DAYS <= gap <= MAX_INTERVAL_DAYS:
            pooled[cls].append(gap)
    return pooled

def compute_replacements(
    quotes,
    items,
    projects,
    customer_projects,
    boiler_projects,
    parts,
    components,
    boilers,
    service_records,
    service_intervals,
    as_of: date | None = None,
):
    as_of = as_of or datetime.now(timezone.utc).date()
    generated_at = datetime.now(timezone.utc).isoformat()

    part_boiler, part_meta = part_lookup(parts, components, boilers)
    class_of = {
        pid: part_class_key(meta.get("part_number"), meta.get("name"))
        for pid, meta in part_meta.items()
    }
    resolve = build_project_resolver(customer_projects, projects, boiler_projects, part_boiler)
    project_by_id = {p["id"]: p for p in projects}

    events = build_asset_events(quotes, items, service_records, resolve)
    order_pool = pool_order_intervals(events, class_of)
    service_pool = pool_service_intervals(service_intervals, class_of)

    rows: list[ReplacementRow] = []
    skipped_no_history = 0
    source_counts: dict = defaultdict(int)

    for (project_id, part_id), dates in events.items():
        cls = class_of.get(part_id)
        if not cls:
            continue

        samples = service_pool.get(cls, [])
        source = "service"
        if len(samples) < MIN_SAMPLES_TO_PREDICT:
            samples = order_pool.get(cls, [])
            source = "quote"
        if len(samples) < MIN_SAMPLES_TO_PREDICT:
            skipped_no_history += 1
            continue

        median = int(round(quantile(samples, 0.5)))
        p25 = int(round(quantile(samples, 0.25)))
        p75 = int(round(quantile(samples, 0.75)))
        last = dates[-1]

        meta = part_meta.get(part_id, {})
        project = project_by_id.get(project_id, {})
        source_counts[source] += 1

        rows.append(
            ReplacementRow(
                project_id=project_id,
                project_no=project.get("project_no"),
                project_name=project.get("name"),
                boiler_code=meta.get("boiler_code"),
                boiler_id=meta.get("boiler_id"),
                part_id=part_id,
                part_number=meta.get("part_number"),
                part_name=meta.get("name"),
                class_key=cls,
                source=source,
                last_replaced_on=last.isoformat(),
                interval_days=median,
                interval_p25=p25,
                interval_p75=p75,
                next_due_on=(last + timedelta(days=median)).isoformat(),
                due_window_start=(last + timedelta(days=p25)).isoformat(),
                due_window_end=(last + timedelta(days=p75)).isoformat(),
                interval_samples=len(samples),
                asset_events=len(dates),
                confidence=confidence(len(samples), len(dates), source),
                generated_at=generated_at,
            )
        )

    rows.sort(key=lambda r: r.next_due_on)

    overdue = sum(1 for r in rows if date.fromisoformat(r.next_due_on) < as_of)
    conf_counts: dict = defaultdict(int)
    for r in rows:
        conf_counts[r.confidence] += 1

    summary = {
        "assets_seen": len(events),
        "predictions": len(rows),
        "skipped_no_history": skipped_no_history,
        "classes_with_service_intervals": sum(
            1 for v in service_pool.values() if len(v) >= MIN_SAMPLES_TO_PREDICT
        ),
        "classes_with_order_intervals": sum(
            1 for v in order_pool.values() if len(v) >= MIN_SAMPLES_TO_PREDICT
        ),
        "sources": dict(source_counts),
        "confidence": dict(conf_counts),
        "overdue": overdue,
    }
    return rows, summary