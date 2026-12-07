"""Single-file Beta/Bernoulli calibration experiment on synthetic NFL-style inputs."""

from __future__ import annotations

import argparse
import itertools
import json
import math
import random
from bisect import bisect_right
from dataclasses import dataclass
from typing import NamedTuple

SEED = 42
FEATURES = ("confidence", "flow", "pressure", "momentum")
FEATURE_WEIGHTS = {"confidence": 0.35, "flow": 0.25, "pressure": 0.20, "momentum": 0.20}
BUCKET_COUNT = 10


@dataclass(frozen=True)
class LatentState:
    confidence: float
    flow: float
    pressure: float
    momentum: float

    def __post_init__(self) -> None:
        for field in FEATURES:
            value = getattr(self, field)
            if type(value) not in (float, int) or not 0 <= value <= 1:
                raise ValueError(f"{field} must be in [0, 1]")

    def bucket(self) -> tuple[bool, ...]:
        return tuple(getattr(self, feature) >= 0.5 for feature in FEATURES)


def sigmoid(score: float) -> float:
    return 1 / (1 + math.exp(-score))


class Sample(NamedTuple):
    state: LatentState
    outcome: int


def generate_dataset(size: int = 1000, seed: int = SEED, regime: str = "signal") -> list[Sample]:
    if type(size) is not int or not 1 <= size <= 100_000:
        raise ValueError("size must be an integer between 1 and 100,000")
    if regime not in ("signal", "null"):
        raise ValueError("regime must be signal or null")
    rng = random.Random(seed)
    rows = []
    for _ in range(size):
        state = LatentState(*(rng.random() for _ in FEATURES))
        c, f, p, m = (getattr(state, name) for name in FEATURES)
        probability = sigmoid(0.40*c + 0.30*f - 0.30*p + 0.20*m) if regime == "signal" else 0.55
        rows.append(Sample(state, int(rng.random() < probability)))
    return rows


make_dataset = generate_dataset


@dataclass(init=False)
class BetaCalibrator:
    """Conjugate Beta(1, 1) prior for a Bernoulli win probability."""

    alpha: int
    beta: int

    def __init__(self) -> None:
        self.alpha = self.beta = 1

    def probability(self) -> float:
        return self.alpha / (self.alpha + self.beta)

    def update(self, outcome: int) -> None:
        if type(outcome) is not int or outcome not in (0, 1):
            raise ValueError("outcome must be the integer 0 or 1")
        self.alpha += outcome
        self.beta += 1 - outcome

    def summary(self) -> dict[str, int | float]:
        return {"alpha": self.alpha, "beta": self.beta, "mean": self.probability()}


class FeatureBayes:
    """A Beta posterior for the probability of a win in each feature bucket."""

    def __init__(self) -> None:
        self.buckets = [BetaCalibrator() for _ in range(BUCKET_COUNT)]

    @staticmethod
    def bucket(value: float) -> int:
        if type(value) not in (int, float) or not 0 <= value <= 1:
            raise ValueError("feature value must be in [0, 1]")
        return min(BUCKET_COUNT - 1, int(value * BUCKET_COUNT))

    def observe(self, value: float, outcome: int) -> None:
        self.buckets[self.bucket(value)].update(outcome)

    def probability(self, value: float) -> float:
        return self.buckets[self.bucket(value)].probability()


class FeatureBetaPool:
    """A fixed-weight pool of marginal Beta posterior predictive probabilities."""

    def __init__(self) -> None:
        self.features = {feature: FeatureBayes() for feature in FEATURES}

    def predict(self, state: LatentState) -> float:
        # Every posterior already estimates P(win), including the pressure posterior.
        return math.fsum(FEATURE_WEIGHTS[name] * model.probability(getattr(state, name))
                         for name, model in self.features.items())

    def update(self, state: LatentState, outcome: int) -> None:
        for name, model in self.features.items():
            model.observe(getattr(state, name), outcome)


class HeuristicBlend:
    """Requested fixed 70/30 blend. Only its global win-rate component is Bayesian."""

    def __init__(self) -> None:
        self.calibrator = BetaCalibrator()

    def predict(self, state: LatentState) -> float:
        score = 0.35*state.confidence + 0.25*state.flow - 0.20*state.pressure + 0.25*state.momentum
        return 0.70 * sigmoid(score) + 0.30 * self.calibrator.probability()

    def update(self, outcome: int) -> None:
        self.calibrator.update(outcome)


class ConditionalRealityModel:
    """Independent Beta posteriors for sixteen predeclared joint feature buckets."""

    def __init__(self) -> None:
        self.buckets = {key: BetaCalibrator() for key in itertools.product((False, True), repeat=len(FEATURES))}

    def predict(self, state: LatentState) -> float:
        return self.buckets[state.bucket()].probability()

    def update(self, state: LatentState, outcome: int) -> None:
        self.buckets[state.bucket()].update(outcome)


class RealityModel:
    """Categorical Naive Bayes: Bernoulli class prior and smoothed feature likelihoods."""

    def __init__(self) -> None:
        self.class_prior = BetaCalibrator()
        self.counts = {name: [[0] * BUCKET_COUNT for _ in range(2)] for name in FEATURES}

    def _buckets(self, state: LatentState) -> list[tuple[str, int]]:
        return [(name, FeatureBayes.bucket(getattr(state, name))) for name in FEATURES]

    def predict(self, state: LatentState) -> float:
        log_odds = math.log(self.class_prior.alpha) - math.log(self.class_prior.beta)
        for name, bucket in self._buckets(state):
            losses, wins = self.counts[name]
            log_odds += (
                math.log(wins[bucket] + 1) - math.log(self.class_prior.alpha - 1 + BUCKET_COUNT)
                - math.log(losses[bucket] + 1) + math.log(self.class_prior.beta - 1 + BUCKET_COUNT)
            )
        return sigmoid(log_odds)

    def update(self, state: LatentState, outcome: int) -> None:
        buckets = self._buckets(state)
        self.class_prior.update(outcome)
        for name, bucket in buckets:
            self.counts[name][outcome][bucket] += 1


def _validate_forecasts(predictions: list[float], outcomes: list[int]) -> None:
    if not outcomes or len(predictions) != len(outcomes):
        raise ValueError("matching nonempty predictions and outcomes are required")
    for p, y in zip(predictions, outcomes):
        if type(p) not in (int, float) or not 0 <= p <= 1 or type(y) is not int or y not in (0, 1):
            raise ValueError("expected a probability and binary outcome")


def reliability_bins(predictions: list[float], outcomes: list[int], bins: int = 10) -> list[dict]:
    _validate_forecasts(predictions, outcomes)
    if type(bins) is not int or not 1 <= bins <= 100:
        raise ValueError("bins must be an integer between 1 and 100")
    groups: list[list[tuple[float, int]]] = [[] for _ in range(bins)]
    edges = [index / bins for index in range(1, bins)]
    for probability, outcome in zip(predictions, outcomes):
        groups[bisect_right(edges, probability)].append((probability, outcome))
    return [
        {"lower": index/bins, "upper": (index + 1)/bins,
         "predicted": math.fsum(p for p, _ in group)/len(group),
         "actual": sum(y for _, y in group)/len(group), "count": len(group)}
        for index, group in enumerate(groups) if group
    ]


def _ece(calibration: list[dict], count: int) -> float:
    return math.fsum(bucket["count"] * abs(bucket["predicted"] - bucket["actual"]) for bucket in calibration) / count


def expected_calibration_error(predictions: list[float], outcomes: list[int], bins: int = 10) -> float:
    return _ece(reliability_bins(predictions, outcomes, bins), len(predictions))


def log_loss(predictions: list[float], outcomes: list[int]) -> float:
    _validate_forecasts(predictions, outcomes)
    terms = []
    for p, y in zip(predictions, outcomes):
        clipped = max(1e-15, min(1.0 - 1e-15, p))
        terms.append(-math.log(clipped if y else 1.0 - clipped))
    return math.fsum(terms) / len(outcomes)


def roc_auc(predictions: list[float], outcomes: list[int]) -> float | None:
    """Rank-based binary ROC-AUC, giving tied scores half credit."""
    _validate_forecasts(predictions, outcomes)
    positives = sum(outcomes)
    negatives = len(outcomes) - positives
    if not positives or not negatives:
        return None
    ranked = sorted(zip(predictions, outcomes))
    credit = 0.0
    prior_negatives = 0
    for _, group in itertools.groupby(ranked, key=lambda row: row[0]):
        labels = [label for _, label in group]
        group_positives = sum(labels)
        group_negatives = len(labels) - group_positives
        credit += group_positives * (prior_negatives + 0.5 * group_negatives)
        prior_negatives += group_negatives
    return credit / (positives * negatives)


def brier_decomposition(predictions: list[float], outcomes: list[int]) -> dict:
    """Exact Murphy decomposition using distinct forecast values, not ECE bins."""
    _validate_forecasts(predictions, outcomes)
    grouped: dict[float, list[int]] = {}
    for probability, outcome in zip(predictions, outcomes):
        totals = grouped.setdefault(probability, [0, 0])
        totals[0] += 1
        totals[1] += outcome
    n = len(outcomes)
    base_rate = sum(outcomes) / n
    reliability = math.fsum(count * (p - wins/count)**2 for p, (count, wins) in grouped.items()) / n
    resolution = math.fsum(count * (wins/count - base_rate)**2 for count, wins in grouped.values()) / n
    uncertainty = base_rate * (1 - base_rate)
    return {"reliability": reliability, "resolution": resolution, "uncertainty": uncertainty,
            "forecastGroups": len(grouped), "reconstructedBrier": reliability - resolution + uncertainty}


def metrics(predictions: list[float], outcomes: list[int]) -> dict:
    calibration = reliability_bins(predictions, outcomes)
    n = len(outcomes)
    brier = math.fsum((p-y)**2 for p, y in zip(predictions, outcomes)) / n
    correct = sum((p >= 0.5) == y for p, y in zip(predictions, outcomes))
    return {"brier": brier, "logLoss": log_loss(predictions, outcomes), "rocAuc": roc_auc(predictions, outcomes),
            "accuracy": correct/n, "brierDecomposition": brier_decomposition(predictions, outcomes),
            "calibrationError": _ece(calibration, n), "reliabilityBins": calibration}


def evaluate(rows: list[tuple[LatentState, int]] | None = None) -> dict:
    if rows is None:
        rows = make_dataset()
    if len(rows) < 5:
        raise ValueError("evaluation requires at least five rows")
    cutoff = len(rows) * 4 // 5
    train, test = rows[:cutoff], rows[cutoff:]
    model, pool, blend, conditional = RealityModel(), FeatureBetaPool(), HeuristicBlend(), ConditionalRealityModel()
    for state, outcome in train:
        model.update(state, outcome)
        pool.update(state, outcome)
        blend.update(outcome)
        conditional.update(state, outcome)
    predictions = {
        "naiveBayes": [model.predict(state) for state, _ in test],
        "featureBetaPool": [pool.predict(state) for state, _ in test],
        "conditionalBeta": [conditional.predict(state) for state, _ in test],
        "heuristicBlend": [blend.predict(state) for state, _ in test],
        "globalBeta": [blend.calibrator.probability()] * len(test),
        "constantHalf": [0.50] * len(test),
        "syntheticConstant55": [0.55] * len(test),
    }
    outcomes = [outcome for _, outcome in test]
    scores = {name: metrics(forecasts, outcomes) for name, forecasts in predictions.items()}
    candidate = scores["naiveBayes"]
    return {
        "trainingCount": len(train), "testCount": len(test),
        "models": scores,
        "diagnosticChecks": {
            "beatsConstantHalfBrier": candidate["brier"] < scores["constantHalf"]["brier"],
            "beatsSynthetic55Brier": candidate["brier"] < scores["syntheticConstant55"]["brier"],
            "meetsSynthetic55Brier": candidate["brier"] <= scores["syntheticConstant55"]["brier"],
            "meetsSynthetic55Accuracy": candidate["accuracy"] >= scores["syntheticConstant55"]["accuracy"],
            "beatsGlobalBetaInBothLosses": all(candidate[key] < scores["globalBeta"][key] for key in ("brier", "logLoss")),
            "calibrationErrorBelow005": candidate["calibrationError"] < 0.05,
            "calibrationErrorBelow010": candidate["calibrationError"] < 0.10,
        },
        "globalPosterior": model.class_prior.summary(),
        "featureLikelihoodCounts": model.counts,
        "bucketPosteriors": {"".join(str(int(value)) for value in key): model.summary()
                             for key, model in conditional.buckets.items()},
        "featurePosteriors": {name: [bucket.summary() for bucket in feature.buckets]
                              for name, feature in pool.features.items()},
        "productionWeights": dict.fromkeys(FEATURES, 0.0),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples", type=int, default=1000)
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--regime", choices=("signal", "null", "both"), default="both")
    args = parser.parse_args()
    regimes = ("signal", "null") if args.regime == "both" else (args.regime,)
    try:
        result = {regime: evaluate(make_dataset(args.samples, args.seed, regime)) for regime in regimes}
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps({
        "experiment": "MAX-SIM synthetic categorical Naive Bayes calibration",
        "seed": args.seed,
        "bucketFeatureOrder": FEATURES,
        "featureBucketCount": BUCKET_COUNT,
        "featurePoolingWeights": FEATURE_WEIGHTS,
        "regimes": result,
        "limitations": "Synthetic data only. The 55% constant is not a market forecast. Naive Bayes assumes the features are independent given the outcome; violations can overstate certainty. Fixed pooling and the legacy 70/30 blend are heuristic comparators. No NFL games, ROI or CLV were evaluated.",
    }, indent=2, allow_nan=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
