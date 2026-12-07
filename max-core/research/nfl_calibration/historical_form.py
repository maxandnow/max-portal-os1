"""Evaluate a measurable team-form feature on retrospective nflverse games.

This experiment does not measure a psychological state. Historical timestamps
and score availability are assumptions reconstructed from a current snapshot.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import heapq
import io
import json
import math
import sys
import urllib.request
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from typing import Any

from calibrate import evaluate

SOURCE_URL = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
SOURCE_DESCRIPTION = ("nflverse historical schedule snapshot. Pregame feature timestamps are reconstructed; "
                      "scores are assumed available 36 hours after kickoff, not independently verified.")


@dataclass(frozen=True)
class Game:
    id: str
    season: int
    start: datetime
    home: str
    away: str
    home_score: int
    away_score: int
    neutral: bool


def read_games(content: str) -> list[Game]:
    reader = csv.DictReader(io.StringIO(content))
    required = {"game_id", "season", "game_type", "gameday", "gametime", "home_team", "away_team", "home_score", "away_score", "location"}
    if not reader.fieldnames or not required.issubset(reader.fieldnames) or len(set(reader.fieldnames)) != len(reader.fieldnames):
        raise ValueError("Required nflverse schedule columns are missing or duplicated")
    games, ids = [], set()
    for row in reader:
        if len(games) >= 15000:
            raise ValueError("Too many games")
        if row.get("game_type") != "REG" or not row.get("gametime") or not row.get("home_score") or not row.get("away_score"):
            continue
        try:
            season = int(row["season"])
            start = datetime.strptime(f"{row['gameday']} {row['gametime']}", "%Y-%m-%d %H:%M").replace(tzinfo=ZoneInfo("America/New_York")).astimezone(timezone.utc)
            hs, away_score = int(row["home_score"]), int(row["away_score"])
        except (ValueError, TypeError) as exc:
            raise ValueError("Malformed schedule game") from exc
        game_id, home, away, location = row["game_id"], row["home_team"], row["away_team"], row["location"]
        if not game_id or game_id in ids or not home or not away or home == away or location not in ("Home", "Neutral") or not 0 <= hs <= 999 or not 0 <= away_score <= 999:
            raise ValueError("Invalid or duplicate schedule game")
        ids.add(game_id)
        games.append(Game(game_id, season, start, home, away, hs, away_score, location == "Neutral"))
    return sorted(games, key=lambda game: (game.start, game.id))


def _iso(dt: datetime) -> str:
    return dt.isoformat(timespec="seconds").replace("+00:00", "Z")


def build_dataset(games: list[Game], start_season: int = 2010, end_season: int = 2025) -> dict[str, Any]:
    if start_season > end_season:
        raise ValueError("start season must not exceed end season")
    ratings: dict[str, float] = defaultdict(lambda: 1500.0)
    recent: dict[str, deque[float]] = defaultdict(lambda: deque(maxlen=3))
    pending: list[tuple[datetime, str, Game, float]] = []
    observations = []
    for game in sorted(games, key=lambda item: (item.start, item.id)):
        if game.season > end_season:
            continue
        recorded = game.start - timedelta(minutes=1)
        while pending and pending[0][0] < recorded:
            _, _, previous, expected = heapq.heappop(pending)
            result = 1.0 if previous.home_score > previous.away_score else 0.0 if previous.home_score < previous.away_score else 0.5
            change = 20 * (result - expected)
            ratings[previous.home] += change; ratings[previous.away] -= change
            recent[previous.home].append(result); recent[previous.away].append(1.0 - result)
        difference = ratings[game.home] - ratings[game.away] + (0 if game.neutral else 50)
        baseline = 1.0 / (1.0 + 10 ** (-difference / 400.0))
        availability = game.start + timedelta(hours=36)
        if start_season <= game.season <= end_season and len(recent[game.home]) == 3 and game.home_score != game.away_score:
            observations.append({"gameId": game.id, "season": game.season, "recordedAtUtc": _iso(recorded),
                "gameStartUtc": _iso(game.start), "outcomeObservedAtUtc": _iso(availability), "value": sum(recent[game.home]) / 3,
                "baselineProbability": baseline, "outcome": int(game.home_score > game.away_score)})
        heapq.heappush(pending, (availability, game.id, game, baseline))
    return {"metricId": "recent-home-team-form", "metricVersion": "form-3-games-v1",
        "measurementDefinition": "Home team's win fraction across its prior three available regular-season games (ties count half).",
        "outcomeDefinition": "Home team wins; tied target games excluded.", "sourceDescription": SOURCE_DESCRIPTION,
        "observations": observations}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--csv", help="Previously downloaded nflverse games.csv")
    group.add_argument("--download", action="store_true", help="Download the public nflverse schedule snapshot")
    parser.add_argument("--start-season", type=int, default=2010)
    parser.add_argument("--end-season", type=int, default=2025)
    parser.add_argument("--output", help="Write a JSON report instead of stdout")
    args = parser.parse_args()
    try:
        if args.download:
            request = urllib.request.Request(SOURCE_URL, headers={"User-Agent": "Portal-OS1 NFL calibration"})
            with urllib.request.urlopen(request, timeout=20) as response:
                raw = response.read(4_000_001)
        else:
            with open(args.csv, "rb") as handle:
                raw = handle.read(4_000_001)
        if len(raw) > 4_000_000:
            raise ValueError("Schedule snapshot exceeds 4 MB")
        dataset = build_dataset(read_games(raw.decode("utf-8-sig")), args.start_season, args.end_season)
        report = evaluate(dataset)
        report["provenance"] = {"generatedBy":"CodeRabbit", "sourceUrl":SOURCE_URL, "sourceSha256":hashlib.sha256(raw).hexdigest(),
            "sourceAccess":"download" if args.download else "caller-supplied file; URL is the expected source and is not verified",
            "generatedAtUtc":_iso(datetime.now(timezone.utc)), "availabilityAssumptionHours":36,
            "interpretation":"Retrospective analysis with reconstructed timestamps; not a real-time track record or psychological measurement."}
        encoded = json.dumps(report, indent=2, allow_nan=False) + "\n"
        if args.output:
            with open(args.output, "w", encoding="utf-8") as handle: handle.write(encoded)
        else:
            print(encoded, end="")
        return 0
    except (OSError, ValueError, UnicodeError) as exc:
        print(f"Historical calibration failed: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
