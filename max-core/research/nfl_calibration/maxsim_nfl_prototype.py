"""Single-file synthetic MAX-SIM experiment for online probability calibration."""

from __future__ import annotations

import argparse
import json
import math
import random
from collections.abc import Sequence
from dataclasses import dataclass

FEATURES = ("confidence", "flow", "pressure", "momentum")
LEARNING_RATE = 0.05
MAX_SAMPLES = 100_000


@dataclass(frozen=True)
class LatentState:
    confidence: float
    flow: float
    pressure: float
    momentum: float

    def __post_init__(self) -> None:
        for name in FEATURES:
            value = getattr(self, name)
            if type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= 1:
                raise ValueError(f"{name} must be a finite value in [0, 1]")

    def centered(self) -> tuple[float, ...]:
        return tuple(getattr(self, name) - 0.5 for name in FEATURES)


@dataclass(frozen=True)
class Sample:
    state: LatentState
    outcome: int

    def __post_init__(self) -> None:
        if type(self.outcome) is not int or self.outcome not in (0, 1):
            raise ValueError("outcome must be the integer 0 or 1")


def sigmoid(score: float) -> float:
    return 1 / (1 + math.exp(-max(-35.0, min(35.0, score))))


class OnlineCalibrator:
    """One-pass stochastic gradient descent on binary log loss."""

    def __init__(self, use_features: bool = True) -> None:
        self.use_features = use_features
        self.intercept = 0.0
        self.weights = dict.fromkeys(FEATURES, 0.0)

    def predict(self, state: LatentState) -> float:
        score = self.intercept
        if self.use_features:
            score += sum(self.weights[name] * value for name, value in zip(FEATURES, state.centered()))
        return sigmoid(score)

    def update(self, sample: Sample) -> None:
        residual = sample.outcome - self.predict(sample.state)
        self.intercept += LEARNING_RATE * residual
        if self.use_features:
            for name, value in zip(FEATURES, sample.state.centered()):
                self.weights[name] += LEARNING_RATE * residual * value


def _sample_count(n: int) -> None:
    if type(n) is not int or not 20 <= n <= MAX_SAMPLES:
        raise ValueError(f"samples must be an integer between 20 and {MAX_SAMPLES}")


def generate_dataset(n: int, seed: int, regime: str) -> list[Sample]:
    _sample_count(n)
    if regime not in ("signal", "null"):
        raise ValueError("regime must be signal or null")
    rng = random.Random(seed)
    samples = []
    for _ in range(n):
        state = LatentState(*(rng.random() for _ in FEATURES))
        if regime == "signal":
            c, f, p, m = state.centered()
            probability = sigmoid(math.log(0.55 / 0.45) + 0.4*c + 0.3*f - 0.3*p + 0.2*m)
        else:
            probability = 0.55
        samples.append(Sample(state, int(rng.random() < probability)))
    return samples


def train_test_split(data: Sequence[Sample]) -> tuple[Sequence[Sample], Sequence[Sample]]:
    _sample_count(len(data))
    cutoff = len(data) * 4 // 5
    return data[:cutoff], data[cutoff:]


def score_predictions(predictions: Sequence[float], outcomes: Sequence[int]) -> dict[str, float]:
    if len(predictions) != len(outcomes) or not outcomes:
        raise ValueError("predictions and outcomes must have matching nonzero lengths")
    bins: list[list[tuple[float, int]]] = [[] for _ in range(5)]
    squared_error = negative_log_likelihood = 0.0
    for probability, outcome in zip(predictions, outcomes):
        if not math.isfinite(probability) or not 0 <= probability <= 1 or type(outcome) is not int or outcome not in (0, 1):
            raise ValueError("expected a finite probability and binary outcome")
        squared_error += (probability - outcome) ** 2
        clipped = max(1e-15, min(1 - 1e-15, probability))
        negative_log_likelihood -= math.log(clipped if outcome else 1 - clipped)
        bins[min(4, int(probability * 5))].append((probability, outcome))
    n = len(outcomes)
    return {
        "brier": squared_error / n,
        "logLoss": negative_log_likelihood / n,
        "calibrationError": sum(abs(sum(p - y for p, y in bucket)) for bucket in bins) / n,
        "meanCalibrationGap": abs(sum(predictions) - sum(outcomes)) / n,
    }


def _stability(first: Sequence[float], second: Sequence[float]) -> float | None:
    average_first, average_second = sum(first) / len(first), sum(second) / len(second)
    x, y = [p - average_first for p in first], [p - average_second for p in second]
    scale = math.sqrt(sum(p*p for p in x) * sum(p*p for p in y))
    if scale <= 1e-12:
        return None
    return max(-1.0, min(1.0, sum(a*b for a, b in zip(x, y)) / scale))


def evaluate(dataset: Sequence[Sample]) -> dict:
    training, held_out = train_test_split(dataset)
    model = OnlineCalibrator()
    intercept_only = OnlineCalibrator(use_features=False)
    early_model = OnlineCalibrator()
    for index, sample in enumerate(training):
        model.update(sample)
        intercept_only.update(sample)
        if index < len(training) // 2:
            early_model.update(sample)
    # Predict the entire holdout before reading any of its outcomes. No fitting here.
    predictions = [model.predict(sample.state) for sample in held_out]
    early_predictions = [early_model.predict(sample.state) for sample in held_out]
    comparators = {
        "interceptOnly": [intercept_only.predict(sample.state) for sample in held_out],
        "constantHalf": [0.50] * len(held_out),
        "syntheticConstant55": [0.55] * len(held_out),
    }
    outcomes = [sample.outcome for sample in held_out]
    scores = score_predictions(predictions, outcomes)
    baselines = {name: score_predictions(preds, outcomes) for name, preds in comparators.items()}
    stability = _stability(early_predictions, predictions)
    return {
        "trainingCount": len(training),
        "testCount": len(held_out),
        "model": scores,
        "baselines": baselines,
        "lossReduction": {name: {metric: reference[metric] - scores[metric] for metric in ("brier", "logLoss")}
                          for name, reference in baselines.items()},
        "predictionStability": stability,
        "diagnosticChecks": {
            "beatsSynthetic55InBothLosses": all(scores[m] < baselines["syntheticConstant55"][m] for m in ("brier", "logLoss")),
            "addsValueBeyondInterceptInBothLosses": all(scores[m] < baselines["interceptOnly"][m] for m in ("brier", "logLoss")),
            "calibrationErrorBelow005": scores["calibrationError"] < 0.05,
            "stabilityAbove080": stability > 0.80 if stability is not None else None,
        },
        "experimentalWeights": model.weights,
        "experimentalIntercept": model.intercept,
        "productionWeights": dict.fromkeys(FEATURES, 0.0),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples", type=int, default=1000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--regime", choices=("signal", "null", "both"), default="both")
    args = parser.parse_args()
    try:
        _sample_count(args.samples)
    except ValueError as error:
        parser.error(str(error))
    regimes = ("signal", "null") if args.regime == "both" else (args.regime,)
    print(json.dumps({
        "experiment": "MAX-SIM synthetic online logistic calibration",
        "seed": args.seed,
        "regimes": {regime: evaluate(generate_dataset(args.samples, args.seed, regime)) for regime in regimes},
        "stabilityDefinition": "Pearson correlation on the same held-out forecasts, comparing a fit of the first half of training with a fit of all training.",
        "limitations": "Artificial sequences only. The constant 0.55 is not a market forecast. No NFL snaps, markets, season validation, ROI or CLV were evaluated.",
    }, indent=2, allow_nan=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
