-- Shared experimental model ledger. These are observations, not personal bets.
CREATE TABLE sports_auto_predictions (
  id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL UNIQUE CHECK(sequence > 0),
  previous_hash TEXT NOT NULL CHECK(length(previous_hash) = 64),
  record_hash TEXT NOT NULL CHECK(length(record_hash) = 64),
  game_id TEXT NOT NULL,
  game_date TEXT NOT NULL,
  kickoff_utc TEXT NOT NULL,
  home_team TEXT NOT NULL,
  away_team TEXT NOT NULL,
  side TEXT NOT NULL CHECK(side IN ('home','away')),
  pick_team TEXT NOT NULL,
  line REAL NOT NULL,
  model TEXT NOT NULL,
  projected_home_margin REAL NOT NULL,
  source_url TEXT NOT NULL,
  source_updated_at TEXT NOT NULL,
  source_fetched_at TEXT NOT NULL,
  source_text_sha256 TEXT NOT NULL CHECK(length(source_text_sha256) = 64),
  prepared_at TEXT NOT NULL,
  UNIQUE(game_id, model)
);
CREATE TRIGGER sports_auto_prediction_chain BEFORE INSERT ON sports_auto_predictions BEGIN
  SELECT CASE WHEN NEW.sequence != COALESCE((SELECT MAX(sequence) FROM sports_auto_predictions), 0) + 1
    OR NEW.previous_hash != COALESCE((SELECT record_hash FROM sports_auto_predictions ORDER BY sequence DESC LIMIT 1), lower(hex(zeroblob(32))))
    THEN RAISE(ABORT, 'Automatic prediction chain conflict') END;
END;
CREATE TRIGGER sports_auto_prediction_no_update BEFORE UPDATE ON sports_auto_predictions BEGIN SELECT RAISE(ABORT, 'Automatic predictions are append-only'); END;
CREATE TRIGGER sports_auto_prediction_no_delete BEFORE DELETE ON sports_auto_predictions BEGIN SELECT RAISE(ABORT, 'Automatic predictions are append-only'); END;

-- nflverse does not provide an independently verified final-state marker here.
CREATE TABLE sports_auto_observations (
  id TEXT PRIMARY KEY,
  prediction_id TEXT NOT NULL REFERENCES sports_auto_predictions(id),
  home_score INTEGER NOT NULL,
  away_score INTEGER NOT NULL,
  source_updated_at TEXT NOT NULL,
  source_fetched_at TEXT NOT NULL,
  source_text_sha256 TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  UNIQUE(prediction_id, source_updated_at, source_text_sha256)
);
CREATE INDEX sports_auto_observations_prediction ON sports_auto_observations(prediction_id, source_updated_at DESC);
CREATE TRIGGER sports_auto_observation_no_update BEFORE UPDATE ON sports_auto_observations BEGIN SELECT RAISE(ABORT, 'Automatic observations are append-only'); END;
CREATE TRIGGER sports_auto_observation_no_delete BEFORE DELETE ON sports_auto_observations BEGIN SELECT RAISE(ABORT, 'Automatic observations are append-only'); END;
CREATE TABLE sports_auto_status (id INTEGER PRIMARY KEY CHECK(id=1), last_attempt TEXT, last_success TEXT, error TEXT);
