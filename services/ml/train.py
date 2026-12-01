from __future__ import annotations

from collections import Counter

from dataset import load_catalogue, load_examples, time_split
from model import MODEL_VERSION, CatalogueMatcher, build_pipeline, confusions, score, top_k
from registry import artifact_path, promote, save_artifact, utc_now

MODEL_KEY = "part_classifier"

MIN_LABELS = 30
MIN_CLASSES = 2
MIN_TRAIN_CLASSES = 2
TEST_FRACTION = 0.2
MIN_TEST = 6
MIN_BASELINE_ROWS = 10
MARGIN = 0.02

PARAMS = {
    "min_labels": MIN_LABELS,
    "min_classes": MIN_CLASSES,
    "test_fraction": TEST_FRACTION,
    "min_test": MIN_TEST,
    "min_baseline_rows": MIN_BASELINE_ROWS,
    "margin": MARGIN,
    "features": "tfidf word(1-2) + char_wb(2-5)",
    "classifier": "logistic regression, class_weight=balanced, C=4",
}

def _start(sb, triggered_by: str) -> str:
    res = (
        sb.table("ml_model_runs")
        .insert(
            {
                "model_key": MODEL_KEY,
                "model_version": MODEL_VERSION,
                "status": "running",
                "triggered_by": triggered_by,
                "params": PARAMS,
            }
        )
        .execute()
    )
    return res.data[0]["id"]

def _finish(sb, run_id: str, **fields) -> None:
    fields.setdefault("finished_at", utc_now())
    sb.table("ml_model_runs").update(fields).eq("id", run_id).execute()

def readiness(examples) -> dict:
    counts = Counter(e.label for e in examples)
    return {
        "labels": len(examples),
        "classes": len(counts),
        "classes_with_5_plus": sum(1 for n in counts.values() if n >= 5),
        "from_chat": sum(1 for e in examples if e.source == "chat"),
        "from_enquiries": sum(1 for e in examples if e.source == "enquiry"),
        "largest_class_share": round(max(counts.values()) / len(examples), 3) if examples else None,
    }

def train_part_classifier(sb, triggered_by: str = "manual") -> dict:
    run_id = _start(sb, triggered_by)
    try:
        return _train(sb, run_id)
    except Exception as exc:
        _finish(sb, run_id, status="failed", error=f"{type(exc).__name__}: {exc}"[:2000])
        raise

def _train(sb, run_id: str) -> dict:
    examples = load_examples(sb)
    ready = readiness(examples)

    if ready["labels"] < MIN_LABELS or ready["classes"] < MIN_CLASSES:
        note = (
            f"Needs at least {MIN_LABELS} verified labels across {MIN_CLASSES}+ parts; "
            f"have {ready['labels']} across {ready['classes']}."
        )
        _finish(sb, run_id, status="insufficient_data", metrics={"readiness": ready}, notes=note)
        return {"run_id": run_id, "status": "insufficient_data", "promoted": False, "notes": note}

    train, test = time_split(examples, TEST_FRACTION, MIN_TEST)
    train_classes = {e.label for e in train}
    if len(train_classes) < MIN_TRAIN_CLASSES:
        note = "The older (training) part of the data covers only one part, so nothing can be learned yet."
        _finish(sb, run_id, status="insufficient_data", metrics={"readiness": ready}, notes=note)
        return {"run_id": run_id, "status": "insufficient_data", "promoted": False, "notes": note}

    pipe = build_pipeline()
    pipe.fit([e.text for e in train], [e.label for e in train])

    y_true = [e.label for e in test]
    ranked = top_k(pipe, [e.text for e in test], k=3)
    model_scores = score(y_true, ranked)
    model_top1 = [r[0][0] for r in ranked]

    catalogue = load_catalogue(sb)
    matcher = CatalogueMatcher.fit(catalogue)
    cat_pred = matcher.predict([e.text for e in test])
    cat_acc = sum(t == p for t, p in zip(y_true, cat_pred)) / len(test)

    chat_idx = [i for i, e in enumerate(test) if e.source == "chat" and e.suggested]
    assistant_acc = model_on_chat = None
    if chat_idx:
        assistant_acc = sum(test[i].suggested == y_true[i] for i in chat_idx) / len(chat_idx)
        model_on_chat = sum(model_top1[i] == y_true[i] for i in chat_idx) / len(chat_idx)

    unseen = sum(1 for t in y_true if t not in train_classes)

    reasons: list[str] = []
    if model_scores["accuracy"] < cat_acc + MARGIN:
        reasons.append(
            f"accuracy {model_scores['accuracy']:.0%} does not beat the catalogue-match baseline "
            f"({cat_acc:.0%}) by {MARGIN:.0%}"
        )
    if len(chat_idx) >= MIN_BASELINE_ROWS and model_on_chat is not None and assistant_acc is not None:
        if model_on_chat < assistant_acc + MARGIN:
            reasons.append(
                f"on chat messages it scores {model_on_chat:.0%} vs the assistant's {assistant_acc:.0%}"
            )
    passes = not reasons

    metrics = {
        **model_scores,
        "baseline_catalogue_accuracy": round(cat_acc, 4),
        "baseline_assistant_accuracy": round(assistant_acc, 4) if assistant_acc is not None else None,
        "model_accuracy_on_chat": round(model_on_chat, 4) if model_on_chat is not None else None,
        "chat_test_rows": len(chat_idx),
        "unseen_test_classes": unseen,
        "train_classes": len(train_classes),
        "confusions": confusions(y_true, model_top1),
        "readiness": ready,
        "test_window": {
            "from": test[0].labelled_at.isoformat(),
            "to": test[-1].labelled_at.isoformat(),
        },
    }

    artifact = None
    if passes:
        final = build_pipeline()
        final.fit([e.text for e in examples], [e.label for e in examples])
        names = {c.key: {"part_number": c.part_number, "name": c.name} for c in catalogue}
        bundle = {
            "pipeline": final,
            "classes": names,
            "model_version": MODEL_VERSION,
            "run_id": run_id,
            "trained_at": utc_now(),
            "n_examples": len(examples),
        }
        artifact = artifact_path(MODEL_KEY, run_id)
        size = save_artifact(sb, artifact, bundle)
        metrics["artifact_bytes"] = size

    _finish(
        sb,
        run_id,
        status="succeeded",
        n_train=len(train),
        n_test=len(test),
        n_classes=ready["classes"],
        metrics=metrics,
        artifact_path=artifact,
        notes="Promoted: beats every baseline." if passes else "Not promoted: " + "; ".join(reasons) + ".",
    )
    if passes:
        promote(sb, MODEL_KEY, run_id)

    return {
        "run_id": run_id,
        "status": "succeeded",
        "promoted": passes,
        "metrics": {k: v for k, v in metrics.items() if k != "confusions"},
        "notes": None if passes else reasons,
    }