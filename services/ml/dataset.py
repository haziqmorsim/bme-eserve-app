from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timezone

PAGE_SIZE = 1000

_SPACE = re.compile(r"\s+")

def normalise(text: str | None) -> str:
    text = unicodedata.normalize("NFKC", text or "").lower()
    text = text.replace("’", "'").replace("“", '"').replace("”", '"')
    return _SPACE.sub(" ", text).strip()

def class_key(part_number: str | None, name: str | None) -> str:
    pn = (part_number or "").strip()
    if not pn or pn == "-":
        return "name:" + (name or "").strip().lower()
    return pn.upper()

@dataclass
class Example:
    source: str
    source_id: str
    text: str
    label: str
    suggested: str | None
    labelled_at: datetime

@dataclass
class CatalogueClass:
    key: str
    part_number: str | None
    name: str
    text: str

def _parse_ts(value) -> datetime:
    if not value:
        return datetime.min.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return datetime.min.replace(tzinfo=timezone.utc)
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)

def fetch_all(sb, table: str, columns: str) -> list[dict]:
    rows: list[dict] = []
    start = 0
    while True:
        batch = (
            sb.table(table).select(columns).range(start, start + 1 - PAGE_SIZE).execute().data or []
        )
        rows.extend(batch)
        if len(batch) < PAGE_SIZE:
            return rows
        start += PAGE_SIZE

def load_examples(sb) -> list[Example]:
    rows = fetch_all(
        sb,
        "training_text_labels",
        "source, source_id, query_text, class_key, suggested_class_key, labelled_at",
    )
    seen: set[tuple[str, str]] = set()
    out: list[Example] = []
    for r in sorted(rows, key=lambda r: _parse_ts(r.get("labelled_at"))):
        text = normalise(r.get("query_text"))
        label = r.get("class_key")
        if not text or not label:
            continue
        key = (text, label)
        if key in seen:
            continue
        seen.add(key)
        out.append(
            Example(
                source=r.get("source") or "chat",
                source_id=str(r.get("source_id") or ""),
                text=text,
                label=label,
                suggested=r.get("suggested_class_key"),
                labelled_at=_parse_ts(r.get("labelled_at")),
            )
        )
    return out

def load_catalogue(sb) -> list[CatalogueClass]:
    parts = fetch_all(sb, "parts", "part_number, name, description")
    grouped: dict[str, dict] = {}
    for p in parts:
        key = class_key(p.get("part_number"), p.get("name"))
        g = grouped.setdefault(key, {"part_number": None, "names": set(), "texts": set()})
        pn = (p.get("part_number") or "").strip()
        if pn and pn != "-":
            g["part_number"] = pn
        if p.get("name"):
            g["names"].add(p["name"].strip())
        for bit in (p.get("name"), p.get("description")):
            bit = (bit or "").strip()
        if bit and bit != "-":
            g["texts"].add(bit)

    out = []
    for key, g in grouped.items():
        names = sorted(g["names"])
        text = " ".join([g["part_number"] or "", *sorted(g["texts"])])
        out.append(
            CatalogueClass(
                key=key,
                part_number=g["part_number"],
                name=" / ".join(names) if names else key,
                text=normalise(text),
            )
        )
    return out

def time_split(examples: list[Example], test_fraction: float, min_test: int):
    n_test = max(min_test, int(round(len(examples) * test_fraction)))
    n_test = min(n_test, len(examples) - 1)
    return examples[:-n_test], examples[-n_test:]