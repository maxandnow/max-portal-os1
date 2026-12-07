import unittest

from maxsim_nfl_prototype import (
    FEATURES, LatentState, OnlineCalibrator, Sample, evaluate, generate_dataset,
    score_predictions, train_test_split,
)


class OnlinePrototypeTests(unittest.TestCase):
    def test_one_step_starts_without_a_prior_and_moves_in_feature_direction(self):
        state = LatentState(0.9, 0.8, 0.2, 0.7)
        model = OnlineCalibrator()
        self.assertEqual(model.predict(state), 0.5)
        model.update(Sample(state, 1))
        self.assertGreater(model.predict(state), 0.5)
        self.assertGreater(model.weights["flow"], 0)
        self.assertLess(model.weights["pressure"], 0)

    def test_binned_calibration_exposes_errors_hidden_by_the_mean(self):
        scores = score_predictions([0.2, 0.2, 0.8, 0.8], [0, 0, 1, 1])
        self.assertAlmostEqual(scores["brier"], 0.04)
        self.assertAlmostEqual(scores["meanCalibrationGap"], 0)
        self.assertAlmostEqual(scores["calibrationError"], 0.2)
        self.assertEqual(score_predictions([1, 0], [1, 0])["brier"], 0)
        with self.assertRaises(ValueError):
            score_predictions([0.5], [0, 1])

    def test_reproducible_sequence_and_frozen_holdout(self):
        data = generate_dataset(100, 421, "signal")
        self.assertEqual(data, generate_dataset(100, 421, "signal"))
        self.assertNotEqual(data, generate_dataset(100, 422, "signal"))
        train, test = train_test_split(data)
        self.assertEqual((len(train), len(test)), (80, 20))
        self.assertEqual(data, list(train) + list(test))
        first = evaluate(data)
        changed = evaluate(list(train) + [Sample(row.state, 1 - row.outcome) for row in test])
        self.assertEqual(first["experimentalWeights"], changed["experimentalWeights"])
        self.assertEqual(first["experimentalIntercept"], changed["experimentalIntercept"])
        self.assertEqual(first["predictionStability"], changed["predictionStability"])
        self.assertNotEqual(first["model"]["logLoss"], changed["model"]["logLoss"])

    def test_null_control_shares_features_and_never_activates_weights(self):
        signal = generate_dataset(1000, 42, "signal")
        null = generate_dataset(1000, 42, "null")
        self.assertEqual([row.state for row in signal], [row.state for row in null])
        self.assertNotEqual([row.outcome for row in signal], [row.outcome for row in null])
        for dataset in (signal, null):
            result = evaluate(dataset)
            self.assertEqual(result["productionWeights"], dict.fromkeys(FEATURES, 0.0))
            self.assertEqual(set(result["baselines"]), {"interceptOnly", "constantHalf", "syntheticConstant55"})

    def test_constant_predictions_have_no_correlation_stability(self):
        state = LatentState(0.5, 0.5, 0.5, 0.5)
        result = evaluate([Sample(state, i % 2) for i in range(30)])
        self.assertIsNone(result["predictionStability"])
        self.assertIsNone(result["diagnosticChecks"]["stabilityAbove080"])


if __name__ == "__main__":
    unittest.main()
