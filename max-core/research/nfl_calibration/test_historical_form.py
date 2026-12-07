import csv
import io
import unittest
from dataclasses import replace
from datetime import datetime, timedelta, timezone

from historical_form import Game, build_dataset, read_games


def game(identifier: str, start: datetime, home_score: int = 21, away_score: int = 10) -> Game:
    return Game(identifier, 2023, start, "AAA", "BBB", home_score, away_score, False)


class HistoricalFormTests(unittest.TestCase):
    def test_requires_three_prior_games_and_does_not_see_future_outcomes(self):
        first = datetime(2023,9,1,12,tzinfo=timezone.utc)
        games = [game(str(i), first + timedelta(days=3*i)) for i in range(5)]
        original = build_dataset(games,2023,2023)["observations"]
        changed = build_dataset(games[:3] + [replace(games[3],home_score=0)] + games[4:],2023,2023)["observations"]
        self.assertEqual(len(original),2)
        self.assertEqual(original[0]["value"], 1)
        self.assertEqual(original[0]["baselineProbability"], changed[0]["baselineProbability"])
        self.assertEqual(original[0]["value"],changed[0]["value"])
        self.assertEqual(original[0]["outcome"],1)
        self.assertEqual(changed[0]["outcome"],0)
        self.assertNotEqual(original[1]["value"],changed[1]["value"])

    def test_scores_are_not_used_before_36_hour_assumed_availability(self):
        first = datetime(2023,9,1,12,tzinfo=timezone.utc)
        starts = [first,first+timedelta(days=3),first+timedelta(days=6),first+timedelta(days=7),first+timedelta(days=9)]
        observations = build_dataset([game(str(i),t) for i,t in enumerate(starts)],2023,2023)["observations"]
        self.assertEqual([row["gameId"] for row in observations],["4"])
        self.assertEqual(observations[0]["value"],1)
        self.assertEqual(observations[0]["outcomeObservedAtUtc"],"2023-09-12T00:00:00Z")

    def test_reader_uses_eastern_time_and_rejects_duplicate_ids(self):
        text = "game_id,season,game_type,gameday,gametime,home_team,away_team,home_score,away_score,location\nA,2023,REG,2023-11-05,13:00,AAA,BBB,3,0,Home\n"
        parsed = read_games(text)
        self.assertEqual(parsed[0].start.isoformat(),"2023-11-05T18:00:00+00:00")
        with self.assertRaisesRegex(ValueError,"duplicate"):
            read_games(text + text.splitlines()[1] + "\n")
        self.assertEqual(read_games(text.replace(",3,0,Home",",,,Home")),[])

    def test_ties_do_not_become_binary_targets(self):
        first = datetime(2023,9,1,12,tzinfo=timezone.utc)
        games = [game(str(i),first+timedelta(days=3*i)) for i in range(5)]
        games[3] = replace(games[3],home_score=10,away_score=10)
        rows = build_dataset(games,2023,2023)["observations"]
        self.assertEqual([row["gameId"] for row in rows],["4"])
        self.assertAlmostEqual(rows[0]["value"],2.5/3)


if __name__ == "__main__":
    unittest.main()
