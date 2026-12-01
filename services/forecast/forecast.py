from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from statistics import mean, pstdev

MODEL_VERSION = "forecast-2.0"

MIN_TRAIN = 3           # months of history before the first backtest point
MIN_BACKTEST = 3        # backtest points needed before trusting the selection
HISTORY_POINTS = 12     # months kept for the trend chart
STALE_MONTHS = 24       # drop series with no demand for this long
SES_ALPHA = 0.3
CROSTON_ALPHA = 0.1

ADI_CUTOFF = 1.32
CV2_CUTOFF = 0.49

METHOD_ORDER = ("naive", "wma3", "ses", "sba", "croston")

def _month_start(d: date) -> date:
    return date(d.year, d.month, 1)

def _next_month(d: date) -> date:
    return date(d.year + (d.month == 12), 1 if d.month == 12 else d.month + 1, 1)

def _prev_month(d: date) -> date:
    return date(d.year - (d.month == 1), 12 if d.month == 1 else d.month - 1, 1)

def _months_between(a: date, b: date) -> int:
    return (b.year - a.year) * 12 + (b.month - a.month)

@dataclass
class ForecastRow:
    project_id: str
    part_id: str
    project_no: str | None
    project_name: str | None
    boiler_code: str | None
    part_number: str | None
    part_name: str | None
    period_month: str
    predicted_qty: float
    lower_qty: float
    upper_qty: float
    method: str
    history_months: int
    history: list
    demand_pattern: str
    adi: float | None
    cv2: float | None
    backtest_mae: float | None
    naive_mae: float | None
    backtest_points: int
    candidate_scores: dict = field(default_factory=dict)
    generated_at: str = ""

def f_naive(y: list[float]) -> float:
    return y[-1]

def f_wma3(y: list[float]) -> float:
    tail = y[-3:]
    weights = [1, 2, 3][-len(tail):]
    return sum(v * w for v, w in zip(tail, weights)) / sum(weights)

def f_ses(y: list[float], alpha: float = SES_ALPHA) -> float:
    level = y[0]
    for v in y[1:]:
        level = alpha * v + (1 - alpha) * level
    return level

def _croston_core(y: list[float], alpha: float) -> float:
    size = None
    interval = None
    gap = 1
    for v in y:
        if v > 0:
            if size is None:
                size, interval = v, float(gap)
            else:
                size = alpha * v + (1 - alpha) * size
                interval = alpha * gap + (1 - alpha) * interval
            gap = 1
        else:
            gap += 1
    if size is None or not interval:
        return 0.0
    return size / interval

def f_croston(y: list[float], alpha: float = CROSTON_ALPHA) -> float:
    return _croston_core(y, alpha)

def f_sba(y: list[float], alpha: float = CROSTON_ALPHA) -> float:
    return _croston_core(y, alpha) * (1 - alpha / 2)

METHODS = {
    "naive": f_naive,
    "wma3": f_wma3,
    "ses": f_ses,
    "croston": f_croston,
    "sba": f_sba,
}

def classify_demand(y: list[float]) -> tuple[str, float | None, float | None]:
    nonzero = [v for v in y if v > 0]
    if len(nonzero) < 2:
        return "new", None, None
    adi = len(y) / len(nonzero)
    m = mean(nonzero)
    cv2 = (pstdev(nonzero) / m) ** 2 if m else 0.0
    if adi < ADI_CUTOFF:
        pattern = "smooth" if cv2 < CV2_CUTOFF else "erratic"
    else:
        pattern = "intermittent" if cv2 < CV2_CUTOFF else "lumpy"
    return pattern, round(adi, 2), round(cv2, 3)

def backtest(y: list[float], method: str) -> list[float]:
    fn = METHODS[method]
    return [y[t] - fn(y[:t]) for t in range(MIN_TRAIN, len(y))]

def _default_method(pattern: str, n: int) -> str:
    if pattern in ("intermittent", "lumpy"):
        return "sba"
    if n >= 3:
        return "wma3"
    return "naive"

def choose_method(y: list[float], pattern: str) -> tuple[str, dict, list[float], list[float]]:
    errors = {m: backtest(y, m) for m in METHOD_ORDER}
    points = len(errors["naive"])
    scores = {
        m: round(sum(abs(e) for e in errs) / len(errs), 3) for m, errs in errors.items() if errs
    }

    if points < MIN_BACKTEST:
        method = _default_method(pattern, len(y))
    else:
        method = min(METHOD_ORDER, key=lambda m: (scores[m], METHOD_ORDER.index(m)))
    return method, scores, errors.get(method, []), errors.get("naive", [])

def build_project_resolver(customer_projects, projects, boiler_projects, part_boiler):
    order = {p["id"]: (p.get("sort_order") or 0, p.get("project_no") or "") for p in projects}

    by_user: dict = defaultdict(list)
    for row in customer_projects:
        uid, pid = row.get("user_id"), row.get("project_id")
        if uid and pid:
            by_user[uid].append(pid)

    by_boiler: dict = defaultdict(set)
    for row in boiler_projects:
        bid, pid = row.get("boiler_id"), row.get("project_id")
        if bid and pid:
            by_boiler[bid].add(pid)

    def pick(candidates: list[str]) -> str | None:
        if not candidates:
            return None
        return sorted(candidates, key=lambda pid: order.get(pid, (9999, "")))[0]

    def resolve(user_id: str | None, part_id: str | None) -> str | None:
        if not user_id:
            return None
        held = by_user.get(user_id) or []
        if not held:
            return None
        boiler_id = part_boiler.get(part_id)
        if boiler_id:
            overlap = [pid for pid in held if pid in by_boiler.get(boiler_id, ())]
            if overlap:
                return pick(overlap)
        return pick(held)

    return resolve

def part_lookup(parts, components, boilers):
    boiler_by_id = {b["id"]: b for b in boilers}
    component_boiler = {c["id"]: c.get("boiler_id") for c in components}

    part_boiler: dict = {}
    part_meta: dict = {}
    for p in parts:
        boiler_id = component_boiler.get(p.get("component_id"))
        part_boiler[p["id"]] = boiler_id
        part_meta[p["id"]] = {
            "part_number": p.get("part_number"),
            "name": p.get("name"),
            "boiler_id": boiler_id,
            "boiler_code": (boiler_by_id.get(boiler_id) or {}).get("code"),
        }
    return part_boiler, part_meta

def _parse_month(value) -> date | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return _month_start(dt.date())

def build_monthly_series(quotes, items, resolve, part_meta):
    q_meta = {}
    for q in quotes:
        month = _parse_month(q.get("created_at"))
        if month:
            q_meta[q["id"]] = (q.get("user_id"), month)

    series: dict = defaultdict(lambda: defaultdict(float))
    labels: dict = {}

    for it in items:
        part_id = it.get("part_id")
        if not part_id:
            continue
        meta = q_meta.get(it.get("quote_id"))
        if not meta:
            continue
        user_id, month = meta
        qty = float(it.get("quantity") or 0)
        if qty <= 0:
            continue

        project_id = resolve(user_id, part_id)
        if not project_id:
            continue

        key = (project_id, part_id)
        series[key][month] += qty

        info = part_meta.get(part_id, {})
        labels[key] = (
            info.get("boiler_code"),
            info.get("part_number") or it.get("part_number"),
            info.get("name") or it.get("part_name"),
        )

    return series, labels

def dense_series(by_month: dict, last_month: date) -> list[tuple[date, float]]:
    months = sorted(m for m in by_month if m <= last_month)
    if not months:
        return []
    out: list[tuple[date, float]] = []
    cursor = months[0]
    while cursor <= last_month:
        out.append((cursor, round(by_month.get(cursor, 0.0), 2)))
        cursor = _next_month(cursor)
    return out

def compute_forecasts(
    quotes,
    items,
    projects,
    customer_projects,
    boiler_projects,
    parts,
    components,
    boilers,
    as_of: date | None = None,
):
    as_of = as_of or datetime.now(timezone.utc).date()
    current_month = _month_start(as_of)
    last_complete = _prev_month(current_month)
    target = _next_month(current_month).isoformat()
    generated_at = datetime.now(timezone.utc).isoformat()

    part_boiler, part_meta = part_lookup(parts, components, boilers)
    project_by_id = {p["id"]: p for p in projects}
    resolve = build_project_resolver(customer_projects, projects, boiler_projects, part_boiler)
    series, labels = build_monthly_series(quotes, items, resolve, part_meta)

    rows: list[ForecastRow] = []
    abs_err_model = 0.0
    abs_err_naive = 0.0
    points_total = 0
    beat_naive = 0
    scored_series = 0
    stale = 0

    for key, by_month in series.items():
        dense = dense_series(by_month, last_complete)
        if not dense:
            continue
        y = [v for _, v in dense]

        last_demand = max((m for m, v in dense if v > 0), default=None)
        if last_demand is None or _months_between(last_demand, last_complete) >= STALE_MONTHS:
            stale += 1
            continue

        pattern, adi, cv2 = classify_demand(y)
        method, scores, errs, naive_errs = choose_method(y, pattern)
        predicted = max(0.0, METHODS[method](y))

        if len(errs) >= MIN_BACKTEST:
            spread = pstdev(errs)
        else:
            spread = pstdev(y) if len(y) > 1 else 0.0

        mae = scores.get(method)
        naive_mae = scores.get("naive")
        if errs:
            scored_series += 1
            abs_err_model += sum(abs(e) for e in errs)
            abs_err_naive += sum(abs(e) for e in naive_errs)
            points_total += len(errs)
            if mae is not None and naive_mae is not None and mae <= naive_mae:
                beat_naive += 1

        project_id, part_id = key
        boiler_code, part_number, part_name = labels.get(key, (None, None, None))
        project = project_by_id.get(project_id, {})

        rows.append(
            ForecastRow(
                project_id=project_id,
                part_id=part_id,
                project_no=project.get("project_no"),
                project_name=project.get("name"),
                boiler_code=boiler_code,
                part_number=part_number,
                part_name=part_name,
                period_month=target,
                predicted_qty=round(predicted, 2),
                lower_qty=round(max(0.0, predicted - spread), 2),
                upper_qty=round(predicted + spread, 2),
                method=method,
                history_months=len(y),
                history=[{"month": m.isoformat(), "qty": v} for m, v in dense[-HISTORY_POINTS:]],
                demand_pattern=pattern,
                adi=adi,
                cv2=cv2,
                backtest_mae=mae,
                naive_mae=naive_mae,
                backtest_points=len(errs),
                candidate_scores=scores,
                generated_at=generated_at,
            )
        )

    pattern_counts: dict = defaultdict(int)
    method_counts: dict = defaultdict(int)
    for r in rows:
        pattern_counts[r.demand_pattern] += 1
        method_counts[r.method] += 1

    model_mae = abs_err_model / points_total if points_total else None
    naive_mae = abs_err_naive / points_total if points_total else None
    summary = {
        "series": len(rows),
        "stale_series_skipped": stale,
        "scored_series": scored_series,
        "backtest_points": points_total,
        "mae": round(model_mae, 3) if model_mae is not None else None,
        "naive_mae": round(naive_mae, 3) if naive_mae is not None else None,
        "improvement_pct": (
            round(100 * (1 - model_mae / naive_mae), 1)
            if model_mae is not None and naive_mae
            else None
        ),
        "beat_naive_share": round(beat_naive / scored_series, 3) if scored_series else None,
        "patterns": dict(pattern_counts),
        "methods": dict(method_counts),
        "period_month": target,
        "history_through": last_complete.isoformat(),
    }
    return rows, summary