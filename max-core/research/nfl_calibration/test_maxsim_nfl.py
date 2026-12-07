import io
import json
import math
import subprocess
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

from maxsim_nfl import (
    BetaCalibrator, ConditionalRealityModel, FeatureBayes, FeatureBetaPool, HeuristicBlend,
    LatentState, RealityModel, brier_decomposition, evaluate, expected_calibration_error,
    generate_dataset, log_loss, main, make_dataset, metrics, reliability_bins, roc_auc, sigmoid,
)


class BayesianPrototypeTests(unittest.TestCase):
    def test_exact_beta_posterior_for_wins_and_losses(self):
        model = BetaCalibrator()
        self.assertEqual(model.summary(), {"alpha": 1, "beta": 1, "mean": 0.5})
        for outcome in (1, 1, 0):
            model.update(outcome)
        self.assertEqual(model.summary(), {"alpha": 3, "beta": 2, "mean": 0.6})
        for invalid in (-1, 2, 0.5, False):
            with self.assertRaises(ValueError):
                model.update(invalid)
        self.assertEqual(model.probability(), 0.6)

    def test_joint_buckets_learn_only_from_their_own_outcomes(self):
        model = ConditionalRealityModel()
        a = LatentState(0.5, 0.6, 0.3, 0.9)
        b = LatentState(0.49, 0.6, 0.3, 0.9)
        model.update(a, 1)
        self.assertAlmostEqual(model.predict(a), 2 / 3)
        self.assertEqual(model.predict(b), 0.5)
        model.update(b, 0)
        self.assertAlmostEqual(model.predict(b), 1 / 3)

    def test_requested_blend_keeps_its_fixed_score_and_global_posterior(self):
        model = HeuristicBlend()
        state = LatentState(0.4, 0.8, 0.1, 0.6)
        score = 0.35*0.4 + 0.25*0.8 - 0.20*0.1 + 0.25*0.6
        model.update(1)
        self.assertAlmostEqual(model.predict(state), 0.7 * sigmoid(score) + 0.3 * (2/3))

    def test_positive_and_negative_evidence_move_the_posterior(self):
        state = LatentState(0.9, 0.9, 0.1, 0.9)
        for outcome in (0, 1):
            model = RealityModel()
            before = model.predict(state)
            self.assertEqual(before, 0.5)
            for _ in range(100):
                model.update(state, outcome)
            self.assertGreater((model.predict(state) - before) * (2*outcome - 1), 0)
        self.assertGreater(model.predict(state), 0.99)

    def test_class_conditional_odds_separate_pressure_with_balanced_classes(self):
        low = LatentState(0.5, 0.5, 0.1, 0.5)
        high = LatentState(0.5, 0.5, 0.9, 0.5)
        model = RealityModel()
        model.update(low, 1)
        model.update(high, 0)
        self.assertEqual(model.class_prior.probability(), 0.5)
        self.assertAlmostEqual(model.predict(low), 2/3)
        self.assertAlmostEqual(model.predict(high), 1/3)
        self.assertEqual(model.predict(LatentState(0.5, 0.5, 0.4, 0.5)), 0.5)
        with self.assertRaises(ValueError):
            model.update(high, 2)
        self.assertAlmostEqual(model.predict(high), 1/3)

    def test_feature_pool_keeps_bucket_boundaries_and_does_not_invert_pressure(self):
        self.assertEqual([FeatureBayes.bucket(v) for v in (0, 0.1, 0.999, 1)], [0, 1, 9, 9])
        with self.assertRaises(ValueError):
            FeatureBayes.bucket(-0.01)
        model = FeatureBetaPool()
        high = LatentState(0.5, 0.5, 0.9, 0.5)
        model.features["pressure"].observe(high.pressure, 0)
        self.assertLess(model.predict(high), 0.5)

    def test_holdout_is_frozen_and_same_games_feed_all_metrics(self):
        rows = make_dataset(100)
        self.assertEqual(rows, make_dataset(100))
        self.assertNotEqual(rows, make_dataset(100, seed=1))
        alternative = rows[:80] + [(state, 1-outcome) for state, outcome in rows[80:]]
        a, b = evaluate(rows), evaluate(alternative)
        self.assertEqual((a["trainingCount"], a["testCount"]), (80, 20))
        self.assertEqual(a["globalPosterior"], b["globalPosterior"])
        self.assertEqual(a["bucketPosteriors"], b["bucketPosteriors"])
        self.assertEqual(a["featureLikelihoodCounts"], b["featureLikelihoodCounts"])
        self.assertEqual(a["featurePosteriors"], b["featurePosteriors"])
        self.assertEqual(sum(v["alpha"] + v["beta"] - 2 for v in a["bucketPosteriors"].values()), 80)
        self.assertEqual(len(a["bucketPosteriors"]), 16)
        self.assertEqual(a["models"]["constantHalf"]["accuracy"], a["models"]["syntheticConstant55"]["accuracy"])
        self.assertNotEqual(a["models"]["constantHalf"]["logLoss"], a["models"]["syntheticConstant55"]["logLoss"])
        self.assertTrue(all(weight == 0 for weight in a["productionWeights"].values()))
        for counts in a["featureLikelihoodCounts"].values():
            self.assertEqual(sum(sum(row) for row in counts), 80)

    def test_metrics_report_calibration_gaps_and_reject_bad_inputs(self):
        report = metrics([0.2, 0.8], [0, 1])
        self.assertAlmostEqual(report["brier"], 0.04)
        self.assertAlmostEqual(report["calibrationError"], 0.2)
        self.assertEqual(report["accuracy"], 1)
        self.assertAlmostEqual(metrics([1, 0], [1, 0])["brier"], 0.0)
        for forecasts, outcomes in (([], []), ([0.5], [0, 1]), ([float("nan")], [1]), ([0.5], [2])):
            with self.assertRaises(ValueError):
                metrics(forecasts, outcomes)
        with self.assertRaises(ValueError):
            LatentState(0.3, 2, 1, 0.8)
        with self.assertRaises(ValueError):
            evaluate(make_dataset(4))
        with self.assertRaises(ValueError):
            make_dataset(1, regime="unknown")

    def test_cli_is_reproducible_and_rejects_short_evaluations(self):
        command = [sys.executable, str(Path(__file__).with_name("maxsim_nfl.py"))]
        first = subprocess.check_output(command + ["--samples", "100", "--seed", "17"])
        self.assertEqual(first, subprocess.check_output(command + ["--samples", "100", "--seed", "17"]))
        data = json.loads(first)
        self.assertEqual(set(data["regimes"]), {"signal", "null"})
        self.assertIn("not a market forecast", data["limitations"])
        failed = subprocess.run(command + ["--samples", "0"], capture_output=True, text=True)
        self.assertEqual(failed.returncode, 2)
        self.assertIn("size must be", failed.stderr)

    def test_reliability_bins_include_one_and_put_boundaries_in_upper_bin(self):
        buckets = reliability_bins([0, 0.29, 0.30, 1], [0, 1, 0, 1], bins=100)
        self.assertEqual([item["lower"] for item in buckets], [0, 0.29, 0.30, 0.99])
        self.assertEqual(sum(item["count"] for item in buckets), 4)
        self.assertAlmostEqual(expected_calibration_error([0, 1], [0, 1]), 0)
        for invalid in (0, True, 101):
            with self.assertRaises(ValueError):
                reliability_bins([0.5], [1], bins=invalid)

    def test_roc_auc_handles_inverted_perfect_tied_and_single_class_scores(self):
        self.assertEqual(roc_auc([0.1, 0.9], [0, 1]), 1)
        self.assertEqual(roc_auc([0.9, 0.1], [0, 1]), 0)
        self.assertEqual(roc_auc([0.5, 0.5], [1, 0]), 0.5)
        self.assertEqual(roc_auc([0.1, 0.5, 0.5, 0.9], [0, 1, 0, 1]), 0.875)
        self.assertIsNone(roc_auc([0.1, 0.9], [1, 1]))
        self.assertIsNone(roc_auc([0.1, 0.9], [0, 0]))

    def test_brier_decomposition_is_exact_and_independent_of_display_bins(self):
        score = metrics([0.5]*4, [1, 1, 1, 0])
        parts = score["brierDecomposition"]
        self.assertEqual(parts["reliability"], 0.0625)
        self.assertEqual(parts["resolution"], 0)
        self.assertEqual(parts["uncertainty"], 0.1875)
        self.assertEqual(parts["reconstructedBrier"], score["brier"])
        almost_tied = metrics([0.21, 0.22, 0.21], [0, 1, 1])
        self.assertEqual(len(almost_tied["reliabilityBins"]), 1)
        self.assertEqual(almost_tied["brierDecomposition"]["forecastGroups"], 2)
        self.assertAlmostEqual(almost_tied["brierDecomposition"]["reconstructedBrier"], almost_tied["brier"])
        self.assertEqual(brier_decomposition([0, 1], [0, 1])["reconstructedBrier"], 0)

    def test_log_loss_is_exact_inside_range_and_finite_at_endpoints(self):
        self.assertAlmostEqual(log_loss([0.8, 0.2], [1, 0]), -math.log(0.8))
        self.assertLess(log_loss([1, 0], [1, 0]), 1e-12)
        self.assertGreater(log_loss([0, 1], [1, 0]), 30)

    def test_diagnostics_compare_against_the_same_synthetic_baseline(self):
        self.assertEqual(generate_dataset(500, seed=42), generate_dataset(500, seed=42))
        result = evaluate()
        primary = result["models"]["naiveBayes"]
        constant = result["models"]["syntheticConstant55"]
        self.assertLessEqual(primary["brier"], constant["brier"])
        self.assertLess(primary["calibrationError"], 0.10)
        self.assertFalse(result["diagnosticChecks"]["meetsSynthetic55Accuracy"])
        self.assertEqual(result["diagnosticChecks"]["meetsSynthetic55Accuracy"], primary["accuracy"] >= constant["accuracy"])
        self.assertEqual(result["diagnosticChecks"]["meetsSynthetic55Brier"], primary["brier"] <= constant["brier"])
        self.assertEqual(result["diagnosticChecks"]["calibrationErrorBelow010"], primary["calibrationError"] < 0.10)

    def test_main_can_select_only_the_null_control(self):
        output = io.StringIO()
        with patch.object(sys, "argv", ["maxsim_nfl.py", "--samples", "20", "--regime", "null"]), redirect_stdout(output):
            self.assertEqual(main(), 0)
        self.assertEqual(set(json.loads(output.getvalue())["regimes"]), {"null"})
        with patch.object(sys, "argv", ["maxsim_nfl.py", "--samples", "0"]), redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as caught:
                main()
        self.assertEqual(caught.exception.code, 2)


if __name__ == "__main__":
    unittest.main()
