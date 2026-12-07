"""Exploratory pregame NFL feature calibration; Python standard library only.

All timestamps and measurements are caller-supplied and unverified. No weights
are installed into a production model or the prediction ledger.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from datetime import datetime, timezone
from typing import Any


COMPARISON_BASELINES = ("market", "elo", "epa", "teamStrength")


def _timestamp(value: Any) -> datetime:
    if not isinstance(value, str) or not value.endswith("Z"):
        raise ValueError("timestamps must be ISO 8601 UTC strings ending in Z")
    try:
        result = datetime.fromisoformat(value[:-1] + "+00:00")
    except ValueError as exc:
        raise ValueError("invalid UTC timestamp") from exc
    return result.astimezone(timezone.utc)


def _number(value: Any, field: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"{field} must be a finite number")
    return float(value)


def _logit(probability: float) -> float:
    return math.log(probability / (1.0 - probability))


def _sigmoid(value: float) -> float:
    return 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, value))))


def fit_logistic(rows: list[dict[str, Any]], penalty: float = 1.0) -> tuple[float, float]:
    """Fit an intercept and feature coefficient with a pre-existing baseline as offset.

    Newton steps minimize penalized log loss. A penalty on both coefficients
    keeps constant-label and constant-feature training sets finite.
    """
    intercept = coefficient = 0.0
    for _ in range(100):
        g0, g1 = penalty * intercept, penalty * coefficient
        h00, h01, h11 = penalty, 0.0, penalty
        for row in rows:
            x = row["value"] - 0.5
            predicted = _sigmoid(_logit(row["baselineProbability"]) + intercept + coefficient * x)
            difference = predicted - row["outcome"]
            variance = predicted * (1.0 - predicted)
            g0 += difference
            g1 += difference * x
            h00 += variance
            h01 += variance * x
            h11 += variance * x * x
        determinant = h00 * h11 - h01 * h01
        step0 = (h11 * g0 - h01 * g1) / determinant
        step1 = (h00 * g1 - h01 * g0) / determinant
        scale = max(1.0, abs(step0) / 2.0, abs(step1) / 2.0)
        intercept -= step0 / scale
        coefficient -= step1 / scale
        if max(abs(step0), abs(step1)) < 1e-8:
            break
    return intercept, coefficient


def _scores(predictions: list[float], outcomes: list[int]) -> dict[str, float | None]:
    if not outcomes:
        return {"brier": None, "logLoss": None}
    p = [max(1e-12, min(1 - 1e-12, v)) for v in predictions]
    return {"brier": sum((a-b)**2 for a, b in zip(predictions, outcomes)) / len(outcomes),
            "logLoss": -sum(y * math.log(a) + (1-y) * math.log(1-a) for a, y in zip(p, outcomes)) / len(outcomes)}


def _lift(model: dict[str, Any], reference: dict[str, Any]) -> dict[str, float | None]:
    """Positive differences mean lower loss for the feature model."""
    return {metric: reference[metric] - model[metric] if model[metric] is not None and reference[metric] is not None else None
            for metric in ("brier", "logLoss")}


def _beats_both(lift: dict[str, Any]) -> bool:
    return all(value is not None and value > 1e-12 for value in lift.values())


def _correlation(xs: list[float], ys: list[int]) -> float | None:
    if not xs:
        return None
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    dx, dy = [x-mx for x in xs], [y-my for y in ys]
    vx, vy = sum(v*v for v in dx), sum(v*v for v in dy)
    if vx <= 1e-12 or vy <= 1e-12:
        return None
    return max(-1.0, min(1.0, sum(a*b for a, b in zip(dx, dy)) / math.sqrt(vx * vy)))


def evaluate(dataset: dict[str, Any], min_train: int = 20, min_test: int = 10) -> dict[str, Any]:
    if not isinstance(dataset, dict):
        raise ValueError("dataset must be an object")
    for field in ("metricId", "metricVersion", "measurementDefinition", "outcomeDefinition", "sourceDescription"):
        if not isinstance(dataset.get(field), str) or not dataset[field].strip() or len(dataset[field]) > 200:
            raise ValueError(f"{field} must be a nonempty description")
    raw = dataset.get("observations")
    if not isinstance(raw, list) or not 1 <= len(raw) <= 10000:
        raise ValueError("provide between 1 and 10,000 observations")
    definitions = dataset.get("comparisonBaselineDefinitions")
    if "comparisonBaselineDefinitions" in dataset and (
        not isinstance(definitions, dict) or set(definitions) != set(COMPARISON_BASELINES)
        or any(not isinstance(value, str) or not value.strip() or len(value) > 200 for value in definitions.values())
    ):
        raise ValueError("describe each comparison baseline: market, elo, epa and teamStrength")
    comparison_ids = COMPARISON_BASELINES if definitions else ()
    rows, ids = [], set()
    for item in raw:
        if not isinstance(item, dict):
            raise ValueError("each observation must be an object")
        game_id, season = item.get("gameId"), item.get("season")
        if not isinstance(game_id, str) or not game_id.strip() or game_id != game_id.strip() or game_id in ids:
            raise ValueError("each gameId must be unique and nonempty")
        if isinstance(season, bool) or not isinstance(season, int) or not 1900 <= season <= 9999:
            raise ValueError("invalid season")
        ids.add(game_id)
        feature = _number(item.get("value"), "value")
        baseline = _number(item.get("baselineProbability"), "baselineProbability")
        outcome = item.get("outcome")
        if not 0 <= feature <= 1 or not 0 < baseline < 1 or isinstance(outcome, bool) or outcome not in (0,1):
            raise ValueError("value must be 0–1, baselineProbability strictly between 0 and 1, outcome 0 or 1")
        recorded, kickoff, observed = (_timestamp(item.get(field)) for field in ("recordedAtUtc", "gameStartUtc", "outcomeObservedAtUtc"))
        if recorded >= kickoff or observed <= kickoff:
            raise ValueError("features and baseline must be recorded before kickoff and outcomes observed after kickoff")
        comparisons: dict[str, float] = {}
        if comparison_ids or "comparisonBaselines" in item:
            supplied = item.get("comparisonBaselines")
            if not comparison_ids or not isinstance(supplied, dict) or set(supplied) != set(comparison_ids):
                raise ValueError("all four defined comparison baselines are required on every observation")
            for baseline_id in comparison_ids:
                entry = supplied[baseline_id]
                if not isinstance(entry, dict):
                    raise ValueError(f"{baseline_id} baseline must be an object")
                probability = _number(entry.get("probability"), f"{baseline_id} probability")
                if not 0 < probability < 1:
                    raise ValueError(f"{baseline_id} probability must be strictly between 0 and 1")
                if _timestamp(entry.get("recordedAtUtc")) > recorded:
                    raise ValueError(f"{baseline_id} forecast must be available by the feature timestamp")
                comparisons[baseline_id] = probability
        rows.append({"gameId": game_id, "season": season, "value": feature, "baselineProbability": baseline,
                     "outcome": int(outcome), "recorded": recorded, "observed": observed, "comparisons": comparisons})
    seasons = sorted({row["season"] for row in rows})
    for season in seasons[1:]:
        earlier = [row for row in rows if row["season"] < season]
        current = [row for row in rows if row["season"] == season]
        if max(row["observed"] for row in earlier) >= min(row["recorded"] for row in current):
            raise ValueError("earlier-season outcomes must be observed before the next test season's earliest forecast")
    folds, all_predictions, all_baseline, all_prior, all_y, all_x = [], [], [], [], [], []
    all_recalibrated: list[float] = []
    all_comparisons: dict[str, list[float]] = {name: [] for name in comparison_ids}
    for season in seasons:
        train = [row for row in rows if row["season"] < season]
        test = [row for row in rows if row["season"] == season]
        fold: dict[str, Any] = {"season": season, "trainingCount": len(train), "testCount": len(test)}
        if len(train) < min_train or len(test) < min_test:
            fold["reason"] = f"Requires at least {min_train} training games and {min_test} test games."
            folds.append(fold)
            continue
        intercept, coefficient = fit_logistic(train)
        ablation_intercept, _ = fit_logistic([dict(row, value=0.5) for row in train])
        prediction = [_sigmoid(_logit(row["baselineProbability"]) + intercept + coefficient * (row["value"] - 0.5)) for row in test]
        baseline = [row["baselineProbability"] for row in test]
        recalibrated = [_sigmoid(_logit(probability) + ablation_intercept) for probability in baseline]
        outcomes = [row["outcome"] for row in test]
        prior = sum(row["outcome"] for row in train) / len(train)
        model_scores = _scores(prediction, outcomes)
        recalibration_scores = _scores(recalibrated, outcomes)
        comparisons = {}
        for name in comparison_ids:
            probabilities = [row["comparisons"][name] for row in test]
            all_comparisons[name].extend(probabilities)
            scores = _scores(probabilities, outcomes)
            comparisons[name] = {"scores": scores, "lift": _lift(model_scores, scores)}
        fold.update({"featureCoefficient": coefficient, "intercept": intercept,
                     "model": model_scores, "baseline": _scores(baseline,outcomes),
                     "interceptOnlyBaseline": recalibration_scores, "featureLift": _lift(model_scores, recalibration_scores),
                     "comparisonBaselines": comparisons,
                     "priorRateBaseline": _scores([prior]*len(test),outcomes), "constantHalfBaseline": _scores([0.5]*len(test),outcomes)})
        folds.append(fold)
        all_predictions.extend(prediction); all_baseline.extend(baseline); all_prior.extend([prior]*len(test))
        all_recalibrated.extend(recalibrated)
        all_y.extend(outcomes); all_x.extend(row["value"] for row in test)
    model, baseline = _scores(all_predictions,all_y), _scores(all_baseline,all_y)
    baseline_brier, model_brier = baseline["brier"], model["brier"]
    skill = 1 - model_brier / baseline_brier if model_brier is not None and baseline_brier is not None and baseline_brier > 1e-12 else None
    bins = []
    for index in range(5):
        matched = [(p,y) for p,y in zip(all_predictions,all_y) if min(4,int(p*5)) == index]
        bins.append({"lower": index/5, "upper": (index+1)/5, "count": len(matched),
                     "meanPrediction": sum(p for p,_ in matched)/len(matched) if matched else None,
                     "observedRate": sum(y for _,y in matched)/len(matched) if matched else None})
    calibration_error = (sum(b["count"] * abs(b["meanPrediction"] - b["observedRate"])
                             for b in bins if b["count"]) / len(all_y)) if all_y else None
    intercept_only = _scores(all_recalibrated, all_y)
    completed_folds = [fold for fold in folds if "model" in fold]
    comparisons = {}
    for name, probabilities in all_comparisons.items():
        scores = _scores(probabilities, all_y)
        comparisons[name] = {"definition": definitions[name], "scores": scores, "lift": _lift(model, scores)}
    signs = {"positive": 0, "negative": 0, "nearZero": 0}
    for fold in completed_folds:
        coefficient = fold["featureCoefficient"]
        signs["positive" if coefficient > 1e-8 else "negative" if coefficient < -1e-8 else "nearZero"] += 1
    return {"metricId": dataset["metricId"], "metricVersion": dataset["metricVersion"],
            "measurementDefinition": dataset["measurementDefinition"], "outcomeDefinition": dataset["outcomeDefinition"],
            "sourceDescription": dataset["sourceDescription"], "testedCount": len(all_y), "folds": folds,
            "model": model, "baseline": baseline, "priorRateBaseline": _scores(all_prior,all_y),
            "constantHalfBaseline": _scores([0.5]*len(all_y),all_y), "brierSkill": skill,
            "correlation": _correlation(all_x,all_y), "calibrationBins": bins, "calibrationError": calibration_error,
            "interceptOnlyBaseline": intercept_only, "featureLift": _lift(model, intercept_only),
            "comparisonBaselines": comparisons,
            "crossSeason": {"tested": len(completed_folds), "coefficientSigns": signs,
                            "featureLiftSeasons": sum(_beats_both(fold["featureLift"]) for fold in completed_folds),
                            "allComparisonsBeatenSeasons": (sum(all(_beats_both(entry["lift"]) for entry in fold["comparisonBaselines"].values())
                                                                 for fold in completed_folds) if comparison_ids else None)},
            "marketPerformance": {"roi": None, "clv": None, "reason": "No audited decisions, prices or settlement data were evaluated."},
            "status": "exploratory" if len(completed_folds) >= 2 else "insufficient_data",
            "predictiveWeight": 0, "limitations": "Caller-supplied measurements and timestamps are unverified. This experiment does not activate a prediction model."}


def demo(include_comparisons: bool = False) -> dict[str, Any]:
    observations = []
    for season in (2022, 2023, 2024):
        for index in range(20):
            day = f"{index+1:02d}"
            outcome = (index + season) % 2
            observations.append({"gameId":f"demo-{season}-{index}", "season":season,
                                 "recordedAtUtc":f"{season}-09-{day}T00:00:00Z", "gameStartUtc":f"{season}-09-{day}T12:00:00Z",
                                 "outcomeObservedAtUtc":f"{season}-09-{day}T16:00:00Z", "value":0.8 if outcome else 0.2,
                                 "baselineProbability":0.5, "outcome":outcome})
    dataset: dict[str, Any] = {"metricId":"flow", "metricVersion":"synthetic-v1", "measurementDefinition":"Artificial feature correlated with outcome",
                              "outcomeDefinition":"Artificial binary outcome", "sourceDescription":"Synthetic demonstration, not NFL games", "observations":observations}
    if include_comparisons:
        dataset["comparisonBaselineDefinitions"] = {name: f"Artificial {name} placeholder, not real NFL forecasts" for name in COMPARISON_BASELINES}
        for row in observations:
            row["comparisonBaselines"] = {
                name: {"probability": probability, "recordedAtUtc": row["recordedAtUtc"]}
                for name, probability in zip(COMPARISON_BASELINES, (0.55, 0.50, 0.60, 0.45))
            }
    return dataset


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--input", help="Path to JSON dataset")
    group.add_argument("--demo", action="store_true", help="Use clearly labeled synthetic data")
    args = parser.parse_args()
    try:
        if args.demo:
            data = demo(include_comparisons=True)
        else:
            with open(args.input, encoding="utf-8") as handle:
                data = json.load(handle)
        print(json.dumps(evaluate(data), indent=2, allow_nan=False))
        return 0
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        print(f"Calibration input error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
