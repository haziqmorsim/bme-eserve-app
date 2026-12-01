from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score
from sklearn.metrics.pairwise import linear_kernel
from sklearn.pipeline import FeatureUnion, Pipeline

MODEL_VERSION = "tfidf-logreg-1.0"

def build_pipeline(c: float = 4.0) -> Pipeline:
    features = FeatureUnion(
        [
            (
                "word",
                TfidfVectorizer(analyzer="word", ngram_range=(1, 2), min_df=1, sublinear_tf=True),
            ),
            (
                "char",
                TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), min_df=1, sublinear_tf=True),
            ),
        ]
    )
    clf = LogisticRegression(C=c, class_weight="balanced", max_iter=3000)
    return Pipeline([("features", features), ("clf", clf)])

def top_k(pipeline: Pipeline, texts: list[str], k: int = 3) -> list[list[tuple[str, float]]]:
    proba = pipeline.predict_proba(texts)
    classes = pipeline.classes_
    out = []
    for row in proba:
        idx = np.argsort(row)[::-1][:k]
        out.append([(str(classes[i]), float(row[i])) for i in idx])
    return out

@dataclass
class CatalogueMatcher:
    keys: list[str]
    vectorizer: TfidfVectorizer
    matrix: object

    @classmethod
    def fit(cls, catalogue) -> "CatalogueMatcher":
        vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True)
        matrix = vec.fit_transform([c.text or c.key for c in catalogue])
        return cls(keys=[c.key for c in catalogue], vectorizer=vec, matrix=matrix)

    def predict(self, texts: list[str]) -> list[str]:
        if not self.keys:
            return [""] * len(texts)
        sims = linear_kernel(self.vectorizer.transform(texts), self.matrix)
        return [self.keys[int(i)] for i in sims.argmax(axis=1)]

def score(y_true: list[str], ranked: list[list[tuple[str, float]]]) -> dict:
    top1 = [r[0][0] if r else "" for r in ranked]
    n = len(y_true)
    acc = sum(t == p for t, p in zip(y_true, top1)) / n if n else 0.0
    top3 = sum(t in [c for c, _ in r[:3]] for t, r in zip(y_true, ranked)) / n if n else 0.0
    labels = sorted(set(y_true))
    macro = f1_score(y_true, top1, labels=labels, average="macro", zero_division=0) if n else 0.0
    return {"accuracy": round(acc, 4), "top3_accuracy": round(top3, 4), "macro_f1": round(float(macro), 4)}

def confusions(y_true: list[str], y_pred: list[str], limit: int = 8) -> list[dict]:
    pairs: dict[tuple[str, str], int] = {}
    for t, p in zip(y_true, y_pred):
        if t != p:
            pairs[(t, p)] = pairs.get((t, p), 0) + 1
    worst = sorted(pairs.items(), key=lambda kv: -kv[1])[:limit]
    return [{"actual": a, "predicted": b, "count": n} for (a, b), n in worst]