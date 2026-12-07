-- Each six-hour slot reserves its maximum advertised cost, even on error.
CREATE TABLE sports_odds_runs (
  slot TEXT PRIMARY KEY,
  reserved_credits INTEGER NOT NULL CHECK(reserved_credits = 3),
  attempted_at TEXT NOT NULL,
  finished_at TEXT,
  error TEXT
);
CREATE TABLE sports_odds_observations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot TEXT NOT NULL REFERENCES sports_odds_runs(slot),
  kind TEXT NOT NULL CHECK(kind IN ('odds', 'score')),
  event_id TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  data TEXT NOT NULL,
  UNIQUE(slot,kind,event_id)
);
CREATE INDEX sports_odds_latest ON sports_odds_observations(kind,event_id,id DESC);
CREATE TRIGGER sports_odds_observation_no_update BEFORE UPDATE ON sports_odds_observations BEGIN SELECT RAISE(ABORT, 'Provider observations are append-only'); END;
CREATE TRIGGER sports_odds_observation_no_delete BEFORE DELETE ON sports_odds_observations BEGIN SELECT RAISE(ABORT, 'Provider observations are append-only'); END;
