import copy
import math
import unittest

from calibrate import demo, evaluate, fit_logistic


class CalibrationTests(unittest.TestCase):
    def test_reproducible_held_out_signal_beats_baseline_without_activation(self):
        data = demo()
        result = evaluate(data)
        self.assertEqual(result, evaluate(data))
        self.assertEqual(result["status"], "exploratory")
        self.assertEqual(result["testedCount"], 40)
        self.assertEqual(result["predictiveWeight"], 0)
        self.assertLess(result["model"]["brier"], result["baseline"]["brier"])
        self.assertGreater(result["brierSkill"], 0)
        self.assertAlmostEqual(result["correlation"], 1)
        self.assertEqual([f["trainingCount"] for f in result["folds"]], [0, 20, 40])
        self.assertEqual(sum(b["count"] for b in result["calibrationBins"]), 40)

    def test_shifted_feature_is_worse_out_of_sample(self):
        data = demo()
        for row in data["observations"]:
            if row["season"] >= 2023:
                row["value"] = 1 - row["value"]
        result = evaluate(data)
        fold = result["folds"][1]
        self.assertGreater(fold["model"]["brier"], fold["baseline"]["brier"])
        self.assertEqual(result["predictiveWeight"], 0)

    def test_baseline_offset_is_used_and_training_outcomes_do_not_enter_test(self):
        data = demo()
        for row in data["observations"]:
            row["baselineProbability"] = 0.8
        result = evaluate(data)
        self.assertAlmostEqual(result["baseline"]["brier"], 0.34)
        self.assertAlmostEqual(result["constantHalfBaseline"]["brier"], 0.25)
        self.assertTrue(math.isfinite(result["model"]["logLoss"]))
        training = [{"value":0.2,"baselineProbability":0.5,"outcome":1}] * 30
        self.assertTrue(all(math.isfinite(x) for x in fit_logistic(training)))

    def test_constant_features_and_insufficient_data(self):
        data = demo()
        data["observations"] = [dict(r, value=0.5) for r in data["observations"] if r["season"] < 2024]
        result = evaluate(data)
        self.assertEqual(result["status"], "insufficient_data")
        self.assertIsNone(result["correlation"])
        self.assertEqual(result["predictiveWeight"], 0)

    def test_feature_lift_does_not_credit_recalibration(self):
        data = demo()
        for row in data["observations"]:
            row.update(value=0.5, baselineProbability=0.8)
        result = evaluate(data)
        self.assertGreater(result["brierSkill"], 0)
        self.assertEqual(result["featureLift"], {"brier": 0, "logLoss": 0})
        self.assertEqual(result["crossSeason"]["featureLiftSeasons"], 0)
        self.assertIsNone(result["crossSeason"]["allComparisonsBeatenSeasons"])

    def test_named_baselines_share_every_held_out_game_and_preserve_null_market_metrics(self):
        data = demo(include_comparisons=True)
        for row in data["observations"]:
            row["comparisonBaselines"]["market"]["probability"] = 0.99 if row["outcome"] else 0.01
        result = evaluate(data)
        self.assertEqual(set(result["comparisonBaselines"]), {"market", "elo", "epa", "teamStrength"})
        self.assertAlmostEqual(result["comparisonBaselines"]["market"]["scores"]["brier"], 0.0001)
        self.assertLess(result["comparisonBaselines"]["market"]["lift"]["brier"], 0)
        self.assertEqual(result["crossSeason"]["allComparisonsBeatenSeasons"], 0)
        self.assertEqual(result["crossSeason"]["coefficientSigns"], {"positive": 2, "negative": 0, "nearZero": 0})
        self.assertTrue(0 <= result["calibrationError"] <= 1)
        self.assertEqual(result["predictiveWeight"], 0)
        self.assertIsNone(result["marketPerformance"]["roi"])
        self.assertIsNone(result["marketPerformance"]["clv"])

    def test_rejects_missing_or_late_comparison_forecasts(self):
        data = demo(include_comparisons=True)
        a = data["observations"][0]
        a["comparisonBaselines"]["market"]["recordedAtUtc"] = "2022-09-01T10:00:00Z"
        with self.assertRaisesRegex(ValueError, "available by the feature timestamp"):
            evaluate(data)
        del a["comparisonBaselines"]["market"]
        with self.assertRaisesRegex(ValueError, "on every observation"):
            evaluate(data)

    def test_rejects_leakage_duplicate_game_and_bad_values(self):
        data = demo()
        duplicate = copy.deepcopy(data); duplicate["observations"].append(duplicate["observations"][0])
        with self.assertRaisesRegex(ValueError,"unique"):
            evaluate(duplicate)
        leaked = copy.deepcopy(data); leaked["observations"][0]["recordedAtUtc"] = leaked["observations"][0]["gameStartUtc"]
        with self.assertRaisesRegex(ValueError,"before kickoff"):
            evaluate(leaked)
        overlap = copy.deepcopy(data); overlap["observations"][0]["outcomeObservedAtUtc"] = "2023-10-01T00:00:00Z"
        with self.assertRaisesRegex(ValueError,"earlier-season"):
            evaluate(overlap)
        during_forecast = copy.deepcopy(data)
        during_forecast["observations"][0]["outcomeObservedAtUtc"] = "2023-09-01T04:00:00Z"
        with self.assertRaisesRegex(ValueError, "earliest forecast"):
            evaluate(during_forecast)
        for field,value in (("value",float("nan")), ("baselineProbability",1), ("outcome",True), ("season",False)):
            bad = copy.deepcopy(data); bad["observations"][0][field] = value
            with self.assertRaises(ValueError, msg=field):
                evaluate(bad)


if __name__ == "__main__":
    unittest.main()
