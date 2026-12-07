-- Owner-scoped experimental ATS records; scoring and corrections are separate events.
CREATE TABLE sports_ats_predictions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  request_key TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK(sequence > 0),
  previous_hash TEXT NOT NULL CHECK(length(previous_hash)=64),
  record_hash TEXT NOT NULL CHECK(length(record_hash)=64),
  game_id TEXT NOT NULL,
  game_date TEXT NOT NULL,
  kickoff_utc TEXT NOT NULL,
  home_team TEXT NOT NULL,
  away_team TEXT NOT NULL,
  side TEXT NOT NULL CHECK(side IN ('home', 'away')),
  pick_team TEXT NOT NULL,
  line REAL NOT NULL,
  confidence REAL NOT NULL CHECK(confidence BETWEEN 0 AND 1),
  confidence_source TEXT NOT NULL CHECK(confidence_source='user'),
  units REAL NOT NULL CHECK(units > 0 AND units <= 100),
  model TEXT NOT NULL,
  projected_home_margin REAL NOT NULL,
  source_url TEXT NOT NULL,
  source_updated_at TEXT NOT NULL,
  source_fetched_at TEXT NOT NULL,
  source_text_sha256 TEXT NOT NULL CHECK(length(source_text_sha256)=64),
  prepared_at TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  UNIQUE(owner_id, id),
  UNIQUE(owner_id, sequence),
  UNIQUE(owner_id, request_key),
  UNIQUE(owner_id, game_id, model)
);
CREATE INDEX sports_ats_predictions_owner_order ON sports_ats_predictions(owner_id, recorded_at DESC, id DESC);
CREATE TRIGGER sports_ats_predictions_chain BEFORE INSERT ON sports_ats_predictions BEGIN
  SELECT CASE WHEN NEW.sequence != COALESCE((SELECT MAX(sequence) FROM sports_ats_predictions WHERE owner_id=NEW.owner_id), 0) + 1
    OR NEW.previous_hash != COALESCE((SELECT record_hash FROM sports_ats_predictions WHERE owner_id=NEW.owner_id ORDER BY sequence DESC LIMIT 1), lower(hex(zeroblob(32))))
    THEN RAISE(ABORT, 'ATS chain conflict') END;
END;
CREATE TRIGGER sports_ats_predictions_no_update BEFORE UPDATE ON sports_ats_predictions BEGIN SELECT RAISE(ABORT, 'ATS predictions are append-only'); END;
CREATE TRIGGER sports_ats_predictions_no_delete BEFORE DELETE ON sports_ats_predictions BEGIN SELECT RAISE(ABORT, 'ATS predictions are append-only'); END;

CREATE TABLE sports_ats_settlements (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  prediction_id TEXT NOT NULL,
  request_key TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  supersedes_id TEXT REFERENCES sports_ats_settlements(id),
  correction_reason TEXT,
  home_score INTEGER NOT NULL CHECK(home_score BETWEEN 0 AND 999),
  away_score INTEGER NOT NULL CHECK(away_score BETWEEN 0 AND 999),
  closing_line REAL NOT NULL CHECK(closing_line BETWEEN -100 AND 100),
  closing_line_source_url TEXT NOT NULL CHECK(length(closing_line_source_url) BETWEEN 1 AND 500),
  game_ended_at TEXT NOT NULL,
  source_url TEXT NOT NULL,
  result TEXT NOT NULL CHECK(result IN ('W', 'L', 'P')),
  recorded_at TEXT NOT NULL,
  UNIQUE(owner_id, prediction_id, revision),
  UNIQUE(owner_id, request_key),
  CHECK((revision=1 AND supersedes_id IS NULL AND correction_reason IS NULL) OR
        (revision>1 AND supersedes_id IS NOT NULL AND correction_reason IS NOT NULL AND length(trim(correction_reason)) BETWEEN 1 AND 500)),
  FOREIGN KEY(owner_id, prediction_id) REFERENCES sports_ats_predictions(owner_id, id)
);
CREATE TRIGGER sports_ats_settlements_order BEFORE INSERT ON sports_ats_settlements BEGIN
  SELECT CASE WHEN NEW.revision != COALESCE((SELECT MAX(revision) FROM sports_ats_settlements WHERE owner_id=NEW.owner_id AND prediction_id=NEW.prediction_id), 0) + 1
    OR COALESCE(NEW.supersedes_id, '') != COALESCE((SELECT id FROM sports_ats_settlements WHERE owner_id=NEW.owner_id AND prediction_id=NEW.prediction_id ORDER BY revision DESC LIMIT 1), '')
    THEN RAISE(ABORT, 'ATS settlement conflict') END;
END;
CREATE TRIGGER sports_ats_settlements_no_update BEFORE UPDATE ON sports_ats_settlements BEGIN SELECT RAISE(ABORT, 'ATS settlements are append-only'); END;
CREATE TRIGGER sports_ats_settlements_no_delete BEFORE DELETE ON sports_ats_settlements BEGIN SELECT RAISE(ABORT, 'ATS settlements are append-only'); END;
